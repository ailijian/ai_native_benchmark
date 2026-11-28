# D01 家庭记账本 · 正式实验

**ANB_D01_FORMAL_PARTIAL** · 截至 2026-11-28 07:07:40 UTC。正式计划 60 次，启动 11 次，预算内生成 7 件，两屏取证 5 件。3 件在两屏通过全部十项功能，其中 3 件同时满足生成预算。可评界面 5 件，取得两份有效设计评价 4 件。

[所有位置与逐次统计](statistics.json) · [固定题面、数据及验收](../../../benchmarks/D01-ledger/formal/README.md) · [账号资源依据](resources.md) · [历史校准与资格](../v1/README.md)

## 看作品

缩略图下方标有 Agent、模型及工作流。点击作品可看大图、两屏功能判定、逐步操作和独立设计评语。下表按登记的五个区组展示，每个位置沿用原编号。

| 组合 | 区组 1 | 区组 2 | 区组 3 | 区组 4 | 区组 5 |
|---|---|---|---|---|---|
| GPT-6 Astra · N0 | [<img src="formal-004/browser/desktop-overview.png" width="180" alt="formal-004 家庭账本">](formal-004/README.md)<br>Codex / GPT-6 Astra / 原生模式（N0）<br>[formal-004](formal-004/README.md)<br>预算内生成 | formal-024<br>未启动 | formal-036<br>未启动 | formal-038<br>未启动 | formal-049<br>未启动 |
| GPT-6 Astra · L0 | formal-011<br>生成中 | formal-022<br>未启动 | formal-032<br>未启动 | formal-047<br>未启动 | formal-050<br>未启动 |
| GPT-6 Astra · PB1 | formal-009<br>生成中 | formal-020<br>未启动 | formal-028<br>未启动 | formal-042<br>未启动 | formal-057<br>未启动 |
| GPT-5.6 Sol · N0 | [<img src="formal-005/browser/desktop-overview.png" width="180" alt="formal-005 家庭账本">](formal-005/README.md)<br>Codex / GPT-5.6 Sol / 原生模式（N0）<br>[formal-005](formal-005/README.md)<br>预算内生成 | formal-016<br>未启动 | formal-034<br>未启动 | formal-045<br>未启动 | formal-052<br>未启动 |
| GPT-5.6 Sol · L0 | [<img src="formal-003/browser/desktop-overview.png" width="180" alt="formal-003 家庭账本">](formal-003/README.md)<br>Codex / GPT-5.6 Sol / 极简治理（L0）<br>[formal-003](formal-003/README.md)<br>预算内生成 | formal-019<br>未启动 | formal-033<br>未启动 | formal-041<br>未启动 | formal-060<br>未启动 |
| GPT-5.6 Sol · PB1 | [formal-007](formal-007/README.md)<br>预算内生成 | formal-013<br>未启动 | formal-030<br>未启动 | formal-043<br>未启动 | formal-054<br>未启动 |
| Qwen3.8-Max · N0 | formal-002<br>未启动 | formal-023<br>未启动 | formal-026<br>未启动 | formal-039<br>未启动 | formal-053<br>未启动 |
| Qwen3.8-Max · L0 | formal-008<br>未启动 | formal-015<br>未启动 | formal-031<br>未启动 | formal-046<br>未启动 | formal-056<br>未启动 |
| Qwen3.8-Max · PB1 | formal-010<br>未启动 | formal-017<br>未启动 | formal-025<br>未启动 | formal-040<br>未启动 | formal-055<br>未启动 |
| Qwen3.8-Flash · N0 | [<img src="formal-001/browser/desktop-overview.png" width="180" alt="formal-001 家庭账本">](formal-001/README.md)<br>Qoder CN / Qwen3.8-Flash / 原生模式（N0）<br>[formal-001](formal-001/README.md)<br>预算内生成 | formal-021<br>未启动 | formal-029<br>未启动 | formal-037<br>未启动 | formal-059<br>未启动 |
| Qwen3.8-Flash · L0 | [<img src="formal-006/browser/desktop-overview.png" width="180" alt="formal-006 家庭账本">](formal-006/README.md)<br>Qoder CN / Qwen3.8-Flash / 极简治理（L0）<br>[formal-006](formal-006/README.md)<br>预算内生成 | formal-018<br>生成中 | formal-035<br>未启动 | formal-048<br>未启动 | formal-051<br>未启动 |
| Qwen3.8-Flash · PB1 | [formal-012](formal-012/README.md)<br>预算内生成 | formal-014<br>生成中 | formal-027<br>未启动 | formal-044<br>未启动 | formal-058<br>未启动 |

## 同一模型内的功能、设计及成本

两屏完整要求每个视口的 R01–R10 均为 pass。含缺陷可完成、确定错误和证据缺失分别记录。设计均值只含双评样本。每组登记五次，实测分母列在表中。

| 模型 | 条件 | 启动 / 预算内生成 | 双屏全过 / 已验收 | 完整且预算内 | 设计均分（双评数） | 生成平均秒 | 生成用量合计 |
|---|---|---:|---:|---:|---:|---:|---|
| GPT-6 Astra | N0 | 1 / 1 | 1 / 1 | 1 | 87.5（1） | 397.4 | 输入 210226 / 输出 17202 tokens |
| GPT-6 Astra | L0 | 1 / 0 | 0 / 0 | 0 | —（0） | — | — |
| GPT-6 Astra | PB1 | 1 / 0 | 0 / 0 | 0 | —（0） | — | — |
| GPT-5.6 Sol | N0 | 1 / 1 | 1 / 1 | 1 | 82.5（1） | 289.6 | 输入 245702 / 输出 14258 tokens |
| GPT-5.6 Sol | L0 | 1 / 1 | 1 / 1 | 1 | 90.0（1） | 299.1 | 输入 224210 / 输出 15289 tokens |
| GPT-5.6 Sol | PB1 | 1 / 1 | 0 / 0 | 0 | —（0） | 488.1 | 输入 620640 / 输出 22473 tokens |
| Qwen3.8-Max | N0 | 0 / 0 | 0 / 0 | 0 | —（0） | — | — |
| Qwen3.8-Max | L0 | 0 / 0 | 0 / 0 | 0 | —（0） | — | — |
| Qwen3.8-Max | PB1 | 0 / 0 | 0 / 0 | 0 | —（0） | — | — |
| Qwen3.8-Flash | N0 | 1 / 1 | 0 / 1 | 0 | 77.5（1） | 492.2 | 消息小计 7.79 Credits |
| Qwen3.8-Flash | L0 | 2 / 1 | 0 / 1 | 0 | —（0） | 673.1 | 消息小计 10.84 Credits |
| Qwen3.8-Flash | PB1 | 2 / 1 | 0 / 0 | 0 | —（0） | 321.3 | 消息小计 9.52 Credits |

表中时间只含生成。Codex 输入量含缓存，Qoder 超时的消息小计可能遗漏在途消耗；两平台保留原单位。已知操作路径的点击次数不含普通用户选路及理解的成本。五项设计分、独立裁判分差、用量分布、业务和操作分母可从公开 JSON 独立复算。

正式预排中未启动的位置单独保留。一件已运行账本可能通过部分业务，也可能在超时后留下可浏览界面。只有预算、功能、设计三个分母各自明确时才可解释组间差异。

运行 `python3 runners/d01/formal/summary.py --check` 核对公开统计。

[正式匿名人类偏好材料](human/README.md)

[新裁判资格与独立原判](../evaluation-v1.1/README.md)
