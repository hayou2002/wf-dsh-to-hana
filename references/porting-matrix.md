# Hana → DSH 能力对照

本表是移植起点，不是「全部 API 已一一对应」的证明。目标 DSH 版本、Hana 版本和已装插件都会改变结果；
每次移植先跑 `port-plan.mjs scan`，再用目标运行时的类型声明和真实界面核对。

状态口径：

- **直接**：两边有同类公开入口，保留行为即可。
- **改写**：入口存在，但对象形状、生命周期或返回格式需要适配。
- **替代**：没有同名入口，但 DSH 有能实现同一用户结果的宿主机制。
- **阻塞**：当前 DSH 没有可靠公开入口；不得假装可用。

## 一、Host 与模型能力

| Hana 能力 | 常见来源 | DSH 落点 | 状态 | 移植要点 |
| --- | --- | --- | --- | --- |
| v2 App 启动 | `defineApp(async sdk => ...)`、`export default`、入口 `index.js` | Host 半边 `apply(ctx, config)`；服务用 `ctx.inject` 等齐 | 改写 | DSH 不暴露 Hana 的 `AppSdk`；把域方法换成 DSH 服务。不得保留 `export default`。 |
| 模型工具 | `ctx.tools.register({ name, description, parameters, execute })` | `ctx.tools.register(definition)` | 直接/改写 | 参数 schema 可保留；输出 renderer 只能使用目标 DSH 支持的形状。需要视觉结果时，工具返回 fence 文本，由 Client 渲染。 |
| 工具返回自定义 HTML 卡片 | 工具 output render 返回 HTML 或卡片组件 | 工具文本结果 + `conversation.chat.markdown.fence` 渲染 | 替代 | DSH 工具结果渲染器是封闭枚举，不能把任意 HTML 塞进工具 render。 |
| 斜杠命令 | `ctx.commands.register({ name, aliases, handler })` | `ctx.commands.register({ name, input, handler })` | 直接/改写 | 返回结构、invocation 字段和 `followup` 方式要按 DSH；不要沿用 Hana 的 `reply()` 假设。 |
| 系统提示/行为规则 | `ctx.systemPrompt`、Hana App 说明或系统提示片段 | `ctx.systemPrompt.section({ name, order, text })` | 直接 | 把「主动用卡片」等行为写成明确条件，不复制无关品牌文案。 |
| 会话事件钩子 | `agent/settled`、`agent/pre-step`、`tools/pre-execute` 等 | `ctx.on('session/event', ...)` + 目标 DSH 公开事件；生命周期用 `ctx.effect` | 改写 | 不是所有 Hana hook 都有同名事件；必须按实际事件验证，不得用轮询假装 hook。 |
| 会话读取/发送 | `sdk.sessions`、`ctx.bus.request('session:*')` | DSH `agents` / 会话服务；工具执行上下文 | 改写/阻塞 | 目标服务是否可读写、是否能发消息必须以实际版本为准；不能直接抓 Hana 目录。 |
| Agent 服务 | `sdk.agents`、Agent profile 查询/创建 | DSH `agents` 服务或 `agent-preset` 机制 | 改写/可能阻塞 | 只迁用户需要的 Agent 行为；不要把 Hana 私有 Agent 目录直接搬过去。 |
| 模型调用 | `sdk.models.infer`、`sdk.models.streamEvents` | DSH `llm.prepareCall/stream`，显式 provider/model | 改写 | 不沿用 Hana 的隐式模型选择；错误和用量归 Host 管理。 |
| 后台任务 | `sdk.tasks`、`ctx.tasks.registerHandler` | DSH `jobs` 或目标版本的任务服务 | 改写/可能阻塞 | 先确认 DSH 的任务 API；没有持久任务服务时，只能做前台工具或标阻塞。 |
| 媒体/语音 Provider | `ctx.media.registerAdapter`、`contributes.providers`、TTS/ASR | 目标 DSH 已有的 media/LLM 服务或工具 | 改写/可能阻塞 | 没有对应 Provider 合同时，降级成普通工具，不能伪造宿主能力。 |
| MCP 客户端 | `sdk.mcp`、MCP server 查询/调用 | DSH 的 MCP client/config（若目标版本提供） | 改写/可能阻塞 | 不要把 Hana 的 MCP 连接和凭据直接复制；重新配置并验证目标连接。 |
| 资源/文件 | `sdk.resources`、session/resource IO | DSH 文件/会话资源服务，或 Host 读写 | 改写 | 文件身份、会话绑定和权限由目标宿主重新盖章；不能手写临时路径冒充资源。 |
| App bus | `sdk.bus`、`ctx.bus.request/subscribe` | DSH `connection` / cordis 事件 / Host 模块 API | 改写 | 不暴露内部 bus 给 Client；只开放最小 RPC 或 HTTP 路由。 |
| 剪贴板 | `sdk.clipboard`、`app/ui.clipboard-write` | Client Clipboard API + 用户操作 | 改写/可能阻塞 | 浏览器权限和桌面 IPC 不同；写入前要有用户动作，失败要可见。 |
| 凭据读取 | `ctx.credentials`、`provider:credentials` | DSH 凭据/配置服务；否则用户配置在 `$DSH_HOME` | 改写 | 密钥只在 Host 使用；不进 Client、日志、README 或计划文件。 |
| 本机进程/可执行文件 | `ctx.process.resolveExecutable`、`app/process.spawn` | DSH Host 子进程/宿主服务（若存在） | 改写/可能阻塞 | 校验路径、参数、超时和终止；没有宿主服务时先问用户是否接受本机执行权限。 |
| 自建 HTTP/WebSocket 服务 | `ctx.runtime.start`、`service`、`serve` | DSH Host 模块内路由；必要时独立外部服务 | 改写/阻塞 | DSH 插件不是通用的 Electron 托管运行时；不能把 Hana 的受管服务启动器原样搬来。 |
| Hana App 权限声明 | `manifest.capabilities`、安装审核 | DSH 没有同名 App 权限账本 | 改写 | 把能力声明改为代码级检查、配置项和 README；不能宣称 DSH 有同等安装审核。 |

## 二、UI 与交互

| Hana 能力 | 常见来源 | DSH 落点 | 状态 | 移植要点 |
| --- | --- | --- | --- | --- |
| 对话内交互卡片 | `contributes.cards`、`hana-card` fence、卡片 iframe | `conversation.chat.markdown.fence` + keyed renderer | 替代 | Host 工具返回带 fence 的文本；Client 只渲染自己的卡片格式。 |
| 独立卡片/管理页 | `contributes.cards` 的 `page` / 大面板 | `settings.section` 或目标 DSH 的 `main` / 面板插槽 | 替代 | 按真实 slot 清单选；不要假设 Hana 的卡片壳、拖动和画布会存在。 |
| 临时浮层 | `shell.overlay` 类宿主能力 | `shell.overlay` | 直接/改写 | 关闭时删节点、断监听、清定时器；桌面窗口注意拖拽区域。 |
| 消息下方按钮 | `contributes.ui.messageActions` | 可用消息/会话动作 slot；否则命令或入口 | 替代/待核 | 只有目标 DSH 声明该座位时才能注册；不能伪造一个看不见的按钮。 |
| 输入栏状态/按钮 | `contributes.ui.inputStatus` | 可用输入区 slot；否则会话头部动作或命令 | 替代/待核 | 输入框相关座位变化快，必须在目标版本查 slot 快照。 |
| 快捷键 | `contributes.ui.keybindings` | DSH 快捷键服务或 Client keydown | 改写/待核 | 避开输入法组字；优先用宿主注册，不把浏览器事件当全局快捷键。 |
| 宿主设置页 | `contributes.settings` + `ctx.config` | `settings.section` + 目标配置/本地 UI 状态 | 改写 | 配置 schema 保留；UI 只保存显示偏好，业务配置由 Host 校验。 |
| 卡片主题和样式 | Hana CSS 变量、卡片设计规范 | DSH 设计令牌和主题 | 改写 | 不要硬编码 Hana 主题变量；没有对应 token 时用最小局部样式并记录偏差。 |
| 自定义消息渲染 | `contributes.messageRenderers` | Markdown fence / 自定义 ChatNode（若目标公开） | 替代/待核 | 新 ChatNode 往往要改快照投影，成本高；优先 fence。 |
| 预览器/文档视图 | `contributes.previewers`、document-bound UI | DSH 现有预览或外部打开 | 改写/可能阻塞 | 先确认 DSH 是否暴露文档 surface；没有就保留导出/外部打开路径。 |
| App 窗口 | `sdk.windows`、`hana.window` | `shell.overlay`、DSH 面板或系统外部窗口 | 改写/可能阻塞 | 目标宿主没有同构的 App window bridge；不要复制 Electron 预加载脚本。 |
| Hana surfaces | `sdk.surfaces`、`openHost`、workspace/chat surface | DSH 面板/slot/浮层或外部打开 | 改写/可能阻塞 | 不要假设 DSH 有 Hana 的 workspace 宿主组件；先做最小入口。 |
| 通知 | `sdk.notifications`、宿主提示 | DSH 浮层/状态条或 Host 事件 | 改写/可能阻塞 | 通知生命周期由目标宿主管理；没有就显示在插件自身 UI。 |
| 实例与环境 | `sdk.instances`、`sdk.environments` | DSH profile / 插件实例 / Agent 配置 | 改写 | 多实例数据要隔离；不要把 Hana 的 environment id 当 DSH profile。 |

## 三、数据、网络与生命周期

| Hana 能力 | 常见来源 | DSH 落点 | 状态 | 移植要点 |
| --- | --- | --- | --- | --- |
| App 存储 | `sdk.storage.global`、`storage.agent()`、`sdk.dataDir` | `$DSH_HOME/<包名>/` 下的 JSON/JSONL | 改写 | 原子写入、版本化、可恢复；不要把 Hana 的 `app-data` 当目标目录。 |
| App 路由 | `ctx.routes.register()`、卡片 `/api/...` | `ctx.webServer.register({ kind: 'prefix', path, auth: 'required', handler })` | 直接/改写 | 保留鉴权、错误格式和同源访问；客户端 fetch 走自己的前缀。 |
| 出站网络 | `sdk.network.fetch` + `manifest.network.allowedHosts` | Host `fetch` + 配置的允许列表 | 改写 | 域名、方法、超时、响应上限放进配置；不要从 Client 直接请求任意域。 |
| 本地服务 | App 自建 HTTP/WS、`service.port` | Host 模块内逻辑或独立外部服务 | 改写/阻塞 | 端口、鉴权、启动/停止和清理要重新设计；不能依赖 Hana 的受管服务票据。 |
| 生命周期清理 | `disposeAsync`、`ctx.effect`、AbortSignal | `ctx.effect`、abort、`ctx.on` 的返回值 | 直接/改写 | 卸载必须断开事件、定时器、路由、子进程和 Client 节点。 |
| 公开数据共享 | `sdk.publicData.publish/read` | DSH 插件自有存储或目标公开服务 | 改写/可能阻塞 | 没有跨插件公开数据合同就各自存储；不要读取别的插件私有目录。 |
| App 安装/卸载 | Hana 安装记录、权限账本 | DSH profile + 包管理器 | 改写 | 使用 DSH 原生安装；卸载后保留/迁移哪些数据必须写进 README。 |

## 四、明确不要搬的东西

以下内容通常不能作为「移植」直接带入 DSH：

- Hana 的 Electron 主进程、渲染层补丁、`BrowserWindow`、预加载脚本和 `hana.ready()`。
- 把整个 Hana 安装目录塞进 DSH 插件，再由子进程启动一个隐藏 Hana。
- Hana 的权限账本、安装审核 UI、受管服务票据和 App 私有目录约定。
- Hana 卡片 DOM/CSS 的像素级复制，尤其是固定宽度、拖动、吸附和无限画布假设。
- 未经过目标 DSH 验证的 slot 名、CSS-module 类名和内部模块导入。

## 五、移植时的最小验收组合

每个首版至少验证：

1. 一个 Host 工具：注册、模型可见、真实调用、成功和失败返回。
2. 一个 UI 入口：出现、打开、点击、关闭、重开。
3. 一条数据路径：写入、重启后读取、卸载后清理，源 Hana 数据不变。
4. 一次安装：在 DSH profile 里出现并启用，不靠开发目录或隐藏进程。

只有这些组合都成立，`port-plan.json` 才允许把对应能力标为 `ported` 或 `substituted`。
