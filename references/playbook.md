# DSH 插件移植到 Hana · 阶段索引

本文件只放索引、名词和共用规则；每个阶段的接手、步骤、交出、判据、停点和失败处理在 `stages/` 下。

## 阶段索引

| 阶段 | 做什么 | 详细步骤 |
| --- | --- | --- |
| 1–3 审计与范围 | 盘清 DSH 插件、能力分档、定 Hana 契约 | [stages/1-audit-scope.md](stages/1-audit-scope.md) |
| 4–6 实现 | 搭 Hana 骨架、移植 Host、移植界面 | [stages/2-build.md](stages/2-build.md) |
| 7–8 验证与交付 | 三层验证、打包、迁移说明、回滚 | [stages/3-verify-ship.md](stages/3-verify-ship.md) |

DSH 源侧契约见 [dsh-source-notes.md](dsh-source-notes.md)；Hana 目标侧契约见
[hana-target-notes.md](hana-target-notes.md)；能力对照见 [porting-matrix.md](porting-matrix.md)。
目标版本升级后先复核，不靠旧记忆。

## 四条共用规则

1. **先审计后写码。** 没有 `dsh-audit.json` 和填完的 `port-plan.json`，不碰 Hana 代码。
2. **逐能力映射。** 能接的接，能替代的替代，接不了标阻塞；每个能力都要有 Hana 落点。
3. **不静默丢能力或数据。** 缺口写进计划，迁移先备份、可重复、可回滚。
4. **真装真调用才算完。** 安装、重启、工具调用、卡片打开，缺一项就写「未验证」。

## 名词速查

| 词 | 一句话解释 |
| --- | --- |
| DSH 插件 | 装进 DeepSeek Harness 的包，通常分 Host 半边和 Client 半边。 |
| Hana App | 装进 Hana 的 v2 扩展，使用 `manifest.json`、`defineApp` 和卡片界面。 |
| Host 半边 | 跑在 Node 里，负责工具、命令、路由、存储、网络和生命周期。 |
| Client 半边 | 跑在界面里，负责设置页、面板、对话内渲染和按钮。 |
| 能力合同 | 用户触发什么、模型看到什么、返回什么、数据存到哪里；不是界面的像素形状。 |
| 移植计划 | `port-plan.json`，一项 DSH 能力一行，记录 Hana 落点、状态、说明和验收证据。 |
| 直接 | 两边有同类公开入口，改形状即可。 |
| 改写 | 入口存在，但对象形状、生命周期或返回格式要适配。 |
| 替代 | 目标入口不同，但用 Hana 的等价机制实现同一用户结果。 |
| 降级 | 只能实现一部分，必须让用户看见少了什么。 |
| 阻塞 | 当前 Hana 没有可靠入口，不能假装已经移植。 |

## 失败时先分类

- **源插件读不懂**：先确认是不是仓库根目录、是否有源码、`package.json` 是否完整；不要凭目录名猜能力。
- **目标 Hana 没有入口**：回到 [porting-matrix.md](porting-matrix.md) 找替代，替代不了就标 `blocked`，不要起隐藏 DSH。
- **装上了但用不了**：先查安装路径、入口声明、Host 是否加载、工具是否注册；不要先改业务逻辑。
- **数据写不进去**：先确认沙箱只放行 `app-data/<appId>`；不要往 Hana 技能目录或 DSH 目录写。
- **验收证据不齐**：把缺口列给用户，不自己降低验收标准。
