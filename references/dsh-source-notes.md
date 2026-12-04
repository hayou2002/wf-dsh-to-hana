# DSH 插件源侧契约

> 记录时间：2026-12-01  
> 本机实测：Hana `1.6.6`、DeepSeek Harness `0.2.2-rc.5`、Node `24.13.1`。  
> 依据：本机 DSH 桌面版、已安装插件源码，以及
> `~/.dsh/profiles/desktop/node_modules/dsh-hana/docs/DSH-CONTRACTS.md`。
>
> 用途：移植前审计 DSH 源插件，记录它「现在到底做什么」。目标侧 Hana 契约见 [hana-target-notes.md](hana-target-notes.md)。
> 目标机器升级后，先重新核对 `package.json`、运行时类型声明和真实 slot 清单。不要把本文件当永久 API 文档。

## 1. 包的形状

一个 DSH 插件至少是一个可被 Loader 装载的包：

```text
package.json
cordis.patch.yml
index.mjs 或 lib/index.js      # Host 半边
lib/client.js                  # Client 半边；有 UI 时必备
icon.svg
locale/{en,zh}.json
```

关键事实：

- `package.json.name` 是插件身份；Client 的 `__ModuleLoader__.load({ id })` 必须与它一致。
- 平铺导出 `exports.apply` / `exports.inject`，不要 `export default`。
- Host 半边的服务依赖先用 `ctx.inject([...], scope => ...)` 等齐，不在 `apply` 开头直接 `ctx.get`。
- `cordis.patch.yml` 必须插入一条启用的 Loader entry；只写了 `package.json` 不等于装进组合树。
- 有 UI 时 `exports["./client"]` 指向 Client bundle。

## 2. Host 能力

### 工具

```js
ctx.tools.register({
  name: 'meaningful_name',
  description: '给模型看的能力说明',
  parameters: { type: 'object', properties: {}, required: [] },
  output: { schema: { type: 'object', properties: {} }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
  execute: async (args) => ({ ok: true }),
})
```

- 返回注销器；用 `ctx.effect` 管理生命周期。
- 模型可见的工具名要和插件内注册一致；全局冲突要主动改名。
- 工具结果 renderer 是受限形状；需要富交互时，在文本结果里带一个 Markdown fence，由 Client 渲染。

### 命令

已安装插件 `dsh-oil-ui` 使用 `ctx.commands.register`，形状大致为：

```js
ctx.commands.register({
  name: 'my-command',
  description: '说明',
  input: { hint: '[参数]', attachments: true },
  handler: async (invocation) => ({ kind: 'success', text: '...' }),
})
```

- invocation 带原始输入、附件和 Agent；需要继续对话时走 `invocation.agent.followup`。
- 命令名是全局可见入口，避免与现有命令冲突。

### 路由

当前 DSH 允许：

```js
ctx.inject(['webServer'], (c) => {
  c.effect(() => c.webServer.register({
    kind: 'prefix',
    path: '/api/my-plugin',
    auth: 'required',
    handler: async (req, res) => { /* Node req/res */ },
  }), 'my-plugin: routes')
})
```

- 要保留鉴权；浏览器只请求自己的同源前缀。
- 用 `ctx.get('connection').admit(req)` 或当前版本对应方式确认 owner，不要默认所有请求都可信。

### 存储和网络

- 数据写在 `$DSH_HOME/<包名>/`，不要写进源码目录。
- 网络请求放在 Host，显式配置允许域名、方法、超时和最大响应体。
- 密钥只存在 Host 可读位置；Client 的 localStorage 只放 UI 偏好。

### 会话与事件

- 可用服务通常包括 `tools`、`systemPrompt`、`llm`、`agents`、`webServer`、`connection`、`settings`、`sessionPersistence`、`commands`、`skills`、`storage`、`jobs`、`approval`、`sessionTitle`。
- 会话事件监听可用 `ctx.on('session/event', (session, event) => ...)`；回复结束通常是 `turn/end` 一类事件，具体以目标版本事件类型为准。
- 所有监听、定时器和子进程放进 `ctx.effect` 的清理路径。
- 模型调用必须显式提供 provider 和 model；不能靠默认值或猜测。

## 3. Client 与 UI

已核实的常见 slot（目标版本可能增删，使用前查实际 `ctx.slots.snapshot()`）：

| slot | 用途 | 备注 |
| --- | --- | --- |
| `conversation.chat.markdown.fence` | 注册自定义 Markdown fence 渲染器 | key 为语言名；适合对话内 `hana-card` 卡片。 |
| `conversation.chat.node` | 注册自定义聊天节点 | keyed；投影会话事件成本高，优先 fence。 |
| `settings.section` | 设置区页面 | 最适合管理页和配置页。 |
| `main` | 主面板页面 | 需要目标 DSH 同时声明面板座位。 |
| `sidebar.panellist` / `sidebar.panellist.actions` | 侧栏面板入口和动作 | 不是所有发行版都有。 |
| `conversation.session.header.actions` | 会话头部动作 | 适合常驻小入口。 |
| `shell.overlay` | 全局浮层 | 关闭时必须彻底清理。 |

Client 约束：

- 顶层只注册 factory，DOM 操作和副作用放到 `apply()`。
- 注册使用稳定 id 和显式 order；重复 id 可能替换原有 cell。
- 不用 CSS-module 哈希类名、内部包导入或未声明的 slot。
- 注入的样式打 `data-plugin` / `data-plugin-css`；卸载时一并移除。
- 主题用 DSH token；不要硬编码 Hana 的 CSS 变量。

## 4. 安装与验收

本机桌面版 CLI：

```powershell
& "<DSH 安装目录>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add link:"<项目路径>"
```

- 不要用 PATH 上可能版本不一致的 `dsh`。
- 面向网页 profile 时，把 `desktop` 换成对应 profile 名。
- 装完重启 DSH，再在插件管理页确认为已启用。
- 安装成功、插件列表出现、单测通过，都**不等于**模型能调用工具或用户能看到界面。

## 5. 源侧基线证据

移植前先记录 DSH 侧「原本是什么样」，后面才能判断 Hana 版是否等价：

1. `node --test` 或项目自带检查的结果。
2. 真实 DSH 界面截图（合成数据）。
3. 一次真实工具调用的输入、输出和失败返回。
4. 一次真实 UI 打开/点击记录。
5. 重启 DSH 后的状态。
6. 数据目录、配置项和凭据来源清单（只记录位置，不记值）。

缺任何一项，`port-plan.json` 里对应能力只能标 `pending`，不能直接标 `ported`。
