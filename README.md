# workbuddy-wrist

小米手环 10（Vela 快应用 + Canopus 模块）上的 WorkBuddy 腕上客户端 —— **模块 `wb_bridge` 的源码与编译流程仓库**。

AstroBox 资源仓库（上架用）：https://github.com/xiaolin-c-cell/WorkBuddy-Notifications-for-Xiaomi-Smart-Band-Modules

## 这是什么

`wb_bridge` 是一个 Canopus 模块（`kind = target`，`canopus_abi = 2`），给小米手环 10（固件 3.1.28 / 3.1.33）用：

- 每 1 秒轮询快应用写下的“邮箱”文件 `wb_inbox.txt`（第一行标题，其余为正文）；
- 内容有变化时，用 `ctx->notify->post(ctx, title, body)` 发一条系统通知；
- 只读文件 + 发通知：不联网、不写系统设置、不动其他模块的文件。

```
WorkBuddy (PC)               手环上
──────────────               ─────────────────────────────
用量 / AskUser 标题+选项  ──►  快应用 com.workbuddy.wrist 写 internal://files/wb_inbox.txt
                                     │
                                     ▼
                              wb_bridge 模块（本仓库）
                              ctx->time 定时器 1s → ctx->fs->read_all 读该文件
                                     │ 内容变化
                                     ▼
                              ctx->notify->post(标题, 正文)
```

手环 10 的快应用拿不到 `FW_QUICKAPP_FRAMEWORK`，不能直接调 Canopus 服务，所以走**文件邮箱**这条间接路。

邮箱文件格式（纯文本，UTF-8）：

```
WorkBuddy 回复：这份周报要压缩到 300 字吗？
选择：保留完整版
```

## 目录

| 路径 | 说明 |
| --- | --- |
| `modules/wb_bridge/Canopus.toml` | 模块清单（id `wb_bridge`、0.1.0、`kind = target`、两个 target） |
| `modules/wb_bridge/src/wb_bridge.c` | 模块全部代码（约 240 行 C，只用 `sdk/c` 头文件） |
| `quickapp/` | 配套快应用 `com.workbuddy.wrist` 源码（写 `wb_inbox.txt` 的一端；未在官方源上架） |
| `BUILDING.md` | 复现构建步骤（审核用） |

## 构建（最短路径）

```bash
git clone https://github.com/AstralSightStudios/Canopus.git
cd Canopus && git checkout 4d294fa86241b6308eb64d2ab41857417218c36a
cargo build --release -p canopus-cli
export CANOPUS_ROOT=$PWD PATH=$PWD/target/release:$PATH

cd /path/to/workbuddy-wrist/modules/wb_bridge
canopus build
canopus package
canopus package verify dist/wb_bridge-0.1.0.canopus
```

完整说明（含预期输出）见 [BUILDING.md](BUILDING.md)。

## 状态（如实说明）

- `canopus build`、`canopus package`、`canopus package verify` 已通过：两个 target 各 `2019 resident bytes / 0 undefined`，zero-import 校验 PASS；包 25600 字节。
- **尚无真机运行记录**：`ctx->notify` 在手环 10 上是否弹窗/进通知中心（band10 的 v8 后端 `start_reminder = 0`），以及 `internal://files` 在真机上的实际落盘路径，都还待确认。模块对多个候选路径按顺序探测，并在日志里打印结果。
- 配套快应用只有逻辑单测（`quickapp/tools/test-flow.mjs`，20 项），未打 `.rpk`。
