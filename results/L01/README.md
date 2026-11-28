# L01 · 持续研发研究记录

研究使用同一个已经通过 E01 验收的采购系统。每条链经历部门门槛变化、申请撤回和再次调价三轮，新会话继承实际代码与业务数据。每种工作流有三条正式链，两个平台合计 18 条；另有两条校准链。

[全部预登记位置](../../benchmarks/L01-procurement/order.json) · [共同起点与方法](../../benchmarks/L01-procurement/README.md) · [起点实测](baseline.json) · [正反向校准](controls.json) · [真实历史接续对照](continuity-controls.json)

逐轮目录中的 candidate 是生成结束时封存的项目公开部分。events.json 保存随后业务操作的实际结果，after-events.sqlite3 是这些操作产生的下一次接续数据库。完整统计在本轮执行及独立复核结束后发布。
