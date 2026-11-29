# AI Native Benchmark

AI Native Benchmark 用实际交付物比较 AI 编程助手、模型和工作流。你可以直接看作品，也可以查看它完成了哪些任务、花了多少时间。

**P05-R03 · 业务合同与客观验证 · 待研究评审**　Qwen3.8-Flash 六次复现了历史金额被改写，六次都判断交付合格。即使明确收到程序给出的“未通过”，三次仍均未修复。两个正确起点均获保留。[查看八份工程、逐项证据与成本](results/P05-R03/README.md)

**P05-R02 · 缺陷发现与自主纠偏 · 已验收 `ANW_P05_R02_ACCEPTED`**　Qwen3.8-Flash 在九次缺陷核对中均未修复历史改写。收到真实反馈的三次都复现了改写；三个正确起点均获保留。[阅读研究结论、检查十二份工程与成本](results/P05-R02/README.md)

**P05-R01 · 工作流上下文干扰 · 已验收 `ANW_P05_R01_ACCEPTED`**　同一项旧库修复，分别使用短任务、等长中性材料和实际工作流材料。两种模型共完成 18 次正式实验，其中 17 件完整交付。[历史线索、三组结果及逐件工程](results/P05-R01/README.md)

**L01 持续研发实验 · 18/18 条链三轮均完整交付 · 待研究评审**　同一套采购系统连续升级三次。两种模型都保住了已有审批和撤回记录，各工作流在耗时与用量上出现差异。[阅读结果、查看每条链的工程与实际账本](results/L01/README.md)

**D01 家庭记账本 · 60/60 次正式实验已验收 · ANB_D01_FORMAL_ACCEPTED**　48 件在 900 秒内完成生成。两屏严格全过 33 件，补充证据支持全过 38 件，其中 29 件同时满足生成预算。60 件均有两位裁判的可复算评分。[看全部账本、逐组质量与成本](results/D01/continuation/README.md) · [看六组匿名盲评](results/D01/formal/human/README.md)

**E01 采购审批升级 · 两批正式实验已验收 · `ANB_E01_FORMAL_ACCEPTED`**　第二批已获 `ANB_E01_SECOND_COHORT_ACCEPTED`。Codex / GPT-6 Astra 的 N0、L0、PB1 各完整交付 3/3 件。三组质量指标持平，生成耗时和 Token 用量有差异。[看九件工程与两批对照](results/E01/second-cohort/README.md)

**E01 采购审批升级 · 首批已验收 · `ANB_E01_FIRST_COHORT_ACCEPTED`**　九件候选都能走完浏览器双签流程，四件在预算内完整交付。真实旧库和并发操作揭示了两类网页演示看不到的问题。[浏览九件工程、缺陷和成本](results/E01/first-cohort/README.md) · [查看题面和初始工程](benchmarks/E01-procurement/README.md)

**D01 已观察的 42 件已验收 · ANB_D01_OBSERVED_COHORT_ACCEPTED**　按原判有 20 件全过、17 件有确认缺陷、5 件仅证据未决。双屏补充复核后，25 件获得全部功能支持。设计评分已从原文补齐到 42 对。[补充评审与工作流对照](results/D01/observed-cohort/README.md)

**D01 家庭记账本 · 首批 42 件历史快照**　封存时已生成 42 件。20 件在桌面和手机视口通过全部十项功能，38 件取得有效双评。该快照的历史状态为 `ANB_D01_FORMAL_PARTIAL`。[浏览作品](results/D01/formal/README.md) · [阅读研究报告](results/D01/formal/review.md) · [匿名对照](results/D01/formal/human/README.md) · [裁判新资格](results/D01/evaluation-v1.1/README.md) · [历史 0/2 资格](results/D01/v1/qualification.md)

**首轮校准获限域验收 · ANB_D01_CALIBRATION_ACCEPTED**　[看六件可操作的账本与手机截图](results/D01/README.md) · [看匿名界面](results/D01/human/README.md) · [用自己的 Agent 运行同一道题](benchmarks/D01-ledger/README.md)

**V1.0 首轮实验 · ANB_B1_V01_PARTIAL**　59 件正式作品可看，31 件有效交付已有两份评分。第二位裁判的既有服务访问受限。

**V1.1 视觉评测已验收 · `ANB_V01_EVALUATION_V1_1_ACCEPTED`**　[按编号看作品和评分](results/V01/evaluation-v1.1/works.md) · [查看工作流对照和裁判分歧](results/V01/evaluation-v1.1/README.md)

**第一次来？** [先匿名看图并选出你喜欢的作品](results/V01/blind/README.md)，或直接[浏览全部正式作品](results/V01/summary.md) · [看校准作品](results/V01/calibration.md)

ChatGPT 已完成研究评审，独立复算了 118 份正式评分回执（55 件预算内有效作品和 4 件补充作品，每件两份），接受 V1.1 作为当前阶段可复用的鹈鹕骑车图像评测基准。[获验收的研究提交 `7423161`](https://github.com/ailijian/ai_native_benchmark/commit/74231610f704781f47e37fcc1887ddfd223bd64b)

两位裁判同属 GPT 家族，对脚与踏板、翼端与车把等可见关系仍有分歧，评分对高质量作品的区分度有限。人工偏好来自一位评价者，每组只计划生成五次。这些结果仅支持本批作品的比较，样本量不足以建立普遍排名或稳定的因果结论。

本轮正式计划 60 次，已完成 60 次，预算内有效交付 55 件。校准另有 22 次启动，涵盖全部 12 种组合，并保留 10 次补跑及其原记录。

| [<img src="results/V01/run-002/render.png" width="184" alt="gpt-6-astra 鹈鹕作品 run-002">](results/V01/run-002/pelican.svg) | [<img src="results/V01/run-003/render.png" width="184" alt="gpt-5.6-sol 鹈鹕作品 run-003">](results/V01/run-003/pelican.svg) | [<img src="results/V01/run-004/render.png" width="184" alt="Qwen3.8-Max 鹈鹕作品 run-004">](results/V01/run-004/pelican.svg) | [<img src="results/V01/run-001/render.png" width="184" alt="Qwen3.8-Flash 鹈鹕作品 run-001">](results/V01/run-001/pelican.svg) |
| --- | --- | --- | --- |
| Codex<br>**GPT-6 Astra**<br>原生模式（N0） | Codex<br>**GPT-5.6 Sol**<br>完整工作流（PB1） | Qoder CN<br>**Qwen3.8-Max**<br>完整工作流（PB1） | Qoder CN<br>**Qwen3.8-Flash**<br>原生模式（N0） |

缩略图取各组合在队列中首件可公开的正式作品。点击看原始 SVG。

ANB studies what coding agents deliver under different models and workflows. Browse the gallery, inspect each drawing and compare within the same model. V01 is an exploratory study with five planned repeats per condition.

V1.1 is accepted for reuse in evaluating pelican-on-bicycle images. The review independently verified all 118 ratings. Both judges belong to the GPT family, sometimes disagree about visible contact, and have limited ability to distinguish strong drawings. One human evaluator and small groups limit conclusions about preferences, rankings and causal effects.

[研究报告与数据](results/V01/summary.md) · [全部试验 CSV](results/V01/index.csv) · [研究原则](docs/method.md) · [自己运行这道题](benchmarks/V01-pelican/README.md) · [裁判与量表](judges/README.md)

仓库已有 [Apache-2.0 LICENSE](LICENSE)。公开的第三方题目来源单独注明，当前仓库未列出独立的数据或作品许可声明。

[六组匿名人工偏好与 AI 双评对照](results/V01/human-preferences.json)
