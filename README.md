# pix

**pix** 是一个面向本地代码仓库的桌面编程应用：左侧按项目分组线程，中间是可流式展示的对话与工具调用，右侧审阅文件 diff。界面语言靠近 OpenAI Codex 桌面端（布局、侧栏、composer、权限与主题），产品名是 **pix**，不使用 OpenAI 的商标、标志或资源。

所有编码工作由 [pi coding agent](https://github.com/earendil-works/pi)（npm `@earendil-works/pi-coding-agent`，MIT）完成。pix 在主进程里为每个项目文件夹启动 `pi --mode rpc`（JSONL stdin/stdout），把 message / thinking / tool / bash / edit 事件流进 UI。

许可证：**MIT + NO CLAUDE License（MITNC-1.0）**，见 [`LICENSE`](./LICENSE)。`package.json` 的 `license` 字段为 `LicenseRef-MITNC-1.0`。

![空状态](docs/screenshots/empty-state.png)

![带 diff 的线程](docs/screenshots/thread-diff.png)

![深色模式](docs/screenshots/dark-mode.png)

## 功能（MVP）

- 打开本地项目文件夹
- 新建线程并与 agent 对话（含 follow-up / abort）
- 流式展示助手文本、思考、工具调用与命令输出
- 从 pi 的 edit/write 结果解析并展示文件 diff
- 读取 `~/.pi/agent/sessions/` 下该项目的历史线程（pi 的 JSONL session 文件）
- 从 pi 已配置的模型列表中切换 provider/model
- 无凭证时给出配置指引，并可使用内置 **demo** 回放（离线录制的事件流）
- 浅色 / 深色主题；composer 上的 Local / Worktree、Auto / Ask

**仍为占位：** Worktree 隔离、内置终端、附件、云端运行、插件与定时任务。Ask 权限在 demo 引擎中会拦截工具调用；接入真实 pi 时，除非加载了 ask 类扩展，工具仍按 pi 默认直接执行。

## 运行

需要 **Node.js 22+**。macOS / Linux / Windows。推荐用 pnpm（npm 10 解析 vitest peer 时可能报错）。

```bash
git clone https://github.com/dogedodge/pix.git
cd pix
pnpm install   # or: npm install --legacy-peer-deps
pnpm dev
```

常用脚本：

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | Electron + Vite 开发 |
| `pnpm preview:ui` | 仅渲染进程（浏览器里看 UI，走 demo 引擎） |
| `pnpm test` | Vitest |
| `pnpm typecheck` | `tsc -b` |
| `pnpm lint` | ESLint |
| `pnpm build` | 编译 main / preload / renderer 到 `out/` |
| `pnpm dist:dir` | electron-builder 打未打包目录 |

## 配置 pi 凭证

pix **不自带模型**。它使用你机器上已为 pi 配置好的凭据：

1. 安装 CLI：`npm i -g @earendil-works/pi-coding-agent`（开发 pix 时依赖里已包含，不必全局安装）。
2. 终端运行 `pi`，输入 `/login`，选择供应商（OAuth 或 API key）。凭据写入 `~/.pi/agent/auth.json`。
3. 或在启动 pix 前导出环境变量，例如：

```bash
export ANTHROPIC_API_KEY=...
export OPENAI_API_KEY=...
export OPENROUTER_API_KEY=...
pnpm dev
```

完整供应商列表见 [pi Providers](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/providers.md)。

没有 key 时，pix 会显示配置说明，并允许用 **demo 引擎** 浏览界面（录制的 JSON 事件流，不会改磁盘上的项目文件）。强制 demo：

```bash
PIX_DEMO=1 pnpm dev
```

## pi 如何接入

- 每个打开的项目：子进程 `node <pi-cli> --mode rpc`，工作目录为该文件夹。
- 协议：一行一条 JSON。`prompt` / `abort` / `new_session` / `switch_session` / `get_messages` / `get_available_models` / `set_model` 等。
- 事件：`message_update`（text / thinking / toolcall delta）、`tool_execution_*`、`agent_settled`。
- 历史线程：扫描 `~/.pi/agent/sessions/--<编码后的cwd>--/*.jsonl`（可用 `PI_CODING_AGENT_DIR` / `PI_CODING_AGENT_SESSION_DIR` 覆盖）。
- CLI 路径默认解析 `node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`，也可用 `PIX_PI_CLI` 指定。

文档：[`rpc.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/rpc.md)、[`sdk.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/sdk.md)。

---

## English

**pix** is a Codex-style desktop coding app. The UI follows the Codex desktop layout (sidebar of project-grouped threads, streamed conversation, tool cards, diff review, bottom composer) without OpenAI trademarks or assets. All coding work is done by the **pi** agent over RPC (`pi --mode rpc`). Sessions are pi’s JSONL files under `~/.pi/agent/sessions/`.

License: **MITNC-1.0** (`LicenseRef-MITNC-1.0`) — see `LICENSE`. Copyright (c) 2026 Binbin YE.

```bash
pnpm install
pnpm dev             # Electron app
PIX_DEMO=1 pnpm dev
pnpm preview:ui      # renderer-only, recorded demo stream
pnpm test && pnpm typecheck && pnpm lint && pnpm build
```

Configure models the same way as pi: `pi` then `/login`, or export `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `OPENROUTER_API_KEY`. With no credentials, pix stays usable via the offline recorded event stream.
