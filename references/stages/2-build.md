# 阶段 4–6 · 实现

## 阶段 4 · 搭 Hana 骨架并证明基线

### 接手

阶段 3 确认的 App 身份、入口和验收。

### 步骤

1. 用 `wf-hana-app` 的创建脚本起骨架，不手抄旧 App：

   ```powershell
   python "<wf-hana-app>\vendor\hana-app-creator\scripts\create_hana_app.py" --help
   ```

2. 先只做空壳：`manifest.json`、`index.js`、一张最小卡片。
3. 打包并装进 Hana：

   ```powershell
   node "<wf-hana-app>\vendor\hana-app-creator\scripts\pack_app.mjs" "<app>"
   node "<wf-hana-app>\vendor\hana-app-creator\scripts\validate_app.mjs" "<app>"
   ```

4. 在真实 Hana 里安装、打开卡片、重启后再打开一次。
5. 记录基线：安装路径、Hana 版本、卡片截图、重启后的状态。

### 交出

一个能装进 Hana、能打开卡片、重启后还在的空壳 App。

### 判据

- `manifest.json` 是 `manifestVersion: 2`，入口和卡片声明能被 Hana 识别。
- `pack_app.mjs` 和 `validate_app.mjs` 没有阻断错误。
- 真实 Hana 里能看到 App、能打开卡片、重启后仍在。
- 此时还没有移植任何业务能力；基线失败不进入阶段 5。

### 停点

空壳装不上或打不开时停下，先修基线，不继续写业务。

### 失败时怎么办

- 打包过了但装不上：先看 `manifest.json`、App id、入口路径和 Hana 版本，不要改业务代码。
- 装上但卡片空白：先查卡片路径、资源引用和控制台错误；不要用补丁掩盖。
- Windows 下 App 目录被锁：检查是否把 `skills/` 塞进了 App；默认改成独立技能包。

## 阶段 5 · 移植 Host 能力

### 接手

可安装的空壳 App + 阶段 2 的能力对照表。

### 步骤

1. 按能力逐项移植，不一次性全改：
   - 工具：`ctx.tools.register`，先保留参数 schema，再改返回形状。
   - 命令：`ctx.commands.register`，先保留名字和参数，再改返回/后续对话。
   - 路由：`ctx.routes.register`，保留鉴权和同源访问。
   - 存储：`sdk.storage.global` / `storage.agent()`，只写 `app-data`。
   - 网络：`sdk.network.fetch` + `manifest.network.allowedHosts`。
   - 进程：`ctx.process.resolveExecutable` + `app/process.spawn`。
   - 凭据：`ctx.credentials`，只在 Host 用。
   - 会话：`sdk.sessions` / `ctx.bus.request('session:*')`，只读写需要的那部分。
   - 事件：`ctx.hooks.on('agent/settled', ...)`，先核对目标版本有没有同名 hook。
   - 模型：`sdk.models.infer` / `streamEvents`，显式 provider/model。
2. 每移植一项，就在 `port-plan.json` 写 Hana 落点和验证证据；没验证的保持 `pending`。
3. 数据迁移：只从 DSH 读，写进 Hana；先备份，迁移逻辑可重复执行，失败能回滚。
4. 每完成一项就跑一次最小验证，不把十几个能力攒到最后一起调。

### 交出

模型可调用、数据可落盘、失败有返回的 Host 能力；`port-plan.json` 已更新。

### 判据

- 每个 `ported` / `substituted` 都有真实调用证据，不是只注册了。
- 工具在 Hana 的模型工具列表里真的出现，成功和失败各调用一次。
- 数据只写 `app-data`，DSH 源数据未被改写；重启后能读回。
- 没有把 DSH 的 Loader、私有模块或凭据直接复制过来。

### 停点

第一次写 DSH 数据或迁移用户数据前，先确认来源、备份位置和回滚方式。

### 失败时怎么办

- 工具注册了但模型看不到：先查工具名冲突、Host 半边是否真的加载、返回形状是否让加载失败。
- 路由 401/403：先确认 Hana 的鉴权和同源规则，不要直接关鉴权。
- 网络被拒：先看 `manifest.network.allowedHosts` 和目标域名，不要改成任意域。
- 数据写不进去：先确认沙箱只放行 `app-data/<appId>`，不要往 Hana 技能目录写。

## 阶段 6 · 移植用户界面

### 接手

阶段 5 可用的 Host 能力 + 阶段 2 选定的 UI 承载。

### 步骤

1. 卡片路线：写 `ui/*.html`，把 DSH 的数据协议改成卡片能读的 JSON/HTML；先做最小可用界面，再加视觉。
2. 宿主入口路线：按公开 `contributes` 接 `messageActions`、`inputStatus`、`keybindings`、`inputBanner`、`companions` 或 `shell.overlay`。
3. 设置页：`contributes.settings` + `ctx.config`；业务配置由 Host 校验，卡片只存显示偏好。
4. 视觉：用 Hana 卡片的设计变量和窄画布约束，不复制 DSH 的 DOM/CSS；需要设计判断时走 `wf-design`。
5. 只有用户明确接受升级风险时，才考虑渲染层补丁；补丁要写清入口、影响和回滚。

### 交出

真实 Hana 里能打开、点击、关闭、重开的界面；`port-plan.json` 已更新。

### 判据

- 卡片在真实 Hana 里出现，不是只在浏览器预览里。
- 入口点击能调用对应工具或路由，失败有可见反馈。
- 关闭后没有残留节点、定时器、监听或子进程。
- 没有硬编码 DSH 的 CSS-module 类名、内部包或未公开 slot。

### 停点

UI 承载或窄画布方案不确定时，先给用户看一个最小样张，确认后再做完整界面。

### 失败时怎么办

- 卡片能开但按钮没反应：先查卡片到 Host 的消息通道和工具名，不要先改样式。
- 入口在目标 Hana 版本不存在：回到阶段 2 换公开入口，或标阻塞；不要伪造一个看不见的按钮。
- 窄画布放不下：先减内容、拆卡片，不缩字号硬塞。

