# wf-dsh-to-hana 环境清单

> 由 wf-maker 生成，请勿手改；要改就改 `sources.json` 后重跑 `wf.py env`。

更新时间：2026-12-06

## 开工前自检

第一次用，先跑一次全量探测；以后不用每次扫，真正用到时再按需补：

- 首次使用：`py -3 scripts/check_deps.py --bootstrap`；缺的会提醒，确认后安装（要直接自动装加 `--yes`）。
- 后续使用：不主动全量检查；某个步骤真正用到某依赖却发现没有时，跑 `py -3 scripts/check_deps.py --need 依赖名`。
- 只有 wf-maker 时，把上面的 `check_deps.py` 换成 `wf.py deps <工作流>`。
- 分享给其他人前跑一次 `deps --portable`，确保没有「来源缺失」。

## 技能依赖

| 技能 | 版本 | 关系 | 来源 | 安装方式 | 用途 |
| --- | --- | --- | --- | --- | --- |
| wf-dsh-plugin | 0.0.1 | 引用 | GitHub hayou2002/wf-dsh-plugin | npx --yes skills add hayou2002/wf-dsh-plugin | 阶段 1、5：DSH 源插件契约、源审计、Host/Client 能力边界 |
| wf-hana-app | 0.0.14 | 引用 | GitHub hayou2002/wf-hana-app | npx --yes skills add hayou2002/wf-hana-app | 阶段 3-8：Hana App 骨架、卡片、打包、验证与发布 |

## 系统依赖

| 依赖 | 版本 | 用途 | 来源 | 安装 / 检查 |
| --- | --- | --- | --- | --- |
| Hana 桌面版 | — | 安装目标 App、打开卡片、验证工具调用与数据落盘 | ⚠ 未登记来源 | 安装：从官方渠道安装 Hana 1.6.7+；检查：确认 <HANA_HOME>/apps 可读且能打开卡片 |
| DeepSeek Harness（源插件目录） | — | 读取源插件源码或已安装目录，记录移植前的基线行为 | ⚠ 未登记来源 | 安装：随 DSH 桌面版安装；源码目录或 <DSH_HOME>/profiles/<profile>/node_modules 可读；检查：确认源插件 package.json 与入口可读 |

## 自定义配置

第一次用到下面这些技能或工作流时,先问用户一次,再把结果记到对应位置;不改技能文件,不记密钥值。

- 暂无登记。需要用户本人配置时,用 `wf.py config <工作流> --needs "要定什么" --where "记在哪"`(工作流级)或 `wf.py link ... --config ...`(技能级)登记。

## 凭据与配置

本清单不记录任何密钥值。需要你自行准备的项目：

- 暂无登记；如果用到了需要密钥的步骤，用 `wf.py link <工作流> <技能> --credentials "需要什么、放在哪"` 补上。

## 恢复步骤

1. 先跑自检：`py -3 scripts/check_deps.py`（若存在）或 `wf.py deps <工作流>`。
2. 缺的按上表安装；可自动补装的用 `wf.py deps <工作流> --fix`，逐项确认后执行。
3. 用 `wf.py check <工作流>` 核对每个技能的版本是否和登记时一致。
4. 按「自定义配置」逐项确认；待配置的先问用户，不要替用户选。
5. 凭据按「凭据与配置」一节自行准备，不要写进本目录。
