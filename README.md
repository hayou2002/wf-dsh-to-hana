# wf-dsh-to-hana

> 当前版本：`0.0.1`（2026-12-04）

![wf-dsh-to-hana 工作流示意:先盘清 DSH 插件，再逐项映射到 Hana 卡片与工具，最后真装真调用](assets/readme/hero.svg)

把 **DSH 插件**移植成 **Hana（Open Hanako）扩展应用**时先走这条。

核心不是「把 DSH 搬过去」，而是：先盘清 DSH 插件现在到底做什么，再按 Hana v2 的公开能力逐项重做，
能接的接、能替代的替代、接不了的就明确标阻塞，最后在真实 Hana 里装一次、调用一次。

## 什么时候用

整段按这里走：

- 把这个 DSH 插件 / 功能搬到 Hana
- 做成 Hana App / 卡片 / 设置页
- 评估某个 DSH 插件能不能移植、要降级什么
- 继续维护已经移植到 Hana 的版本

不在这里：

- 从零开发 Hana App → `wf-hana-app`
- 与 Hana 无关的 DSH 插件 → `wf-dsh-plugin`
- 只查某个 SDK / 插件 API → 直接读对应 `references/`

## 八个阶段

| 阶段 | 做什么 | 产出 |
| --- | --- | --- |
| 1 审计 | 盘清 DSH 插件的包、工具、命令、路由、界面、数据和依赖 | 源审计 + 初始 `port-plan.json` |
| 2 分档 | 每项能力分成直接、改写、替代、阻塞、降级 | 用户确认的能力对照表 |
| 3 契约 | 定 Hana App 身份、入口、数据目录和验收 | 移植契约 |
| 4 骨架 | 空 App 能装、能开、重启后还在 | 可安装空壳 |
| 5 Host | 移植工具、命令、路由、存储、网络、事件 | 可调用、可落盘的后端 |
| 6 界面 | 卡片、设置页、消息按钮、输入栏入口或浮层 | 真实 Hana 界面 |
| 7 验证 | 单测、真实界面、安装重启、真实工具调用 | 验收记录 |
| 8 交付 | 打包、迁移说明、回滚、发布 | 可安装 App + 覆盖清单 |

阶段 2、3、7 结束必须停下来给用户确认；阶段 7 证据不齐不算完成。

## 能力怎么映射

先读 [`references/porting-matrix.md`](references/porting-matrix.md)：

- **直接**：两边有同类公开入口，改形状即可。
- **改写**：入口存在，但对象形状、生命周期或返回格式要适配。
- **替代**：目标入口不同，但 Hana 有能实现同一用户结果的机制。
- **阻塞**：当前 Hana 没有可靠公开入口，不能假装可用。

DSH 源侧契约见 [`references/dsh-source-notes.md`](references/dsh-source-notes.md)；
Hana 目标侧契约见 [`references/hana-target-notes.md`](references/hana-target-notes.md)。

## 三条硬边界

1. **不做隐藏 DSH 运行时。** 不把 DSH 打包进 App，也不起隐藏进程转发。
2. **不静默丢能力。** 每个能力都要有状态、缺口和证据。
3. **安装不等于可用。** 必须在真实 Hana 里打开卡片、调用工具、重启后再验证。

## 自带工具

```powershell
node scripts/port-plan.mjs scan --plugin <DSH 插件目录> --out <work>\dsh-audit.json --plan <work>\port-plan.json
node scripts/port-plan.mjs check --plan <work>\port-plan.json --app <Hana App 目录>
```

`scan` 只读源插件，静态收集工具、命令、路由、slot、网络域名、事件和疑似密钥；结果只是起点，必须人工补 3–5 条核心流程。
`check` 检查计划是否还有 `pending`、`degraded` / `blocked` 是否写清缺口、App 是否是 v2。

## 安装

仓库地址待定；本地使用时把整个目录复制到技能目录即可。发布后再补 `npx skills add` 命令。

## 依赖

- Node.js 22+
- 可读的 DSH 插件源码或安装目录
- 一台已安装 Hana 1.6.7+ 的机器
- `wf-hana-app`（目标侧创建、打包、验证）
- `wf-dsh-plugin`（源侧契约）

## 同系列

- [wf-hana-app](https://github.com/hayou2002/wf-hana-app)：Hana 扩展应用开发
- [wf-dsh-plugin](https://github.com/hayou2002/wf-dsh-plugin)：DSH 插件开发
- [wf-maker](https://github.com/hayou2002/wf-maker)：把流程做成工作流 Skill

## 许可

MIT
