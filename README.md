# wf-hana-to-dsh

![wf-hana-to-dsh 工作流示意:把 Hana App 的行为合同逐项映射到 DSH 插件](assets/readme/hero.svg)

把「Hana 里能用的一个 App」变成「DSH 里能安装、能打开、模型能真正调用的一个原生插件」。

移植单位是**行为合同**：模型看到什么工具、用户看到什么入口、数据存到哪里、触发后产生什么结果。
卡片像素和宿主 DOM 只在目标 DSH 能承接时参考，不能照搬。也不在 DSH 背后偷偷常驻一个 Hana。

这不是把 Electron 目录复制过去。能力对照先读 [`references/porting-matrix.md`](references/porting-matrix.md)。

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

先审计后写码、逐能力映射、不静默丢功能、安装不等于可用、数据只迁不毁。
完整规则见 [`SKILL.md` 的核心原则](SKILL.md#核心原则)。

## 八个阶段

审计 → 映射 → 定契约 → 搭骨架 → 移 Host → 移界面 → 三层验证 → 打包交付。
阶段 2、3、7 必须停下来给用户看；每一步的判据与停点见 [`SKILL.md` 的阶段表](SKILL.md#阶段)。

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
