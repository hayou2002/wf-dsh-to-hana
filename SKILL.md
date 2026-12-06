---
name: wf-dsh-to-hana
description: "把 DSH 插件移植成 Hana（Open Hanako）扩展应用时先走这条：先盘清 DSH 插件的工具、命令、路由、存储、设置与界面，再按 Hana v2 的公开能力逐项映射，搭骨架、真装进 Hana、真实调用一次。触发场景：用户说把这个 DSH 插件/功能搬到 Hana、做成 Hana App/卡片、评估移植可行性、继续维护已移植版本。不要用于从零开发 Hana App（走 wf-hana-app）或与 Hana 无关的 DSH 插件（走 wf-dsh-plugin）；也不要把 DSH 运行时藏进 Hana 里。"
license: MIT
metadata:
  version: "0.0.1"
---

# DSH 插件移植到 Hana

目标：把 DSH 插件里真正有用的能力，按 Hana v2 App 的公开入口重做一遍；不是把 DSH 运行时塞进 Hana。
> 开工先跑 `py -3 scripts/check_deps.py --bootstrap`：齐全只回一行，缺项按提示装；之后不重复全量检查，真正缺依赖时跑 `--need 名字`。

## 什么时候用

整段按这里走：

- 用户说「把这个 DSH 插件 / 功能搬到 Hana」「做成 Hana App / 卡片」「评估能不能移植」。
- 已有 DSH 插件，希望用户在 Hana 里继续用到相同能力，而不是另开 DSH。
- 已经有一版移植，需要补齐能力、修安装后不可调用、做数据迁移或重新验收。

不在这里：

- 从零开发 Hana App → `wf-hana-app`。
- 与 Hana 无关的 DSH 插件 → `wf-dsh-plugin`。
- 只查某个 SDK / 插件 API → 直接读对应 `references/`，不必走完整流程。

## 核心原则

1. **先审计，后写码。** 没有源能力清单就动手，最后只会得到一个「装上了但没用」的空壳。
2. **逐能力映射。** 能直接接的直接接；不能的就用 Hana 的等价机制替代；替代不了就明确标阻塞或降级。
3. **不静默丢功能。** 每个 DSH 能力都必须在 `port-plan.json` 留一行，写明 Hana 落点、状态和证据。
4. **安装不等于可用。** 最后必须在真实 Hana 里调用一次工具、打开一次卡片、重启后再验证一次。
5. **数据只迁不毁。** 只从 DSH 读，写进 Hana 的 `app-data`；迁移前备份，逻辑可重复执行，并保留回滚路径。

## 阶段

| 阶段 | 做什么 | 用哪个技能 | 产出 |
| --- | --- | --- | --- |
| 1 | 定位 DSH 插件，盘清包、工具、命令、路由、界面、数据与运行依赖 | `wf-dsh-plugin` + 本工作流脚本 | 源审计报告 + 初始 `port-plan.json` |
| 2 | 把每项能力分成直接、改写、替代、阻塞或降级，确认首版范围 | 本工作流 + Hana 能力表 | 用户确认过的能力对照表 |
| 3 | 定 Hana App 身份、入口、数据目录和验收口径 | `wf-hana-app` | 移植契约 |
| 4 | 搭 Hana 骨架，先证明空 App 能装、能开、重启后还在 | `wf-hana-app` | 可安装的空壳 App |
| 5 | 移植 Host 能力：工具、命令、路由、存储、网络、事件和迁移 | `wf-hana-app` + `hana-app-creator` | 模型可调用、数据可落盘的后端 |
| 6 | 移植用户界面：卡片、设置页、消息按钮、输入栏入口或浮层 | `wf-hana-app`；视觉判断走 `wf-design` | 真实 Hana 界面 |
| 7 | 三层验证：单测、真实界面、装进 Hana 并实际触发能力 | `wf-hana-app` 的打包与验证 | 验收记录 + 更新后的 `port-plan.json` |
| 8 | 打包、写迁移说明、发布或交付 | `wf-hana-app`；发 GitHub 时走 `wf-github-ops` | 可安装 App + 覆盖清单 + 回滚说明 |

停点：阶段 2、3、7 未确认不进下一阶段。

## 能力对照

先读 [porting-matrix.md](references/porting-matrix.md)。它把 DSH 的公开能力逐项对到 Hana，
并标出哪些必须实测、哪些是明确阻塞。DSH 源侧契约见 [dsh-source-notes.md](references/dsh-source-notes.md)；
Hana 目标侧契约见 [hana-target-notes.md](references/hana-target-notes.md)。目标版本升级后先复核，不靠旧记忆。

## 我的习惯与红线

见 [habits.md](references/habits.md)。最要紧的四条：

1. **不做隐藏 DSH 运行时。** 不把 DSH 塞进子进程或打包进 App；只做原生 Hana 移植。
2. **卡片不是 DSH 面板。** 不复制 DSH 的 DOM、CSS-module 和内部 slot；优先用 Hana 卡片和公开 contributes。
3. **工具必须在 Hana 模型工具列表里真的出现，并真的执行一次。** 只在 `index.js` 里注册不算。
4. **密钥不落在卡片、README、日志、port-plan 或截图里。** 只记录「需要什么、放在哪」。

## 重点强调与约束

- C1 先审计后写码：没有 `dsh-audit.json` 和填完的 `port-plan.json`，不动 Hana 代码。
- C2 不用隐藏 DSH 运行时：不打包 DSH、不起隐藏进程、不把 DSH 私有目录当数据源。
- C3 不静默丢能力或数据：每个能力有状态，每个数据迁移有备份和回滚。
- C4 真装真调用才算完：安装、重启、工具调用、卡片打开，缺一项就写「未验证」。

完整字段与执行证据见 [constraints.md](references/constraints.md)。

## 文件治理

- 工作流目录只放技能文件、脚本和测试；App 源码、导出、截图、日志不写进来。
- 移植过程放 `work/`，交付物放 `outputs/`；临时文件进 `_temp/`，不散落在技能目录或 App 根目录。
- Hana App 的运行时数据只写 `app-data/<appId>`；DSH 源目录保持只读，迁移前先备份。
- 版本变化写 `CHANGELOG.md`，关键取舍写 `docs/决策.md`，清理只动可重建文件并保留回收路径。

细则见 wf-maker 的参考页「文件治理」。

## 依赖与环境

见 [environment.md](references/environment.md)，由 wf-maker 生成。至少需要 Node 22+、可读的 DSH 插件目录
和一台已安装 Hana 的机器。具体检查命令在 [playbook.md](references/playbook.md)。

## 详细步骤

先读 [playbook.md](references/playbook.md) 的阶段索引；阶段 1–3 见
[stages/1-audit-scope.md](references/stages/1-audit-scope.md)，阶段 4–6 见
[stages/2-build.md](references/stages/2-build.md)，阶段 7–8 见
[stages/3-verify-ship.md](references/stages/3-verify-ship.md)。
