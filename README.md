# wf-hana-to-dsh

![wf-hana-to-dsh 工作流示意:把 Hana App 的行为合同逐项映射到 DSH 插件](assets/readme/hero.svg)

把「Hana 里能用的一个 App」变成「DSH 里能安装、能打开、模型能真正调用的一个原生插件」。

移植单位是**行为合同**：模型看到什么工具、用户看到什么入口、数据存到哪里、触发后产生什么结果。
卡片像素和宿主 DOM 只在目标 DSH 能承接时参考，不能照搬。也不在 DSH 背后偷偷常驻一个 Hana。

## 什么时候用

整段按这里走：

- 「把这个 Hana App / 卡片 / 工具搬到 DSH」「做成 DSH 插件」「评估能不能移植」
- 已有 Hana 扩展，希望它在 DSH 里继续提供相同能力
- 已经有一版移植，需要补齐能力、修安装后不可调用、做数据迁移或重新验收

不在这里：

- 从零开发 Hana App → `wf-hana-app`
- 与 Hana 无关的 DSH 插件 → `wf-dsh-plugin`
- 只研究两边 SDK 的一个 API → 直接读对应 `references/`

## 五条原则

1. **先审计，后写码。** 没有能力清单就动手，最后只会得到一个「装上了但没用」的空插件。
2. **逐能力映射。** 能直接移植的直接移植；不能的就用 DSH 宿主能力替代；替代不了就明确标阻塞或降级。
3. **不静默丢功能。** 每个 Hana 能力都必须在 `port-plan.json` 留一行，写明目标、状态和证据。
4. **安装不等于可用。** 最后必须在 DSH 里真实调用一次工具、打开一次界面、重启后再验证一次。
5. **数据只迁不毁。** 不写回 Hana 目录；迁移前备份，迁移逻辑可重复执行，并保留回滚路径。

## 八个阶段

| 阶段 | 做什么 | 产出 |
| --- | --- | --- |
| 1 | 定位源 App，盘清清单、入口、界面、数据与运行依赖 | 源审计报告 + 初始 `port-plan.json` |
| 2 | 把每项能力分成直接移植、改写、替代、阻塞或降级 | 用户确认过的能力对照表 |
| 3 | 定目标包名、工具/命令名、UI 承载、数据目录和验收口径 | 移植契约 |
| 4 | 搭 DSH 骨架，先证明空插件能装、测试全绿 | 可运行的基线插件 |
| 5 | 移植 Host 能力：工具、命令、路由、存储、网络、事件和迁移 | 模型可调用、数据可落盘的后端 |
| 6 | 移植用户界面：对话内卡片、设置页、侧栏面板或命令入口 | 真实 DSH 界面 |
| 7 | 三层验证：单测、真实界面、装进 profile 并实际触发 | 验收记录 + 更新后的 `port-plan.json` |
| 8 | 打包、写迁移说明、发布或交付 | 可安装插件 + 覆盖清单 + 回滚说明 |

阶段 2、3、7 必须停下来给用户看。阶段 2 确认「哪些能迁、哪些不迁」；阶段 3 确认界面和数据边界；阶段 7 请用户实际点一次核心流程。

## 只依赖两个工作流

- `wf-hana-app`：负责 Hana 侧的目标、卡片、设计下游和数据边界。
- `wf-dsh-plugin`：负责 DSH 骨架、Host/Client、实现、验证和发布。

不在这里重复登记 `wf-design`、`wf-vibecode`、`wf-github-ops` 等下游技能。它们由上面两个工作流在各自阶段按需调用；否则同一件事会出现两条并行路径，版本漂移也会被重复计算。

## 自带工具

```bash
node scripts/port-plan.mjs scan  --app <Hana App 目录> --out audit.json --plan port-plan.json
node scripts/port-plan.mjs check --plan port-plan.json --plugin <DSH 插件目录>
```

只读源 App 和目标插件；只有显式传 `--out` / `--plan` 时才写 JSON。退出码：0 通过 / 1 有阻断 / 2 用法或环境错误 / 3 计划或路径疑似过时。

## 参考

- [`references/porting-matrix.md`](references/porting-matrix.md)：Hana 能力到 DSH 落点的逐项对照，标出必须实测和明确阻塞的部分。
- [`references/dsh-contract-notes.md`](references/dsh-contract-notes.md)：DSH 插槽、工具、命令、路由和生命周期约束快照。
- [`references/playbook.md`](references/playbook.md)：每阶段的接手、交出、判据、停点和失败处理。
- [`references/habits.md`](references/habits.md)：红线与踩坑。

## 安装

```bash
npx skills add hayou2002/wf-hana-to-dsh
```

## 依赖

- Node.js 22+
- 可读的 Hana App 目录
- 一台已安装 DSH 的机器

## 同系列

- [wf-hana-app](https://github.com/hayou2002/wf-hana-app)：Hana 扩展应用开发
- [wf-dsh-plugin](https://github.com/hayou2002/wf-dsh-plugin)：DSH 插件开发
- [wf-maker](https://github.com/hayou2002/wf-maker)：把流程做成工作流 Skill

## 许可

MIT
