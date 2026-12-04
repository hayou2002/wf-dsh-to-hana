# DSH → Hana 能力对照

本表是移植起点，不是「全部 API 已一一对应」的证明。DSH 版本、Hana 版本和已装插件都会改变结果；
每次先跑 `port-plan.mjs scan`，再用目标运行时的真实类型、样例和界面核对。

状态口径：

- **直接**：两边有同类公开入口，改形状即可。
- **改写**：入口存在，但对象形状、生命周期或返回格式需要适配。
- **替代**：没有同名入口，但 Hana 有能实现同一用户结果的机制。
- **阻塞**：当前 Hana 没有可靠公开入口；不得假装可用。
- **待核**：目标版本可能有，但必须先实测，不能凭表名判断。

## 一、Host 与模型能力

| DSH 能力 | 常见入口 | Hana 落点 | 状态 | 移植要点 |
| --- | --- | --- | --- | --- |
| 插件包与生命周期 | `package.json` + `cordis.patch.yml` + `apply(ctx, config)` | `manifest.json` + `defineApp(async sdk => ...)` + `ctx.effect` | 改写 | 去掉 `apply` / `inject` / Loader 假设；按 Hana App 的启动和卸载顺序重写。 |
| 模型工具 | `ctx.tools.register({ name, description, parameters, execute })` | `ctx.tools.register(...)` | 直接/改写 | 参数 schema 可保留；返回形状按 Hana；工具名全局唯一，必须真的出现在模型工具列表里。 |
| 工具自定义渲染 | `output.render` 返回 HTML / ChatNode | 卡片 + `contributes.cards` | 替代 | Hana 工具结果不要塞 DSH 渲染器；需要富交互时返回卡片入口或 `hana-card`。 |
| 斜杠命令 | `ctx.commands.register({ name, input, handler })` | `ctx.commands.register({ name, aliases, handler })` | 直接/改写 | 命令名避免冲突；返回结构和后续对话方式按 Hana，不沿用 DSH 的 `followup`。 |
| 系统提示 | `ctx.systemPrompt.section({ name, order, text })` | `ctx.systemPrompt` | 直接 | 把「什么时候用」写成明确条件，不复制无关品牌文案。 |
| 会话事件 | `ctx.on('session/event', ...)` | `ctx.hooks.on('agent/settled', ...)` / `ctx.bus` | 改写 | 不是所有 DSH 事件都有同名 Hana hook；先列实际需要的事件，再逐条实测。 |
| 会话读写 / 发送 | `agents` / 会话服务 | `sdk.sessions` / `ctx.bus.request('session:*')` | 改写 | 只读写用户需要的那部分；不抓 Hana 私有目录。 |
| 模型调用 | `llm.prepareCall` / `llm.stream` | `sdk.models.infer` / `sdk.models.streamEvents` | 改写 | 显式 provider/model；错误和用量归 Host；不沿用 DSH 的隐式配置。 |
| 后台任务 | `jobs` / 任务服务 | `sdk.tasks` / `ctx.tasks.registerHandler` | 改写/待核 | 先确认目标 Hana 有持久任务服务；没有就只做前台工具或标阻塞。 |
| 媒体 / Provider | `ctx.media.*` / 插件 Provider | `ctx.media.registerAdapter` / `registerCapabilitySource` | 改写 | 图片、视频、TTS、音频生成按 Hana 合同；自定义 ASR Provider 目前没有公开入口。 |
| MCP 客户端 | DSH MCP client / 配置 | `sdk.mcp` | 改写 | 重新配置连接和凭据，不复制 DSH 的 MCP 连接。 |
| 资源 / 文件 | 文件 / 会话资源服务 | `sdk.resources` | 改写 | 文件身份、会话绑定和权限由 Hana 重新盖章；不手写临时路径冒充资源。 |
| 连接 / bus | `connection` / cordis 事件 | `sdk.bus` / `ctx.bus.request` | 改写 | 只开放最小 RPC；不把内部 bus 暴露给卡片。 |
| 剪贴板 | Client Clipboard API | `sdk.clipboard` / `app/ui.clipboard-write` | 改写 | 写入前要有用户动作；失败要可见。 |
| 凭据 | DSH 凭据 / 配置服务 | `ctx.credentials` / `provider:credentials` | 改写 | 密钥只在 Host 用；不进卡片、日志、README 或计划文件。 |
| 子进程 | Host 子进程 / `child_process` | `ctx.process.resolveExecutable` + `app/process.spawn` | 改写 | 用户点按后执行；校验路径、参数、超时和终止。 |
| 本地 HTTP / WS 服务 | Host 路由或独立服务 | App 自建 HTTP/WS | 改写/阻塞 | 端口、鉴权、启动/停止和清理重新设计；不能依赖 DSH 的宿主票据。 |
| 存储 | `$DSH_HOME/<包名>/` | `sdk.storage.global` / `storage.agent()` / `sdk.dataDir` | 改写 | 只写 `app-data/<appId>`；原子写入、版本化、可恢复。 |
| 路由 | `ctx.webServer.register({ kind: 'prefix', path, ... })` | `ctx.routes.register()` | 直接/改写 | 保留鉴权和同源访问；卡片只请求自己的前缀。 |
| 出站网络 | Host `fetch` + 允许列表 | `sdk.network.fetch` + `manifest.network.allowedHosts` | 改写 | 域名写进清单；方法、超时、响应上限自己控。 |
| 安装 / 卸载 | DSH profile + 包管理器 | Hana App 安装 + 市场 | 改写 | 用 Hana 原生安装；卸载后保留/迁移哪些数据写进 README。 |
| 技能 / 提示包 | DSH skills / system prompt 片段 | App 自带 `skills/` 或独立技能包 | 改写 | Windows 下 App 自带 `skills/` 会锁目录；默认做独立技能包。 |

## 二、UI 与交互

| DSH 能力 | 常见入口 | Hana 落点 | 状态 | 移植要点 |
| --- | --- | --- | --- | --- |
| 对话内 Markdown fence | `conversation.chat.markdown.fence` | `contributes.cards` + `ui/*.html` | 替代/改写 | 卡片是 Hana 的主界面；把 fence 的数据协议改成卡片能读的 JSON 或 HTML。 |
| 自定义聊天节点 | `conversation.chat.node` | 卡片 HTML | 替代 | 不假设 Hana 有同构 ChatNode；优先卡片，必要时用受控 iframe。 |
| 设置页 | `settings.section` | `contributes.settings` + `ctx.config` | 改写 | 配置 schema 保留；卡片只存显示偏好，业务配置由 Host 校验。 |
| 主面板 / 侧栏 | `main` / `sidebar.panellist` | 卡片 `page` 形态 | 替代/阻塞 | Hana 没有同名侧栏 slot；长期页面做成卡片，常驻入口另找公开 contributes。 |
| 会话头部动作 | `conversation.session.header.actions` | `contributes.ui.messageActions` / `inputStatus` / `keybindings` | 替代/待核 | 位置不同但用户结果可能等价；先选最接近的公开入口，不伪造按钮。 |
| 输入区按钮 / 状态 | Client slot | `contributes.ui.inputStatus` | 改写 | 输入区座位变化快，必须在目标 Hana 版本实测。 |
| 输入框上方提示 | Client slot | `ctx.inputBanner` / `contributes.ui.companions` | 改写 | 锚点 `hana/composer`；注意多实例和清理。 |
| 全局浮层 | `shell.overlay` | `shell.overlay` | 直接/改写 | 关闭时删节点、断监听、清定时器；桌面窗口注意拖拽区域。 |
| 快捷键 | DSH 快捷键服务 / Client keydown | `contributes.ui.keybindings` | 改写 | 避开输入法组字；用宿主注册，不把浏览器事件当全局快捷键。 |
| 结构化追问 | 对话工具 / 表单 | `ctx.userInteraction` / `sdk.inputPanel` | 改写 | 收集结构化回答；不要用卡片自己造一套无法回传的表单。 |
| React / DOM / CSS | Client bundle、CSS-module | 卡片 HTML + Hana 设计变量 | 改写 | 不复制 DSH DOM/CSS；卡片用 Hana 的主题变量和窄画布约束。 |
| 多语言 | `locale/{en,zh}.json` | App 文案 / 卡片文案 | 改写 | Hana 没有同名 locale 包约定时，文案集中放一处，别散在卡片里。 |
| 通知 | DSH 浮层 / 状态条 | 卡片提示 / `shell.overlay` | 改写/待核 | 没有宿主通知就显示在卡片内，不假装系统通知。 |

## 三、明确不要搬的东西

- DSH 的 Loader、profile、`cordis.patch.yml` 组合树和 `apply/inject` 生命周期。
- 把整个 DSH 运行时或 `node_modules` 塞进 Hana App，再由子进程启动一个隐藏 DSH。
- DSH 的私有会话库、凭据、插件缓存和 profile 目录。
- DSH Client 的 React 组件、CSS-module 类名、内部包导入和未公开 slot。
- Hana 的渲染层补丁（除非用户明确接受升级风险，并写清回滚）。
- 用卡片固定宽度、拖动、无限画布去复制 DSH 的桌面面板假设。

## 四、移植时的最小验收组合

每个首版至少验证：

1. 一个工具：在 Hana 会话里注册、模型可见、真实调用、成功和失败返回。
2. 一个 UI 入口：卡片或公开入口出现、打开、点击、关闭、重开。
3. 一条数据路径：从 DSH 读、写入 `app-data`、重启后读取、卸载后清理；DSH 源数据不变。
4. 一次安装：在 Hana 里出现并启用，不靠开发目录或隐藏进程。

只有这些组合都成立，`port-plan.json` 才允许把对应能力标为 `ported` 或 `substituted`。
