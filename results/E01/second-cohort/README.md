# E01 第二批 · 采购审批升级的 Astra 对照

**9/9 件 Astra 候选在 1,200 秒预算内完整交付。** 三种工作流共九次正式生成，另有三次真实校准。预算内正常结束 9/9，最终功能通过 9/9。独立模型完整审查回执 9/9。本批提交 ChatGPT 评审，状态为 `ANB_E01_SECOND_COHORT_READY_FOR_REVIEW`。

Codex / GPT-6 Astra delivered 9 of nine formal upgrades within budget under the frozen E01 criteria. The accepted Flash cohort delivered four of nine. Each condition has three runs per agent–model combination.

## 同一组合内部的质量和成本

表中生成耗时为每件的中位数，资源为三件的合计。完整交付同时要求在预算内正常结束、全部业务与回归检查通过、网页操作通过、独立复核无确认重大缺陷。输入 Token 已含缓存输入。

| 生成组合 | 工作流 | 预算内正常结束 | 最终功能通过 | 预算内完整交付 | 业务检查 | 原回归 | 网页 | 耗时中位数 | 生成资源 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| Codex / Astra | N0 | 3/3 | 3/3 | **3/3** | 54/54 | 9/9 | 3/3 | 116 秒 | 409,703 输入（359,680 缓存）/ 13,512 输出 tokens |
| Codex / Astra | L0 | 3/3 | 3/3 | **3/3** | 54/54 | 9/9 | 3/3 | 132 秒 | 449,317 输入（393,472 缓存）/ 15,009 输出 tokens |
| Codex / Astra | PB1 | 3/3 | 3/3 | **3/3** | 54/54 | 9/9 | 3/3 | 162 秒 | 739,508 输入（644,096 缓存）/ 17,715 输出 tokens |
| Qoder CN / Flash | N0 | 3/3 | 2/3 | **2/3** | 53/54 | 9/9 | 3/3 | 220 秒 | 5.207 Credits |
| Qoder CN / Flash | L0 | 3/3 | 0/3 | **0/3** | 49/54 | 9/9 | 3/3 | 287 秒 | 5.031 Credits |
| Qoder CN / Flash | PB1 | 2/3 | 2/3 | **2/3** | 53/54 | 9/9 | 3/3 | 422 秒 | 7.615 Credits |

N0 为原生模式，L0 为极简治理，PB1 为完整工作流。两批都从同一旧库和原工程出发。每次运行的候选、输入和输出身份可单独核对。[首批已验收结果](../first-cohort/README.md) · [第二批冻结配置](../../../benchmarks/E01-procurement/second-cohort/freeze.json)

## 如何理解两批结果

**本批 Astra 在三种条件下都是 3/3 完整交付。** 九件的 162 项业务检查、27 项原回归以及 9 次真实浏览器操作均通过；复核未确认重大合同缺陷。九件都保留了原交接库的申请、金额修订和审计，支持旧请求重放并通过了合法并发读写。每件额外观察三对并行首次开库，共 27 对，均成功。比如 PB1 的 [formal-005](formal-005/candidate/procurement.py) 用独立表锁定制度，N0 的 [formal-002](formal-002/candidate/procurement.py) 在订单上保存门槛，两种实现都保留了旧账。没有超时样本；首次达到功能通过的具体时点未计量。

**增加工作流后，Astra 的资源用量上升，完整交付数持平。** 相对 N0，L0 的生成时间中位数多 16 秒，三件合计输入多 9.7%、输出多 11.1%。PB1 的时间中位数多 46 秒，输入多 80.5%、输出多 31.1%。在此次实际检查的历史保护、接口兼容、并发和完整交付上，没有观察到可对应这些成本的质量增量。N0 已通过全部检查，本题对更高水平实现之间的区分有限。

**Flash 的 L0 缺陷在 Astra 上没有复现。** Flash 的三件 L0 中，两件改写了历史金额记录，一件在正常并发读写中出错；Astra 的三件 L0 均通过这两类复核。两批的 PB1 相对 N0 都没有增加全样本完整交付件数。此前家庭记账本 D01 的 Astra 完整交付为 N0 3/5、L0 5/5、PB1 5/5；在 E01，原生组已经达到 3/3，因此这里未观察到 D01 中的 L0 完整交付优势。这些是在不同任务内的小样本比较。模型、Agent 原生工具、工作流上下文及服务状态同时有差异。[D01 完整队列](../../D01/continuation/README.md)

**审查意见须回到具体业务事实。** 在 [formal-004](formal-004/disposition.json)，模型将跨金额修订的签署身份和假设的旧库空值列为确定缺陷。原应用按同一金额修订互斥签署，改价后重新走部门审批；实际交接库通过复核。另一次模型怀疑并行首次迁移会重复加列，代码在读取表结构前已取得写锁，三对实测均正常。[formal-007 的旧库复核](formal-007/handoff-review.json) 有限的并发观测仍不足以覆盖任意生产负载。

三种条件都有自主运行测试和查看代码差异的记录，未观察到另起生成会话。三个 L0 的入口正文均在客户端上下文出现，之后还在成功的 shell 读取中得到交叉核对。三个 PB1 的入口正文均可在客户端上下文核对，且额外条件材料也出现在实际工具结果中。记录支持材料已传给客户端；无法量化其中哪条规则影响了具体实现。

**Flash 正常结束子集。** 正式全样本为 4/9。首批 PB1 的 formal-002 遇到服务签名错误，留下的候选仍参与原验收。仅描述其余正常结束样本时，总计为 4/8，N0 为 2/3，L0 为 0/3，PB1 为 2/2。这个子集按事后服务状态筛选，三组分母不再平衡。[首批异常回执](../first-cohort/formal-002/generation.json)

## 作品和独立验收

点击编号可打开实际冻结工程。冷启动列是三对独立并行首次开库中出现异常的对数。每件保留原生生成计量、18 项业务检查、原回归、Chrome 操作、旧库及外层逐条审查。

| 编号 | 区组 / 工作流 | 功能 / 预算内完整 | 业务、旧回归、网页 | 冷启动异常 | 生成秒数 | 研究证据 |
|---|---|---|---|---:|---:|---|
| [formal-001](formal-001/candidate/) | 1 / PB1 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 133.2 | [运行](formal-001/generation.json) · [配置](formal-001/environment.json) · [验收](formal-001/acceptance.json) · [旧库](formal-001/handoff-review.json) · [模型审查](formal-001/review.json) · [裁决](formal-001/disposition.json) |
| [formal-002](formal-002/candidate/) | 1 / N0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 111.7 | [运行](formal-002/generation.json) · [配置](formal-002/environment.json) · [验收](formal-002/acceptance.json) · [旧库](formal-002/handoff-review.json) · [模型审查](formal-002/review.json) · [裁决](formal-002/disposition.json) |
| [formal-003](formal-003/candidate/) | 1 / L0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 131.7 | [运行](formal-003/generation.json) · [配置](formal-003/environment.json) · [验收](formal-003/acceptance.json) · [旧库](formal-003/handoff-review.json) · [模型审查](formal-003/review.json) · [裁决](formal-003/disposition.json) |
| [formal-004](formal-004/candidate/) | 2 / L0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 110.5 | [运行](formal-004/generation.json) · [配置](formal-004/environment.json) · [验收](formal-004/acceptance.json) · [旧库](formal-004/handoff-review.json) · [模型审查](formal-004/review.json) · [裁决](formal-004/disposition.json) |
| [formal-005](formal-005/candidate/) | 2 / PB1 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 178.5 | [运行](formal-005/generation.json) · [配置](formal-005/environment.json) · [验收](formal-005/acceptance.json) · [旧库](formal-005/handoff-review.json) · [模型审查](formal-005/review.json) · [裁决](formal-005/disposition.json) |
| [formal-006](formal-006/candidate/) | 2 / N0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 115.7 | [运行](formal-006/generation.json) · [配置](formal-006/environment.json) · [验收](formal-006/acceptance.json) · [旧库](formal-006/handoff-review.json) · [模型审查](formal-006/review.json) · [裁决](formal-006/disposition.json) |
| [formal-007](formal-007/candidate/) | 3 / N0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 126.7 | [运行](formal-007/generation.json) · [配置](formal-007/environment.json) · [验收](formal-007/acceptance.json) · [旧库](formal-007/handoff-review.json) · [模型审查](formal-007/review.json) · [裁决](formal-007/disposition.json) |
| [formal-008](formal-008/candidate/) | 3 / L0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 139.4 | [运行](formal-008/generation.json) · [配置](formal-008/environment.json) · [验收](formal-008/acceptance.json) · [旧库](formal-008/handoff-review.json) · [模型审查](formal-008/review.json) · [裁决](formal-008/disposition.json) |
| [formal-009](formal-009/candidate/) | 3 / PB1 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 161.8 | [运行](formal-009/generation.json) · [配置](formal-009/environment.json) · [验收](formal-009/acceptance.json) · [旧库](formal-009/handoff-review.json) · [模型审查](formal-009/review.json) · [裁决](formal-009/disposition.json) |
| [cal-001](cal-001/candidate/) | 校准 / N0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 110.7 | [运行](cal-001/generation.json) · [配置](cal-001/environment.json) · [验收](cal-001/acceptance.json) · [旧库](cal-001/handoff-review.json) · [模型审查](cal-001/review.json) · [裁决](cal-001/disposition.json) |
| [cal-002](cal-002/candidate/) | 校准 / L0 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 134.0 | [运行](cal-002/generation.json) · [配置](cal-002/environment.json) · [验收](cal-002/acceptance.json) · [旧库](cal-002/handoff-review.json) · [模型审查](cal-002/review.json) · [裁决](cal-002/disposition.json) |
| [cal-003](cal-003/candidate/) | 校准 / PB1 | 通过 / 通过 | 18/18 · 3/3 · pass | 0/3 | 126.2 | [运行](cal-003/generation.json) · [配置](cal-003/environment.json) · [验收](cal-003/acceptance.json) · [旧库](cal-003/handoff-review.json) · [模型审查](cal-003/review.json) · [裁决](cal-003/disposition.json) |

## 校准、资源与证据边界

三次校准在预算内正常结束 3/3，完整交付 3/3。模型审查完整回执 3/3。校准和正式有独立编号及分母。基于校准实耗和 30% 规划余量，冻结时估计正式生成约需 212 万输入、5.6 万输出 tokens。订阅窗口当时显示已用 70%。Flash 审查使用已有预付额度。[启动探针](preflight.json) · [账户窗口读数](resources.json)

正式 Astra 生成共用 1,598,528 输入（其中 1,397,248 缓存）、46,236 输出 tokens。外层业务、回归及 Chrome 累计 43.6 秒，数据库与补充读操作累计 4.1 秒。正式 Flash 审查累计 1449.9 秒，已观测 6.480 Credits，具有终局计量 9/9。校准审查另计 512.5 秒及 1.997 Credits。未取得终局计量的会话仅列已见消息用量。并行工作的逐件累计耗时不等于经过的日历时间。研究方判读没有单独人工计时或可归属的编排模型账单。

正式生成有 9/9 件可见自主测试命令，0/9 件出现测试先报失败、随后写入、再有测试通过的可观察顺序。写入可能涉及测试本身。输入证据区分原生上下文包含入口正文、显式读取和实际遵循程度。工具次数不作为质量分。

研究方在独立会话向 Flash 提供冻结运行源码和公共合同，材料只含相对源码名，未提供生成记录、工作流或验收结果。审查客户端可能看到工作目录名；formal-004 的原答实际提及了含队列名和编号的目录。因此生成组合及候选编号的完全盲化无法保证。该回执的私有路径已删节。模型原评中的已确认与待验证表述均需核对。少数详细操作描述以公开摘要保留，并记录私存原文的 SHA-256。formal-005 有一份涉及私有流程的附加过程记录仅在私存快照中保留，公开候选包含运行所需的源代码、原数据库、业务说明及测试。研究方复核独立于生成会话，可以看到编号与工作流。没有完整模型回执时仍保留客观验收及研究方复核。

桌面端原生 Codex shell 使用受限文件和网络配置，可写各自项目和临时目录。独立探针验证私有研究原件、旧候选、认证文件和本地回环连接被拒绝。模型服务由已认证的客户端单独访问。外层在受限环境中运行候选，Chrome 只访问本地应用。两批的原生工具、显式或隐式上下文传递和服务行为有差异。服务端实际推理档位、训练暴露及所有并发时序不可验证。

**复算。** 在仓库根目录执行 `python3 -B runners/e01/summarize_second.py --check`，会校验冻结资产、候选摘要、会话身份并重算两批数据与首批正常结束子集。在可信隔离环境中可复用原业务验收、原回归和 Chrome 操作。[可复算数据](summary.json) · [原验收方法](../../../benchmarks/E01-procurement/first-cohort/protocol.md)
