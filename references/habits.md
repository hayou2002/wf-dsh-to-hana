# Hana → DSH 移植习惯与红线

每踩一次坑就往这里追加一条，写清「什么情况、怎么错、正确做法」。以下是这类移植最容易返工的地方。

## 一、先决定不做什么

- **不默认做运行时桥。** 用隐藏 Hana 进程或 Electron 窗口去承载 DSH 插件，会把安装、崩溃、权限、升级和数据同步重新绑在一起。用户要求时先说明维护成本，再单独设计。
- **不承诺不存在的宿主能力。** DSH 没有同名的消息按钮、管理卡片或受管运行时，就明确写 `blocked` 或 `degraded`，不要用假按钮或假提示绕过。
- **不把 Hana 的 App 权限账本当 DSH 的安全边界。** DSH 插件没有同构的安装审核；权限和配置要在 Host 代码里重新实现并写进文档。

## 二、代码层硬规则

- `__ModuleLoader__.load({ id })` 必须等于 `package.json.name`；不一致时浏览器半边不会加载。
- Client 只平铺导出 `exports.apply` / `exports.inject`，不要 `export default`。
- 所有使用 `ctx.<service>` 的地方先写进 `inject`；可选服务用 `ctx.get` 或延迟注入。
- Host 服务在 `ctx.inject` 回调内使用；不要在 `apply` 开头把 `ctx.get('tools')` 的结果缓存成 `undefined`。
- 所有注册都返回或接入注销器；不要只加不减，否则重启或重载后会重复出现。
- Client 不依赖 CSS-module 哈希类名和 Hana 的 DOM 结构；用目标 DSH 的稳定 slot、`data-*` 和设计 token。
- 自定义样式打 `data-plugin` / `data-plugin-css`，卸载时移除。

## 三、卡片和界面

- **对话内卡片不是工具 renderer。** DSH 的工具结果渲染是受限枚举；需要视觉卡片时，Host 工具把内容写成 fence 文本，Client 注册对应 fence。
- **卡片 iframe 要有沙箱和来源控制。** 不要把任意用户 HTML 以同源权限直接塞进宿主页面。
- **管理页不是 Hana 卡片画布。** 设置页、主面板和侧栏面板是三套不同座位；先查目标版本实际声明了哪个。
- **不要照搬固定尺寸。** Hana 卡片默认宽度和拖动假设在 DSH 不成立；窄宽度、空状态和关闭状态都要单独验证。
- **消息按钮和输入栏按钮只在真实座位存在时注册。** 座位变化快，`ctx.slots.snapshot()` 比记忆可靠。

## 四、数据与迁移

- Hana 的 App 数据目录只读。迁移前备份，迁移脚本要有 dry-run 和版本标记。
- 不把 Hana 的 `app-data` 直接当 DSH 数据目录；两边目录语义不同。
- 迁移失败时保留原数据和中间产物，不删除源文件，不用「重新装一次」掩盖问题。
- 存储写入要原子；至少考虑进程中断、JSON 损坏和重复执行。
- 不把密钥、token、cookie、真实会话内容写进 `port-plan.json`、截图或 README。

## 五、验证纪律

- **安装成功不是验收。** 必须实际调用一个模型工具，并在真实 DSH 会话里看到结果。
- **打开一张截图不是验收。** 要点击核心按钮，确认 Host 收到请求、状态变化、重开后仍保留。
- **单元测试通过不是验收。** Client 半边、slot、profile 装载和权限都只能在真实宿主里验证。
- **重启是必测项。** 持久数据、自动注册、事件监听和清理问题通常重启才暴露。
- **卸载也要测。** 删除插件后检查残留节点、监听、定时器、子进程和重复注册。

## 六、Windows 与工具链

- 使用桌面版自带 CLI 安装；PATH 上可能有另一个 `dsh` 版本。
- PowerShell 下 `.ps1` 包装器可能被策略拦截，优先调用 `.cmd` 入口。
- 路径含空格时用引号；不要在脚本里拼接未转义的用户输入。
- 截图和日志里不出现真实用户名、绝对私有路径、token 或会话标题。

## 七、本机 2026-12-01 实测补充

- 当前 Hana `1.6.6`，DSH 桌面 `0.2.2-rc.5`；目标版本变化后先重核 slot、命令和路由契约。
- 本机可用 DSH Host 服务包括 `tools`、`systemPrompt`、`llm`、`webServer`、`connection`、`commands`、`skills`、`storage`、`jobs`、`approval` 等，但**不代表每个服务都有全部方法**。
- `dsh-hana-cards` 已经验证过：Host 工具返回 `hana-card` fence，Client 注册 `conversation.chat.markdown.fence` 渲染；这是可复用的卡片落点。
