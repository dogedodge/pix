# pix

**pix** 是一个面向本地代码仓库的桌面编程应用：左侧按项目分组线程，中间是可流式展示的对话与工具调用，右侧审阅文件 diff。界面语言靠近 OpenAI Codex 桌面端（布局、侧栏、composer、权限与主题），产品名是 **pix**，不使用 OpenAI 的商标、标志或资源。

所有编码工作由 [pi coding agent](https://github.com/earendil-works/pi)（npm `@earendil-works/pi-coding-agent`，MIT）完成。pix 在主进程里为每个项目文件夹启动 `pi --mode rpc`（JSONL stdin/stdout），把 message / thinking / tool / bash / edit 事件流进 UI。

许可证：**MIT + NO CLAUDE License（MITNC-1.0）**，见 [`LICENSE`](./LICENSE)。`package.json` 的 `license` 字段为 `LicenseRef-MITNC-1.0`。

![空状态](docs/screenshots/empty-state.png)

![带 diff 的线程](docs/screenshots/thread-diff.png)

![深色模式](docs/screenshots/dark-mode.png)

![账户 / 模型供应商](docs/screenshots/accounts.png)

![OAuth 登录](docs/screenshots/login-oauth.png)

![自定义供应商](docs/screenshots/custom-provider.png)

![pi 配置](docs/screenshots/pi-config.png)

## 功能（MVP）

- 打开本地项目文件夹
- 新建线程并与 agent 对话（含 follow-up / abort）
- 流式展示助手文本、思考、工具调用与命令输出
- 从 pi 的 edit/write 结果解析并展示文件 diff
- 读取 `~/.pi/agent/sessions/` 下该项目的历史线程（pi 的 JSONL session 文件）
- 从 pi 已配置的模型列表中切换 provider/model
- 无凭证时给出配置指引，并可使用内置 **demo** 回放（离线录制的事件流）
- **应用内登录**：Settings → 账户 / 模型供应商。API key 与 OAuth（浏览器 + device code + 手动回调）写入 `~/.pi/agent/auth.json`，不必再开 pi 终端 `/login`
- **自定义供应商**：表单写入 `~/.pi/agent/models.json`（保留未知字段）
- **pi 配置**：用户级 `~/.pi/agent` 与项目级 `.pi/` 的 settings / mcp / keybindings / SYSTEM.md / APPEND_SYSTEM.md / AGENTS.md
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

pix **不自带模型**。在应用内完成登录，不必使用 pi 终端：

1. 打开 Settings → **账户 / 模型供应商**。
2. API key 供应商：粘贴密钥（界面不会回显已保存的密钥）。
3. OAuth / 订阅供应商（ChatGPT/Codex、GitHub Copilot、Google、Kimi 等）：在系统浏览器中打开登录页，显示 device code，可取消，也可粘贴手动回调。
4. 自定义 OpenAI 兼容供应商：填写名称、base URL、API key、API 类型与模型列表，写入 `~/.pi/agent/models.json`。
5. 凭据变更后 pix 会重启 `pi --mode rpc`，使正在运行的会话用上新凭据。

也可继续用环境变量（`ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `OPENROUTER_API_KEY` 等）。完整供应商列表见 [pi Providers](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/providers.md)。

登录实现走 Node 子进程里的 pi `ModelRuntime`（`login` / `logout` / `listCredentials` / `getProviderAuthStatus`），而不是 Electron 主进程直接加载 SDK，以免撞上 `@silvia-odwyer/photon-node` 的原生模块 ABI。

没有 key 时，pix 会显示登录引导并打开账户页，同时允许用 **demo 引擎** 浏览界面（录制的 JSON 事件流，不会改磁盘上的项目文件）。强制 demo：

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

Sign in from **Settings → 账户 / 模型供应商** (API key, OAuth, custom `models.json` providers). Edit pi’s user and project config from **Settings → pi 配置**. You should not need the pi terminal or `/login`. Environment variables still work. With no credentials, pix stays usable via the offline recorded event stream.
