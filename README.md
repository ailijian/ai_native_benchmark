# AI Native Benchmark

让 AI 编程助手画一只骑自行车的鹈鹕。你可以直接看画，再看同一个模型采用不同工作方法时，画得怎样、花了多久。

**V1.0 首轮实验 · ANB_B1_V01_PARTIAL**　59 件正式作品可看，31 件有效交付已有两份评分。第二位裁判的既有服务访问受限。

**V1.1 视觉重评**　[查看双评结果、工作流对照和分歧](results/V01/evaluation-v1.1/README.md) · [按编号看作品和新评分](results/V01/evaluation-v1.1/works.md)

**第一次来？** [先匿名看图并选出你喜欢的作品](results/V01/blind/README.md)，或直接[浏览全部正式作品](results/V01/summary.md) · [看校准作品](results/V01/calibration.md)

本轮正式计划 60 次，已完成 60 次，预算内有效交付 55 件。校准另有 22 次启动，涵盖全部 12 种组合，并保留 10 次补跑及其原记录。

| [<img src="results/V01/run-002/render.png" width="184" alt="gpt-6-astra 鹈鹕作品 run-002">](results/V01/run-002/pelican.svg) | [<img src="results/V01/run-003/render.png" width="184" alt="gpt-5.6-sol 鹈鹕作品 run-003">](results/V01/run-003/pelican.svg) | [<img src="results/V01/run-004/render.png" width="184" alt="Qwen3.8-Max 鹈鹕作品 run-004">](results/V01/run-004/pelican.svg) | [<img src="results/V01/run-001/render.png" width="184" alt="Qwen3.8-Flash 鹈鹕作品 run-001">](results/V01/run-001/pelican.svg) |
| --- | --- | --- | --- |
| Codex<br>**GPT-6 Astra**<br>原生模式（N0） | Codex<br>**GPT-5.6 Sol**<br>完整工作流（PB1） | Qoder CN<br>**Qwen3.8-Max**<br>完整工作流（PB1） | Qoder CN<br>**Qwen3.8-Flash**<br>原生模式（N0） |

缩略图取各组合在队列中首件可公开的正式作品。点击看原始 SVG。

ANB studies what coding agents deliver under different models and workflows. Browse the gallery, inspect each drawing and compare within the same model. V01 is an exploratory study with five planned repeats per condition.

[研究报告与数据](results/V01/summary.md) · [全部试验 CSV](results/V01/index.csv) · [研究原则](docs/method.md) · [自己运行这道题](benchmarks/V01-pelican/README.md) · [裁判与量表](judges/README.md)

仓库已有 [Apache-2.0 LICENSE](LICENSE)。公开的第三方题目来源单独注明，当前仓库未列出独立的数据或作品许可声明。

[六组匿名人工偏好与 AI 双评对照](results/V01/human-preferences.json)
