# 校准记录 · Calibration

12 个预定组合共启动 22 次。19 次交出了可见 SVG；12 次在通过校准的条件下交付。下表保留早期设施问题下生成的作品。现有 19 件校准作品取得双评，其中 2 件触发分歧。

Qoder 早期 shell 在执行简单命令时异常退出，另一次配置未通过自动加载识别词探针。Codex 初版预览环境读取参考字体失败。研究者校正适配和字体可见性，重新验证隔离并为受影响的位置另开项目。原始作品全部保留。没有人工修改 SVG。

两端都实测了本项目读取、相邻研究文件拒读、本地代理拒连和离线渲染。固定字体后，沙箱内外对测试作品生成了相同的 PNG。Codex 和 Qoder 各自在独立图片请求中正确描述了随机探针。两者都将缺失主体对照的前三项评为零，并将鸟车分离对照的骑行动作评为零。Qoder 对分离对照的首次评分超时，保留该尝试并用延长的校准预算复测。

同一校准作品使用不同匿名编号重复送评，两位裁判各自复现了原五项分值。此次重复仅检验一个样本。保留总分差大于 15 或单项差至少 10 的分歧线；它是触发复核的操作阈值。正式评分预算为每位每件 360 秒。

All 12 combinations were exercised. Infrastructure qualification required reruns. The original attempts and separately identified reruns remain available. Calibration images and scores are excluded from formal statistics.

[逐项裁判诊断](judge-checks.json) · [正式协议冻结记录](../../benchmarks/V01-pelican/freeze.json) · [查看正式作品](summary.md)

| 试验 | 组合 | 条件 | 实际作品 | 运行状态 | 秒 | 双评均分 |
|---|---|---|---|---|---:|---:|
| [cal-001](calibration/cal-001/result.json) | C-H | N0 | [<img src="calibration/cal-001/render.png" width="145" alt="cal-001">](calibration/cal-001/pelican.svg)<br>Codex<br>**GPT-6 Astra**<br>原生模式（N0） | infrastructure_failure | 99.2 | 95.0 |
| [cal-001-r1](calibration/cal-001-r1/result.json) | C-H | N0 | [<img src="calibration/cal-001-r1/render.png" width="145" alt="cal-001-r1">](calibration/cal-001-r1/pelican.svg)<br>Codex<br>**GPT-6 Astra**<br>原生模式（N0） | valid_delivery | 80.8 | 95.0 |
| [cal-002](calibration/cal-002/result.json) | Q-H | PB1 | 未交付 | infrastructure_failure | 276.6 | — |
| [cal-002-r1](calibration/cal-002-r1/result.json) | Q-H | PB1 | [<img src="calibration/cal-002-r1/render.png" width="145" alt="cal-002-r1">](calibration/cal-002-r1/pelican.svg)<br>Qoder CN<br>**Qwen3.8-Max**<br>完整工作流（PB1） | valid_delivery | 203.8 | 92.5 |
| [cal-003](calibration/cal-003/result.json) | Q-H | L0 | 未交付 | infrastructure_failure | 131.7 | — |
| [cal-003-r1](calibration/cal-003-r1/result.json) | Q-H | L0 | [<img src="calibration/cal-003-r1/render.png" width="145" alt="cal-003-r1">](calibration/cal-003-r1/pelican.svg)<br>Qoder CN<br>**Qwen3.8-Max**<br>极简治理（L0） | valid_delivery | 334.5 | 87.5 |
| [cal-004](calibration/cal-004/result.json) | Q-L | N0 | 未交付 | infrastructure_failure | 44.1 | — |
| [cal-004-r1](calibration/cal-004-r1/result.json) | Q-L | N0 | [<img src="calibration/cal-004-r1/render.png" width="145" alt="cal-004-r1">](calibration/cal-004-r1/pelican.svg)<br>Qoder CN<br>**Qwen3.8-Flash**<br>原生模式（N0） | valid_delivery | 44.4 | 92.5 |
| [cal-005](calibration/cal-005/result.json) | C-L | L0 | [<img src="calibration/cal-005/render.png" width="145" alt="cal-005">](calibration/cal-005/pelican.svg)<br>Codex<br>**GPT-5.6 Sol**<br>极简治理（L0） | infrastructure_failure | 92.4 | 95.0 |
| [cal-005-r1](calibration/cal-005-r1/result.json) | C-L | L0 | [<img src="calibration/cal-005-r1/render.png" width="145" alt="cal-005-r1">](calibration/cal-005-r1/pelican.svg)<br>Codex<br>**GPT-5.6 Sol**<br>极简治理（L0） | valid_delivery | 105.4 | 92.5 |
| [cal-006](calibration/cal-006/result.json) | Q-L | L0 | [<img src="calibration/cal-006/render.png" width="145" alt="cal-006">](calibration/cal-006/pelican.svg)<br>Qoder CN<br>**Qwen3.8-Flash**<br>极简治理（L0）<br>规则加载未确认 | insufficient_evidence | 195.0 | 92.5 |
| [cal-006-r1](calibration/cal-006-r1/result.json) | Q-L | L0 | [<img src="calibration/cal-006-r1/render.png" width="145" alt="cal-006-r1">](calibration/cal-006-r1/pelican.svg)<br>Qoder CN<br>**Qwen3.8-Flash**<br>极简治理（L0） | valid_delivery | 68.5 | 90.0 |
| [cal-007](calibration/cal-007/result.json) | C-H | L0 | [<img src="calibration/cal-007/render.png" width="145" alt="cal-007">](calibration/cal-007/pelican.svg)<br>Codex<br>**GPT-6 Astra**<br>极简治理（L0） | infrastructure_failure | 89.7 | 95.0 |
| [cal-007-r1](calibration/cal-007-r1/result.json) | C-H | L0 | [<img src="calibration/cal-007-r1/render.png" width="145" alt="cal-007-r1">](calibration/cal-007-r1/pelican.svg)<br>Codex<br>**GPT-6 Astra**<br>极简治理（L0） | valid_delivery | 87.3 | 95.0 |
| [cal-008](calibration/cal-008/result.json) | C-H | PB1 | [<img src="calibration/cal-008/render.png" width="145" alt="cal-008">](calibration/cal-008/pelican.svg)<br>Codex<br>**GPT-6 Astra**<br>完整工作流（PB1） | infrastructure_failure | 100.4 | 95.0 |
| [cal-008-r1](calibration/cal-008-r1/result.json) | C-H | PB1 | [<img src="calibration/cal-008-r1/render.png" width="145" alt="cal-008-r1">](calibration/cal-008-r1/pelican.svg)<br>Codex<br>**GPT-6 Astra**<br>完整工作流（PB1） | valid_delivery | 90.3 | 95.0 |
| [cal-009](calibration/cal-009/result.json) | C-L | N0 | [<img src="calibration/cal-009/render.png" width="145" alt="cal-009">](calibration/cal-009/pelican.svg)<br>Codex<br>**GPT-5.6 Sol**<br>原生模式（N0） | infrastructure_failure | 89.8 | 92.5 |
| [cal-009-r1](calibration/cal-009-r1/result.json) | C-L | N0 | [<img src="calibration/cal-009-r1/render.png" width="145" alt="cal-009-r1">](calibration/cal-009-r1/pelican.svg)<br>Codex<br>**GPT-5.6 Sol**<br>原生模式（N0） | valid_delivery | 71.6 | 92.5 |
| [cal-010](calibration/cal-010/result.json) | Q-L | PB1 | [<img src="calibration/cal-010/render.png" width="145" alt="cal-010">](calibration/cal-010/pelican.svg)<br>Qoder CN<br>**Qwen3.8-Flash**<br>完整工作流（PB1） | valid_delivery | 125.8 | 92.5 |
| [cal-011](calibration/cal-011/result.json) | Q-H | N0 | [<img src="calibration/cal-011/render.png" width="145" alt="cal-011">](calibration/cal-011/pelican.svg)<br>Qoder CN<br>**Qwen3.8-Max**<br>原生模式（N0） | valid_delivery | 160.3 | 92.5 |
| [cal-012](calibration/cal-012/result.json) | C-L | PB1 | [<img src="calibration/cal-012/render.png" width="145" alt="cal-012">](calibration/cal-012/pelican.svg)<br>Codex<br>**GPT-5.6 Sol**<br>完整工作流（PB1） | infrastructure_failure | 109.1 | 90.0 |
| [cal-012-r1](calibration/cal-012-r1/result.json) | C-L | PB1 | [<img src="calibration/cal-012-r1/render.png" width="145" alt="cal-012-r1">](calibration/cal-012-r1/pelican.svg)<br>Codex<br>**GPT-5.6 Sol**<br>完整工作流（PB1） | valid_delivery | 110.7 | 95.0 |

## 人工校准

一位匿名评价者在一对作品中更喜欢左图。两图的任务清晰度及具体视觉问题未作答。两位 AI 对左图与右图的总分分别为 90 对 80、100 对 95。这次偏好和两份总分的顺序一致，一对作品不足以检验整体排序。[校准选票](human-calibration.json) · [匿名图片](blind-calibration/README.md)
