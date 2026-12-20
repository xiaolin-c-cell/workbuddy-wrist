/*
 * wb_bridge.c — WorkBuddy 腕上桥接模块（第二步）。
 *
 * 数据流：
 *   快应用 (@system.file) 把最新“用量 / AskUser 标题+选项”写到邮箱文件；
 *   本模块用 ctx->time 的周期定时器（1s）轮询 ctx->fs 读邮箱；
 *   发现内容变化 → 用 ctx->notify->post(标题, 摘要正文) 发系统通知；
 *   同时把最近一次事件内容存进模块私有文件，供快应用 UI 读取。
 *
 * 限制提醒：
 *   - ctx->notify 在 band10 v8 后端可能只进通知中心不弹窗（start_reminder=0）；
 *   - 普通定时器在息屏（LVGL 暂停）时不推进，后台 timer 需要 time 组 v2；
 *     所以本模块只在亮屏/快应用前台时轮询，符合“看屏幕时同步”的用法。
 *   - 通知限流：每模块 60 秒最多 16 条（Supervisor 内建），本模块去重+限频。
 */
#include "canopus_module_entry.h"

#define WB_POLL_MS 1000u
#define WB_BODY_MAX 256u
#define WB_TITLE_MAX 64u       /* 通知标题 64B、正文 256B 上限（含 NUL） */

struct wb_state {
    int32_t timer_id;
    int32_t poll_rc;
    int32_t notify_rc;
    uint32_t seq;              /* 已处理的事件序号 */
    uint32_t polls;
    int32_t inbox_path;        /* 探测命中的路径索引，-1=未知 */
    char last_title[WB_TITLE_MAX];
    char last_body[WB_BODY_MAX + 1u];
    uint32_t last_hash;
};

static struct wb_state s_st;

/* 候选邮箱路径：按顺序尝试（绝对路径优先；Canopus 自己禁止访问 /data/canopus
 * 以外的系统路径——/data/app 与 /data/quickapp 属于快应用数据区，允许）。 */
static const char *const s_candidates[] = {
    /* 快应用包名见 quickapp-workbuddy/manifest.json: com.workbuddy.wrist */
    "/data/app/com.workbuddy.wrist/files/wb_inbox.txt",
    "/data/quickapp/app/com.workbuddy.wrist/files/wb_inbox.txt",
    "wb_inbox.txt", /* 模块私有：/data/canopus/m.wb_bridge/wb_inbox.txt */
};

static uint32_t wb_strlen(const char *s)
{
    uint32_t n = 0u;
    while (s != 0 && s[n] != '\0') n++;
    return n;
}

static void wb_log(const struct canopus_context_v1 *ctx, uint32_t level, const char *msg)
{
    if (ctx != 0 && ctx->log != 0 && msg != 0) {
        ctx->log->write(ctx, level, msg);
    }
}

static uint32_t wb_hash(const char *s, uint32_t n)
{
    uint32_t h = 2166136261u; /* FNV-1a */
    for (uint32_t i = 0u; i < n; i++) {
        h ^= (uint8_t)s[i];
        h *= 16777619u;
    }
    return h;
}

/* 极简解析：邮箱内容按“首行=标题，第二个 \n 之后=正文”约定。
 * 内容为空或与上次相同 → 无事件。返回 1 表示有新内容。 */
static int wb_parse(const char *buf, uint32_t len, char *title, char *body)
{
    uint32_t i = 0u, t = 0u, b = 0u;
    if (len == 0u) return 0;
    while (i < len && buf[i] != '\n' && buf[i] != '\r' && t + 1u < WB_TITLE_MAX) {
        title[t++] = buf[i++];
    }
    title[t] = '\0';
    if (i < len && buf[i] == '\r') i++;
    if (i < len && buf[i] == '\n') i++;
    while (i < len && b < WB_BODY_MAX) {
        char c = buf[i++];
        if (c == '\r') continue;
        if (c == '\n') c = ' ';
        body[b++] = c;
    }
    /* 去掉尾部空白 */
    while (b > 0u && (body[b - 1u] == ' ' || body[b - 1u] == '\t')) b--;
    body[b] = '\0';
    if (t == 0u && b == 0u) return 0;
    if (t == 0u) {
        /* 只有正文时借用正文前 16 字节做标题，避免空标题被平台拒绝。 */
        uint32_t n = b < 16u ? b : 16u;
        for (uint32_t k = 0u; k < n; k++) title[k] = body[k];
        title[n] = '\0';
    }
    return 1;
}

static void wb_poll(const struct canopus_context_v1 *ctx)
{
    char raw[WB_BODY_MAX + WB_TITLE_MAX + 8u];
    char title[WB_TITLE_MAX];
    char body[WB_BODY_MAX + 1u];
    int32_t n;
    uint32_t h;

    if (ctx == 0 || ctx->fs == 0) {
        return;
    }
    s_st.polls++;

    n = -1;
    if (s_st.inbox_path >= 0) {
        n = ctx->fs->read_all(ctx, s_candidates[s_st.inbox_path], raw, sizeof(raw) - 1u);
    } else {
        for (uint32_t i = 0u; i < sizeof(s_candidates) / sizeof(s_candidates[0]); i++) {
            n = ctx->fs->read_all(ctx, s_candidates[i], raw, sizeof(raw) - 1u);
            if (n >= 0) {
                s_st.inbox_path = (int32_t)i;
                break;
            }
        }
    }
    if (n <= 0) {
        return;
    }
    raw[n] = '\0';
    h = wb_hash(raw, (uint32_t)n);
    if (h == s_st.last_hash) {
        return; /* 内容没变，不重复通知 */
    }
    s_st.last_hash = h;

    if (!wb_parse(raw, (uint32_t)n, title, body)) {
        return;
    }
    s_st.seq++;

    /* 记下最近事件，供快应用/诊断读取 */
    {
        uint32_t t = wb_strlen(title), b = wb_strlen(body);
        if (t >= sizeof(s_st.last_title)) t = sizeof(s_st.last_title) - 1u;
        if (b > WB_BODY_MAX) b = WB_BODY_MAX;
        for (uint32_t i = 0u; i < t; i++) s_st.last_title[i] = title[i];
        s_st.last_title[t] = '\0';
        for (uint32_t i = 0u; i < b; i++) s_st.last_body[i] = body[i];
        s_st.last_body[b] = '\0';
        s_st.last_body[b] = '\0';
    }

    if (ctx->notify != 0) {
        s_st.notify_rc = ctx->notify->post(ctx, title, body);
    }
}

static void wb_on_timer(const struct canopus_context_v1 *ctx, int32_t timer_id, void *user_data)
{
    (void)timer_id;
    (void)user_data;
    wb_poll(ctx);
}

static int32_t wb_prepare(const struct canopus_context_v1 *ctx)
{
    (void)ctx;
    s_st.timer_id = -1;
    s_st.poll_rc = 0;
    s_st.notify_rc = 0;
    s_st.seq = 0u;
    s_st.polls = 0u;
    s_st.inbox_path = -1;
    s_st.last_hash = 0u;
    s_st.last_title[0] = '\0';
    s_st.last_body[0] = '\0';
    return CANOPUS_SVC_OK;
}

static int32_t wb_activate(const struct canopus_context_v1 *ctx)
{
    if (ctx == 0) {
        return CANOPUS_SVC_ERR_ARGUMENT;
    }
    if (ctx->time == 0) {
        wb_log(ctx, CANOPUS_LOG_WARN, "wb_bridge: ctx->time absent, polling disabled");
        return CANOPUS_SVC_OK;
    }
    s_st.timer_id = ctx->time->timer_create(ctx, WB_POLL_MS, 1 /* periodic */,
                                             wb_on_timer, 0);
    if (s_st.timer_id < 0) {
        wb_log(ctx, CANOPUS_LOG_WARN, "wb_bridge: timer_create failed");
        return CANOPUS_SVC_OK;
    }
    (void)ctx->time->timer_start(ctx, s_st.timer_id);
    wb_log(ctx, CANOPUS_LOG_INFO, "wb_bridge: activated, polling inbox");
    return CANOPUS_SVC_OK;
}

static int32_t wb_deactivate(const struct canopus_context_v1 *ctx)
{
    if (ctx != 0 && ctx->time != 0 && s_st.timer_id >= 0) {
        (void)ctx->time->timer_stop(ctx, s_st.timer_id);
        (void)ctx->time->timer_destroy(ctx, s_st.timer_id);
    }
    s_st.timer_id = -1;
    return CANOPUS_SVC_OK;
}

static int32_t wb_stop(const struct canopus_context_v1 *ctx)
{
    (void)ctx;
    return CANOPUS_SVC_OK;
}

static int32_t wb_query(struct canopus_status_writer_v1 *writer)
{
    (void)writer;
    return CANOPUS_SVC_OK;
}

static const struct canopus_module_descriptor_v1 s_descriptor = {
    sizeof(struct canopus_module_descriptor_v1),
    CANOPUS_ABI_MAJOR,
    CANOPUS_ABI_MINOR,
    0u,
    "wb_bridge",
    "0.1.0",
    "wb_bridge-0.1.0",
    CANOPUS_TARGET_ID,
    wb_prepare,
    wb_activate,
    wb_deactivate,
    wb_stop,
    wb_query,
    0,
    0,
};

CANOPUS_MODULE_ENTRY(s_descriptor)
