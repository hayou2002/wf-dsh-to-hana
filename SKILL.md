---
name: wf-hana-to-dsh
description: "把 Hana 扩展应用移植成 DSH 插件时先用这条：先盘清 Hana App 的工具、卡片、路由、存储与宿主能力，再按能力选择原生重写、DSH 宿主替代或明确降级，最后在 DSH 里真实安装并实际触发。触发场景：用户说把这个 Hana 应用/卡片/工具搬到 DSH、做成 DSH 插件、评估移植可行性、继续维护已经移植的版本。不要用于从零开发 Hana App（走 wf-hana-app）或与 Hana 无关的 DSH 插件（走 wf-dsh-plugin）；也不要默认做隐藏 Hana 运行时的万能桥。"
license: MIT
metadata:
  version: "0.1.1"
---

# Hana 应用移植到 DSH

把「Hana 里能用的一个 App」变成「DSH 里能安装、能打开、模型能真正调用的一个原生插件」。

这不是把 Electron 目录复制过去，也不是在 DSH 背后偷偷常驻一个 Hana。**移植单位是行为合同**：
模型看到什么工具、用户看到什么入口、数据存到哪里、触发后产生什么结果。卡片像素和宿主 DOM
只在目标 DSH 能承接时参考，不能照搬。

## 什么时候用

整段按这里走：

- 用户说「把这个 Hana App / Hana 卡片 / Hana 工具搬到 DSH」「做成 DSH 插件」「评估能不能移植」。
- 已有 Hana 扩展，希望它在 DSH 里继续提供相同能力，而不是每次打开 Hana。
- 已经有一版移植，需要补齐能力、修安装后不可调用、做数据迁移或重新验收。

不在这里：

- 从零开发 Hana App → `wf-hana-app`。
- 与 Hana 无关的 DSH 插件 → `wf-dsh-plugin`。
- 只研究两边 SDK 的一个 API → 直接读对应 `references/`，不必走完整流程。

## 核心原则

1. **先审计，后写码。** 没有能力清单就动手，最后只会得到一个「装上了但没用」的空插件。
2. **逐能力映射。** 能直接移植的直接移植；不能的就用 DSH 宿主能力替代；替代不了就明确标阻塞或降级。
3. **不静默丢功能。** 每个 Hana 能力都必须在 `port-plan.json` 留一行，写明目标、状态和证据。
4. **安装不等于可用。** 最后必须在 DSH 里真实调用一次工具、打开一次界面、重启后再验证一次。
5. **数据只迁不毁。** 不写回 Hana 目录；迁移前备份，迁移逻辑可重复执行，并保留回滚路径。

## 阶段

| 阶段 | 做什么 | 用哪个技能 | 产出 |
| --- | --- | --- | --- |
| 1 | 定位源 App，盘清清单、入口、界面、数据与运行依赖 | `wf-hana-app` + 本工作流脚本 | 源审计报告 + 初始 `port-plan.json` |
| 2 | 把每项能力分成直接移植、改写、替代、阻塞或降级，确认首版范围 | 本工作流 + 目标 DSH 契约 | 用户确认过的能力对照表 |
| 3 | 定目标包名、工具/命令名、UI 承载、数据目录和验收口径 | `wf-dsh-plugin` | 移植契约 |
| 4 | 搭 DSH 骨架，先证明空插件能装、测试全绿 | `wf-dsh-plugin` | 可运行的基线插件 |
| 5 | 移植 Host 能力：工具、命令、路由、存储、网络、事件和迁移 | `wf-dsh-plugin` | 模型可调用、数据可落盘的后端 |
| 6 | 移植用户界面：对话内卡片、设置页、侧栏面板或命令入口 | `wf-dsh-plugin`；Hana 侧的视觉结论从 `wf-hana-app` 接手 | 真实 DSH 界面 |
| 7 | 三层验证：单测、真实界面、装进 profile，并实际触发能力 | `wf-dsh-plugin` 的真实界面验证 | 验收记录 + 更新后的 `port-plan.json` |
| 8 | 打包、写迁移说明、发布或交付 | `wf-dsh-plugin`；需要独立仓库整理时由用户点名再走 | 可安装插件 + 覆盖清单 + 回滚说明 |

阶段 2、3、7 必须停下来给用户看。阶段 2 确认「哪些能迁、哪些不迁」；阶段 3 确认界面和数据边界；
阶段 7 请用户实际点一次核心流程。没有确认，不要进入下一阶段。

## 依赖边界

直接依赖只保留两条：

- `wf-hana-app`：负责 Hana 侧的目标、卡片、设计下游和数据边界。
- `wf-dsh-plugin`：负责 DSH 骨架、Host/Client、实现、验证和发布。

不在这里重复登记 `wf-design`、`wf-vibecode`、`wf-github-ops` 等下游技能。它们由上面两个工作流在各自的阶段按需调用；
否则同一件事会出现两条并行路径，版本漂移也会被重复计算。`wf-vibecode` 当前并不在 `wf-hana-app` 的直接引用里，
所以本工作流也不把它当作实现依赖；移植实现继续走目标侧专用的 `wf-dsh-plugin`。

## 能力对照与实施细节

先读 [porting-matrix.md](references/porting-matrix.md)。它把 Hana 的公开能力逐项对到 DSH 的落点，
并标出哪些必须实测、哪些是明确阻塞。DSH 的插槽、工具、命令、路由和生命周期约束以
[dsh-contract-notes.md](references/dsh-contract-notes.md) 为快照；目标机器版本更高时先重新核对。

## 我的习惯与红线

见 [habits.md](references/habits.md)。最要紧的四条：

1. **不做隐藏 Hana 运行时。** 除非用户明确要求并接受维护成本，否则只做原生移植。
2. **卡片不是天然能搬。** DSH 的自定义结果渲染有限；对话内卡片优先走 Markdown fence + 受控 iframe，
   管理页优先走 `settings.section` 或面板插槽。
3. **工具必须在模型工具列表里真的出现，并真的执行一次。** 只在 `package.json` 或代码里注册不算。
4. **密钥不落在前端、README、日志、port-plan 或截图里。** 只记录「需要什么、放在哪」。

## 依赖与环境

见 [environment.md](references/environment.md)，由 wf-maker 生成。至少需要 Node 22+、可读的 Hana App
目录和一台已安装 DSH 的机器。具体检查命令在 [playbook.md](references/playbook.md)。

## 详细步骤

每个阶段的接手、步骤、交出、判据、停点和失败处理见 [playbook.md](references/playbook.md)。
