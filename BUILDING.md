# 构建流程（BUILDING）

本文件是提交给审核人员的完整编译流程：**从源码重新编译出上架用的 `.canopus` 包**。

本次提交包的 `manifest.json` 中 `reproducibility.build_environment` 为：

```
canopus 0.2.1, sdk 4d294fa86241b6308eb64d2ab41857417218c36a
```

## 1. 环境

- Linux 或 macOS（Windows 用 WSL2）
- `clang`（>= 14）、`ld.lld`、`llvm-ar`（Debian/Ubuntu：`apt install clang lld llvm`）
- `cargo` / rustc（>= 1.75）
- `git`、`curl`

## 2. 取 Canopus SDK 与 CLI

```bash
git clone https://github.com/AstralSightStudios/Canopus.git
cd Canopus
git checkout 4d294fa86241b6308eb64d2ab41857417218c36a   # 与包内 build_environment 的 sdk commit 一致
cargo build --release -p canopus-cli                    # 产物 target/release/canopus，版本 0.2.1
export CANOPUS_ROOT="$PWD"
export PATH="$PWD/target/release:$PATH"
canopus --version                                       # 期望：canopus 0.2.1
```

## 3. 构建、打包、校验

```bash
cd modules/wb_bridge
canopus build
canopus package
canopus package verify dist/wb_bridge-0.1.0.canopus
```

`canopus build` 会按 `Canopus.toml` 的 `[targets].include` 对每个 target 分别编译、链接，并跑 zero-import verifier
（模块里不允许存在未解析的外部符号，例如 runtime 的 `canopus_status_put_u32`）。

## 4. 期望输出

本仓库 0.1.0 在 `clang 18` / `ld.lld` 下实测：

```
built ./build/xiaomi-band-10-3.1.28/wb_bridge.elf
sha256: 92f49317facf12d73bfae05119eb289a86ac23a16c0609042f74c0c492fddddc
summary: PASS (78 sections, 2019 resident bytes, 0 undefined, 50 relocs, 1 ctors, 0 dtors)
ok: wb_bridge built and verified for 1 target(s)

built ./build/xiaomi-band-10-3.1.33/wb_bridge.elf
sha256: bd0b544e0c18182bef8ce98e9e215634ee2c834e420f3ad48c3263adc347802b
summary: PASS (78 sections, 2019 resident bytes, 0 undefined, 50 relocs, 1 ctors, 0 dtors)
ok: wb_bridge built and verified for 1 target(s)

wrote ./dist/wb_bridge-0.1.0.canopus (25600 bytes, 2 target(s), versionCode 1)
package OK: wb_bridge v0.1.0 (2 artifact(s))
```

- 字节数（`2019 resident bytes`、25600 bytes）与 ELF 的 sha256 依赖工具链版本；只要 `summary` 是 `PASS`、`0 undefined` 且 `package verify` 输出 `package OK`，即视为构建通过。
- `.canopus` 是未压缩 POSIX tar：`artifacts/<target>/module.elf` ×2 + `manifest.json` + `receipts/<target>.cmi` ×2。

## 5. 模块用了哪些 Canopus 服务

只用 `sdk/c` 里的公开头文件（`#include "canopus_module_entry.h"`），运行时只经 `canopus_context_v1`：

| 服务 | 用在哪儿 | 说明 |
| --- | --- | --- |
| `ctx->fs->read_all(ctx, path, buf, len)` | 读邮箱文件 | 先试 `/data/app/com.workbuddy.wrist/files/wb_inbox.txt`、`/data/quickapp/app/com.workbuddy.wrist/files/wb_inbox.txt`，再试模块私有的 `wb_inbox.txt`；第一个能读到的记住 |
| `ctx->time->timer_create/timer_start/timer_stop/timer_destroy` | 1 s 周期轮询 | 普通定时器，息屏（LVGL 暂停）时不推进；不做后台常驻 |
| `ctx->notify->post(ctx, title, body)` | 发通知 | 标题 ≤ 64B、正文 ≤ 256B；内容哈希相同不重复发 |
| `ctx->log->write` | 日志 | 仅 INFO/WARN 文本，无敏感内容 |

不用 `ctx->bt` / L2、不用网络、不用 `kv`、不用 UI、不调用 `ctx->system`。
`query()` 是空实现（返回 `CANOPUS_SVC_OK`），不写 status writer —— 这是为了通过 zero-import verifier（`canopus_status_put_u32` 属于 runtime 函数，模块默认不允许导入）。

## 6. 许可

未选许可证。仅用于本资源的构建与审核；如需其他用途请联系作者。
