# Hana v2 目标侧契约

> 快照：Hana 1.6.7（2026-12-01），依据随宿主分发的 `APPS.md`、App 侧 `sdk/` 公开类型，
> 以及 `wf-hana-app` 的 SDK 能力表。Hana 升级后先复核，再按新版本改。
>
> 用途：移植时决定「DSH 的这项能力在 Hana 落到哪里」。源侧 DSH 契约见 [dsh-source-notes.md](dsh-source-notes.md)。

## 1. App 的形状

```text
manifest.json          # name / version / manifestVersion: 2 / contributes
index.js               # defineApp(async sdk => { ... })
ui/*.html              # 卡片界面
app-data/<appId>/      # 唯一可写目录（运行时）
```

- 入口是 `defineApp(async sdk => ...)`，不是 DSH 的 `apply(ctx, config)`。
- 卡片是主界面；`manifest.contributes.cards` 声明卡片入口。
- App 自带的 `skills/<id>/SKILL.md` 会被宿主注册为 `app:<appId>`，但对普通列表隐藏。
  **Windows 下这个目录会被监听，升级时改名报 `EPERM`，停用也不释放**；默认把技能做成独立包，不塞进 App。
- 打包用 `wf-hana-app` 的 `pack_app.mjs`，商店包另带 `.entry.json`。

## 2. 能直接接的能力

| 能力 | Hana 公开入口 | 移植要点 |
| --- | --- | --- |
| 模型工具 | `ctx.tools.register({ name, description, parameters, execute })` | 参数 schema 可保留；返回形状按 Hana；工具名全局唯一。 |
| 斜杠命令 | `ctx.commands.register({ name, aliases, handler })` | 命令名避免冲突；返回结构按 Hana，不沿用 DSH 的 `followup` 假设。 |
| App 路由 | `ctx.routes.register()` | 卡片和 App 后端自己的 API；鉴权与错误格式自己负责。 |
| App 存储 | `sdk.storage.global` / `storage.agent()` / `sdk.dataDir` | 只写 `app-data/<appId>`；原子写入、版本化、可恢复。 |
| 出站网络 | `sdk.network.fetch` + `manifest.network.allowedHosts` | 域名写进清单；方法、超时、响应上限自己控。 |
| 子进程 | `ctx.process.resolveExecutable` + `app/process.spawn` | 用户点按后执行；校验路径、参数、超时和终止。 |
| 系统提示 | `ctx.systemPrompt` | 把「什么时候用」写成明确条件，不复制品牌文案。 |
| 模型调用 | `sdk.models.infer` / `sdk.models.streamEvents` | 显式 provider/model；错误和用量归 Host 管理。 |
| 后台任务 | `sdk.tasks` / `ctx.tasks.registerHandler` | 先确认目标 Hana 版本有持久任务服务。 |
| 会话读写 | `ctx.bus.request("session:*")` / `sdk.sessions` | 只读写用户需要的那部分；不抓 Hana 私有目录。 |
| 生命周期 | `ctx.hooks.on("agent/settled", ...)` / `ctx.effect` | 卸载时断事件、定时器、路由、子进程和 DOM。 |
| 凭据 | `ctx.credentials` / `provider:credentials` | 只在 Host 用；不进卡片、日志、README 或计划文件。 |
| 媒体 | `ctx.media.registerAdapter` / `registerCapabilitySource` / `contributes.providers` | 图片、视频、TTS、音频生成；合同按目标版本。 |
| 宿主 ASR | `ctx.media.transcribeAudio` / `listSpeechRecognitionProviders` | 用宿主已有管线；自定义 ASR Provider 目前没有公开入口。 |
| 剪贴板 | `sdk.clipboard` / `app/ui.clipboard-write` | 写入前要有用户动作；失败要可见。 |
| MCP | `sdk.mcp` | 重新配置连接和凭据，不复制 DSH 的连接。 |

## 3. 界面落点

| 用户要的效果 | Hana 落点 | 备注 |
| --- | --- | --- |
| 对话里出现一张卡片 | `contributes.cards` + `ui/*.html` | 首选；可交互、可配置。 |
| 长期打开的管理页 | 卡片 `page` 形态 | 卡片本身就是页面。 |
| 回复下方按钮 | `contributes.ui.messageActions` | 点击调用 App 工具。 |
| 输入栏状态/按钮 | `contributes.ui.inputStatus` | 输入栏旁显示状态或按钮。 |
| 全局快捷键 | `contributes.ui.keybindings` | 避开输入法组字；用宿主注册。 |
| 输入框上方提示 | `ctx.inputBanner` / `contributes.ui.companions` | 锚点 `hana/composer`。 |
| 结构化追问 | `ctx.userInteraction` / `sdk.inputPanel` | 收集用户回答。 |
| 全局浮层 | `shell.overlay` | 关闭时删节点、断监听、清定时器。 |
| 设置页 | `contributes.settings` + `ctx.config` | 业务配置由 Host 校验；卡片只存显示偏好。 |

## 4. 当前没有公开入口

| 能力 | 现状 | 处理 |
| --- | --- | --- |
| 顶栏按钮 | 没有公开 `topbarActions` | 标阻塞，或用户明确接受渲染层补丁。 |
| 输入框旁原生话筒 | 没有公开录音入口；`Mod+Shift+M` 是宿主保留键 | 标阻塞，或用户明确接受补丁。 |
| 写当前输入框草稿 | 没有公开 composer API | 标阻塞，或用户明确接受补丁。 |
| 自定义 ASR Provider | 公开 adapter 类型不含 `speechRecognition` | 标阻塞；只能用宿主已有 ASR。 |
| 修改宿主渲染层 | 不属于公开 SDK | 只有用户明确要求才做补丁，并写清升级风险。 |
| 静默安装技能/扩展 | 沙箱只写 `app-data`，没有安装 API | 首次使用提示用户走 Hana 安装入口，不伪造成功。 |

## 5. 数据与安全边界

- 沙箱只放行 `app-data/<appId>`；不能写 `~/.hanako/skills`，也不能读别的 App 私有目录。
- 迁移只从 DSH 读，写进 Hana 的 `app-data/<appId>`；迁移前备份，逻辑可重复执行。
- 不写回 DSH 目录；不把 DSH 的 profile、会话库或凭据直接复制过来。
- 密钥只存在 Host 可读位置；卡片、截图、README、`port-plan.json` 只记「需要什么、放在哪」。

## 6. 目标侧最小验收

1. 空 App 能装进 Hana、打开卡片、重启后还在。
2. 一个工具在 Hana 会话里真的出现，并真的执行一次（成功和失败各一次）。
3. 一个界面入口能打开、点击、关闭、重开。
4. 一条数据路径：写入、重启后读取、卸载后清理；DSH 源数据未被改写。
5. 打包产物能装进一台干净的 Hana（或明确写「未验证」）。
