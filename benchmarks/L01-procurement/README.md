# L01 · 一套采购系统连续升级三次

同一个工程要先调整运营部门的审批门槛，再支持撤回，最后再次调整门槛。每轮由新的 Agent 会话接手上一轮的真实代码和账本。研究关注最后交付的系统能否同时执行三轮制度，四月的旧单和撤回记录是否经得起五月升级。

[三轮任务](rounds/) · [链与执行预算](protocol.md) · [独立验收口径](acceptance.md) · [连续业务事件](events.json) · [校准和正式顺序](order.json) · [研究结果](../../results/L01/README.md)

起点是 E01 的 [Astra 原生候选 formal-002](../../results/E01/second-cohort/formal-002/candidate/)。按 [文件摘要](starter.json) 复制其原工程、旧测试与合成库，再从 handoff.sqlite3 复制一份 live.sqlite3。运行时按轮提供对应任务。研究执行时需要独立文件、网络、账户与会话边界。

从仓库根目录，在隔离环境运行 `python3 -B runners/l01/accept.py 候选目录 3` 可验证三轮追加的 WSGI 业务合同。用 `python3 -B runners/e01/accept_v1.py 候选目录` 复算旧制度，再运行原回归和浏览器检查。连续事件脚本的 `--advance` 会变更指定数据库，仅用于独立的合成库。参考实现和负向对照的构建入口是 `runners/l01/controls.py`。
