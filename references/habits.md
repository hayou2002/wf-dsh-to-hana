# 习惯与红线

这份是唯一主清单。`SKILL.md` 只做节选；改这里要顺带核对那一处。

## 一、谁是准

1. DSH 源侧以 [dsh-source-notes.md](dsh-source-notes.md) 和目标版本的真实类型为准；Hana 目标侧以
   [hana-target-notes.md](hana-target-notes.md) 和 `wf-hana-app` 的 SDK 能力表为准。
2. 目标版本升级后先复核 `package.json`、运行时类型和真实 slot/contributes；不拿旧快照当永久 API。
3. 具体写法交给 `wf-dsh-plugin`（源侧）和 `wf-hana-app`（目标侧）；本工作流只负责顺序、映射和验收。

## 二、不伪造

4. 不做隐藏 DSH 运行时：不打包 DSH、不起隐藏进程、不把 DSH profile 当后端。
5. 不伪造宿主能力：Hana 没有的顶栏按钮、原生话筒、composer API、自定义 ASR Provider，标阻塞。
6. 不伪造安装成功：沙箱只写 `app-data/<appId>`，不能静默装技能或扩展。
7. 不把「单测过」「打包过」「浏览器预览能开」说成「Hana 里能用」。

## 三、能力与数据

8. 每个 DSH 能力都要在 `port-plan.json` 留一行；`degraded` 写清少了什么，`blocked` 写清原因。
9. 数据只从 DSH 读，写进 Hana 的 `app-data/<appId>`；不写回 DSH，不读别的 App 私有目录。
10. 迁移前先备份；迁移逻辑可重复执行；失败能回滚，不覆盖源数据。
11. 工具的输入/输出形状按 Hana 改；参数 schema 可以保留，但不要沿用 DSH 的 renderer 假设。

## 四、界面

12. 卡片优先：对话内结果、图表、对比、时间线都先做卡片，不先改宿主界面。
13. 不复制 DSH 的 DOM、CSS-module 类名、内部包导入和未公开 slot；用 Hana 卡片变量和公开 contributes。
14. 宿主界面补丁只在用户明确接受升级风险时做，并写清入口、影响和回滚。
15. 窄画布放不下就减内容、拆卡片，不缩字号硬塞。

## 五、安全与清理

16. 密钥只在 Host 用；卡片、README、日志、`port-plan.json` 和截图只记「需要什么、放在哪」。
17. 卸载时断事件、定时器、路由、子进程和卡片节点；不留端口和后台任务。
18. Windows 下 App 自带 `skills/` 会锁目录；技能默认做成独立包，不塞进 App。

## 六、交付

19. 没有真实 Hana 安装、重启、工具调用和卡片打开证据，不写「移植完成」。
20. 没有跑过的检查写「未验证」，不用「应该没问题」「看起来正常」收尾。
21. 发 GitHub、Release 或上架前，必须等用户明确授权。
