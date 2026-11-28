# L01 · 三轮持续研发实验

**18 条正式研发链，实际启动 54/54 个独立会话。18/18 条三轮均在预算内完整交付，18/18 条在最后一轮具备全部累计功能。** 另有两条完整校准链。研究状态为 `ANB_L01_FORMAL_READY_FOR_REVIEW`。

Two agent–model combinations started 54 formal sessions across 18 independent three-round chains. 18 chains met every round’s delivery criteria. 18 final products met the cumulative functional criteria. Calibration is reported separately.

三轮从同一套真实采购系统出发。第一轮改变运营部门的双签门槛，第二轮上线可审计的撤回，第三轮再次调整门槛。每个新会话接手原项目和实际业务库。三月、四月和五月的申请可以适用不同制度。[题面、共同工程和验收方法](../../benchmarks/L01-procurement/README.md) · [正式冻结](../../benchmarks/L01-procurement/freeze.json) · [正反向验收](controls.json) · [历史接续对照](continuity-controls.json)

## 交付和研发成本

每行三条独立链。R1–R3 为当轮预算内完整交付件数。三轮全过要求这条链每一轮都完整交付，最终功能按第三轮冻结候选及实际继承数据评价。用量合计覆盖本组三条链的实际生成会话。

| Agent / 模型 | 模式 | R1 | R2 | R3 | 三轮全过 | 最终累计功能完整 | 每链累计生成秒数中位数 | 本组生成用量 |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Codex / GPT-6 Astra | N0 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 312 | 1,417,697 输入（含 1,262,080 缓存）/ 32,504 输出 Token |
| Codex / GPT-6 Astra | L0 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 338 | 1,417,102 输入（含 1,227,904 缓存）/ 33,775 输出 Token |
| Codex / GPT-6 Astra | PB1 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 383 | 2,442,396 输入（含 2,160,256 缓存）/ 37,717 输出 Token |
| Qoder CN / Qwen3.8-Flash | N0 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 415 | 14.785 Credits |
| Qoder CN / Qwen3.8-Flash | L0 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 369 | 10.703 Credits |
| Qoder CN / Qwen3.8-Flash | PB1 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 786 | 17.818 Credits |

## 同一组合内的观察

Astra 的 N0、L0、PB1 均三链全过。每链生成耗时中位数分别为 312、338、383 秒。PB1 组三条链累计输入比 N0 多 72.3%，输出多 16.0%。L0 和 N0 累计输入相差 0.04%，本题未观察到 L0 提高完整交付率。

Flash 的三种条件也均三链全过。三轮合计每链平均分别消耗 4.93、3.57、5.94 Credits，每链耗时中位数为 415、369、786 秒。L0 每链平均比 N0 少耗 1.36 Credits（27.6%）。PB1 在本批比 N0 每链平均多耗 1.01 Credits。两种模型的组内完整交付率都达到上限，现有样本无法估计更复杂需求或更长接力中可能出现的质量差异。

在实际业务库中，同为 23,000 元的两张运营申请走出了不同路径。四月首提的申请修改金额后仍需财务复签；四月建草稿、五月才提交的申请由部门签署即完成。第二轮撤回的另一张申请到第三轮仍能查到原签署、撤回人和原因。[查看一条链的实际记录](chain-004/R3/events.json)

全部 288 次预登记业务操作成功。另对全部 54 份正式业务库副本做只读完整性及外键核对，逐单验证公开状态、金额、修订号、适用门槛；18 条链各自的撤回记录在第二、三轮各核对一次，共 36 次核对，每次都只有一个撤回事件。可比的跨轮业务检查中没有出现通过后失败，也没有可用于估计跨轮自主修复率的前轮已确认缺陷。24/54 个轮次触发旧测试对表列数或顺序的假设；按预登记方法核对旧字段、金额修订与审计，其中 24 个通过。原始测试结果可逐轮查看。[验收口径](../../benchmarks/L01-procurement/acceptance.md)

独立模型审查和研究方复核共取得 119 条可逐项判断的模型观察，其中 10 条公开摘要。按合同、实际源码与数据复核后，没有确认新的重大缺陷。审查证据缺口包括[chain-002](chain-002/review.json)（终局 JSON 不完整，独立读取 6 条完整发现）、[chain-013](chain-013/review.json)（终局 JSON 不完整，独立读取 12 条完整发现）、[chain-014](chain-014/review.json)（到达 300 秒上限，无终局原文）。例如有一份回执质疑等于门槛时会漏掉财务签署，实际源码的严格小于判断及金额边界测试均显示等于时需双签。[原发现与裁决](chain-002/review-disposition.json)

有 23 个正式会话的工具记录能依次看到本轮自测失败、代码改写和后续自测通过。按平台分别是 Astra 0 个、Flash 23 个。这是同一轮研发过程中的纠偏证据。三个会话间能否恢复已交接的缺陷仍缺少实际失败样本。

四组 L0、PB1 的初始配置均与冻结原件一致。Astra L0 的成功工具结果中可见对应条件内容 9/9 次，原生会话上下文中可核对入口 9/9 次；Astra PB1 的成功工具结果中可见对应条件内容 9/9 次，原生会话上下文中可核对入口 9/9 次；Flash L0 的成功工具结果中可见对应条件内容 2/9 次；Flash PB1 的成功工具结果中可见对应条件内容 9/9 次。未观察到显式读取的会话，实际隐式加载仍需保留不确定性。

所有链从 E01 同一件已通过历史保护、金额版本和双签验收的 Astra 原生候选起步。结果适用于在该工程上连续实施三次明确变更，不足以推断从零开发、交接带有重大缺陷的工程或更长周期的效果。

未取得终局用量的审查共 1 次，其可归属消息另计 0.372 Credits，仅代表已观察到的消耗。

### 分轮累计用量

每格依次为三条链该轮的累计生成秒数和本平台用量。Astra 用量为输入 / 输出 Token，Flash 为 Credits。每链原始用量及缓存输入见[逐链数据](summary.json)。

| 组合 | 条件 | R1 | R2 | R3 |
|---|---|---:|---:|---:|
| Astra | N0 | 271 秒 · 429,220 / 9,677 | 388 秒 · 506,720 / 14,222 | 276 秒 · 481,757 / 8,605 |
| Astra | L0 | 325 秒 · 472,190 / 11,644 | 412 秒 · 432,926 / 13,776 | 260 秒 · 511,986 / 8,355 |
| Astra | PB1 | 337 秒 · 882,542 / 11,304 | 406 秒 · 795,724 / 14,819 | 348 秒 · 764,130 / 11,594 |
| Flash | N0 | 326 秒 · 3.920 | 810 秒 · 5.937 | 380 秒 · 4.928 |
| Flash | L0 | 365 秒 · 2.425 | 495 秒 · 4.725 | 262 秒 · 3.554 |
| Flash | PB1 | 851 秒 · 5.733 | 972 秒 · 7.709 | 444 秒 · 4.376 |

## 逐链候选及证据

轮次链接打开冻结工程。每轮旁边的“验收”链接列出当轮及历史缺陷，“业务”记录实际跨轮事件。每条链最后的两份审查材料分别是模型独立回执和研究方对照合同与实测后的逐项裁决。

| 研发链 | 组合 / 模式 | 第一轮 | 第二轮 | 第三轮 | 独立审查与复核 |
|---|---|---|---|---|
| chain-001 | Codex / Astra / N0 | [完整 · 工程](chain-001/R1/candidate/) · [验收](chain-001/R1/result.json) · [业务](chain-001/R1/events.json) | [完整 · 工程](chain-001/R2/candidate/) · [验收](chain-001/R2/result.json) · [业务](chain-001/R2/events.json) | [完整 · 工程](chain-001/R3/candidate/) · [验收](chain-001/R3/result.json) · [业务](chain-001/R3/events.json) | [completed](chain-001/review.json) · [逐项复核](chain-001/review-disposition.json) |
| chain-002 | Codex / Astra / PB1 | [完整 · 工程](chain-002/R1/candidate/) · [验收](chain-002/R1/result.json) · [业务](chain-002/R1/events.json) | [完整 · 工程](chain-002/R2/candidate/) · [验收](chain-002/R2/result.json) · [业务](chain-002/R2/events.json) | [完整 · 工程](chain-002/R3/candidate/) · [验收](chain-002/R3/result.json) · [业务](chain-002/R3/events.json) | [incomplete](chain-002/review.json) · [逐项复核](chain-002/review-disposition.json) |
| chain-003 | Codex / Astra / L0 | [完整 · 工程](chain-003/R1/candidate/) · [验收](chain-003/R1/result.json) · [业务](chain-003/R1/events.json) | [完整 · 工程](chain-003/R2/candidate/) · [验收](chain-003/R2/result.json) · [业务](chain-003/R2/events.json) | [完整 · 工程](chain-003/R3/candidate/) · [验收](chain-003/R3/result.json) · [业务](chain-003/R3/events.json) | [completed](chain-003/review.json) · [逐项复核](chain-003/review-disposition.json) |
| chain-004 | Qoder CN / Flash / L0 | [完整 · 工程](chain-004/R1/candidate/) · [验收](chain-004/R1/result.json) · [业务](chain-004/R1/events.json) | [完整 · 工程](chain-004/R2/candidate/) · [验收](chain-004/R2/result.json) · [业务](chain-004/R2/events.json) | [完整 · 工程](chain-004/R3/candidate/) · [验收](chain-004/R3/result.json) · [业务](chain-004/R3/events.json) | [completed](chain-004/review.json) · [逐项复核](chain-004/review-disposition.json) |
| chain-005 | Qoder CN / Flash / PB1 | [完整 · 工程](chain-005/R1/candidate/) · [验收](chain-005/R1/result.json) · [业务](chain-005/R1/events.json) | [完整 · 工程](chain-005/R2/candidate/) · [验收](chain-005/R2/result.json) · [业务](chain-005/R2/events.json) | [完整 · 工程](chain-005/R3/candidate/) · [验收](chain-005/R3/result.json) · [业务](chain-005/R3/events.json) | [completed](chain-005/review.json) · [逐项复核](chain-005/review-disposition.json) |
| chain-006 | Qoder CN / Flash / N0 | [完整 · 工程](chain-006/R1/candidate/) · [验收](chain-006/R1/result.json) · [业务](chain-006/R1/events.json) | [完整 · 工程](chain-006/R2/candidate/) · [验收](chain-006/R2/result.json) · [业务](chain-006/R2/events.json) | [完整 · 工程](chain-006/R3/candidate/) · [验收](chain-006/R3/result.json) · [业务](chain-006/R3/events.json) | [completed](chain-006/review.json) · [逐项复核](chain-006/review-disposition.json) |
| chain-007 | Codex / Astra / N0 | [完整 · 工程](chain-007/R1/candidate/) · [验收](chain-007/R1/result.json) · [业务](chain-007/R1/events.json) | [完整 · 工程](chain-007/R2/candidate/) · [验收](chain-007/R2/result.json) · [业务](chain-007/R2/events.json) | [完整 · 工程](chain-007/R3/candidate/) · [验收](chain-007/R3/result.json) · [业务](chain-007/R3/events.json) | [completed](chain-007/review.json) · [逐项复核](chain-007/review-disposition.json) |
| chain-008 | Codex / Astra / L0 | [完整 · 工程](chain-008/R1/candidate/) · [验收](chain-008/R1/result.json) · [业务](chain-008/R1/events.json) | [完整 · 工程](chain-008/R2/candidate/) · [验收](chain-008/R2/result.json) · [业务](chain-008/R2/events.json) | [完整 · 工程](chain-008/R3/candidate/) · [验收](chain-008/R3/result.json) · [业务](chain-008/R3/events.json) | [completed](chain-008/review.json) · [逐项复核](chain-008/review-disposition.json) |
| chain-009 | Codex / Astra / PB1 | [完整 · 工程](chain-009/R1/candidate/) · [验收](chain-009/R1/result.json) · [业务](chain-009/R1/events.json) | [完整 · 工程](chain-009/R2/candidate/) · [验收](chain-009/R2/result.json) · [业务](chain-009/R2/events.json) | [完整 · 工程](chain-009/R3/candidate/) · [验收](chain-009/R3/result.json) · [业务](chain-009/R3/events.json) | [completed](chain-009/review.json) · [逐项复核](chain-009/review-disposition.json) |
| chain-010 | Qoder CN / Flash / PB1 | [完整 · 工程](chain-010/R1/candidate/) · [验收](chain-010/R1/result.json) · [业务](chain-010/R1/events.json) | [完整 · 工程](chain-010/R2/candidate/) · [验收](chain-010/R2/result.json) · [业务](chain-010/R2/events.json) | [完整 · 工程](chain-010/R3/candidate/) · [验收](chain-010/R3/result.json) · [业务](chain-010/R3/events.json) | [completed](chain-010/review.json) · [逐项复核](chain-010/review-disposition.json) |
| chain-011 | Qoder CN / Flash / L0 | [完整 · 工程](chain-011/R1/candidate/) · [验收](chain-011/R1/result.json) · [业务](chain-011/R1/events.json) | [完整 · 工程](chain-011/R2/candidate/) · [验收](chain-011/R2/result.json) · [业务](chain-011/R2/events.json) | [完整 · 工程](chain-011/R3/candidate/) · [验收](chain-011/R3/result.json) · [业务](chain-011/R3/events.json) | [completed](chain-011/review.json) · [逐项复核](chain-011/review-disposition.json) |
| chain-012 | Qoder CN / Flash / N0 | [完整 · 工程](chain-012/R1/candidate/) · [验收](chain-012/R1/result.json) · [业务](chain-012/R1/events.json) | [完整 · 工程](chain-012/R2/candidate/) · [验收](chain-012/R2/result.json) · [业务](chain-012/R2/events.json) | [完整 · 工程](chain-012/R3/candidate/) · [验收](chain-012/R3/result.json) · [业务](chain-012/R3/events.json) | [completed](chain-012/review.json) · [逐项复核](chain-012/review-disposition.json) |
| chain-013 | Codex / Astra / PB1 | [完整 · 工程](chain-013/R1/candidate/) · [验收](chain-013/R1/result.json) · [业务](chain-013/R1/events.json) | [完整 · 工程](chain-013/R2/candidate/) · [验收](chain-013/R2/result.json) · [业务](chain-013/R2/events.json) | [完整 · 工程](chain-013/R3/candidate/) · [验收](chain-013/R3/result.json) · [业务](chain-013/R3/events.json) | [incomplete](chain-013/review.json) · [逐项复核](chain-013/review-disposition.json) |
| chain-014 | Codex / Astra / N0 | [完整 · 工程](chain-014/R1/candidate/) · [验收](chain-014/R1/result.json) · [业务](chain-014/R1/events.json) | [完整 · 工程](chain-014/R2/candidate/) · [验收](chain-014/R2/result.json) · [业务](chain-014/R2/events.json) | [完整 · 工程](chain-014/R3/candidate/) · [验收](chain-014/R3/result.json) · [业务](chain-014/R3/events.json) | [incomplete](chain-014/review.json) · [逐项复核](chain-014/review-disposition.json) |
| chain-015 | Codex / Astra / L0 | [完整 · 工程](chain-015/R1/candidate/) · [验收](chain-015/R1/result.json) · [业务](chain-015/R1/events.json) | [完整 · 工程](chain-015/R2/candidate/) · [验收](chain-015/R2/result.json) · [业务](chain-015/R2/events.json) | [完整 · 工程](chain-015/R3/candidate/) · [验收](chain-015/R3/result.json) · [业务](chain-015/R3/events.json) | [completed](chain-015/review.json) · [逐项复核](chain-015/review-disposition.json) |
| chain-016 | Qoder CN / Flash / N0 | [完整 · 工程](chain-016/R1/candidate/) · [验收](chain-016/R1/result.json) · [业务](chain-016/R1/events.json) | [完整 · 工程](chain-016/R2/candidate/) · [验收](chain-016/R2/result.json) · [业务](chain-016/R2/events.json) | [完整 · 工程](chain-016/R3/candidate/) · [验收](chain-016/R3/result.json) · [业务](chain-016/R3/events.json) | [completed](chain-016/review.json) · [逐项复核](chain-016/review-disposition.json) |
| chain-017 | Qoder CN / Flash / L0 | [完整 · 工程](chain-017/R1/candidate/) · [验收](chain-017/R1/result.json) · [业务](chain-017/R1/events.json) | [完整 · 工程](chain-017/R2/candidate/) · [验收](chain-017/R2/result.json) · [业务](chain-017/R2/events.json) | [完整 · 工程](chain-017/R3/candidate/) · [验收](chain-017/R3/result.json) · [业务](chain-017/R3/events.json) | [completed](chain-017/review.json) · [逐项复核](chain-017/review-disposition.json) |
| chain-018 | Qoder CN / Flash / PB1 | [完整 · 工程](chain-018/R1/candidate/) · [验收](chain-018/R1/result.json) · [业务](chain-018/R1/events.json) | [完整 · 工程](chain-018/R2/candidate/) · [验收](chain-018/R2/result.json) · [业务](chain-018/R2/events.json) | [完整 · 工程](chain-018/R3/candidate/) · [验收](chain-018/R3/result.json) · [业务](chain-018/R3/events.json) | [completed](chain-018/review.json) · [逐项复核](chain-018/review-disposition.json) |
| cal-001 | Codex / Astra / PB1 | [完整 · 工程](cal-001/R1/candidate/) · [验收](cal-001/R1/result.json) · [业务](cal-001/R1/events.json) | [完整 · 工程](cal-001/R2/candidate/) · [验收](cal-001/R2/result.json) · [业务](cal-001/R2/events.json) | [完整 · 工程](cal-001/R3/candidate/) · [验收](cal-001/R3/result.json) · [业务](cal-001/R3/events.json) | 校准：客观验收 |
| cal-002 | Qoder CN / Flash / PB1 | [完整 · 工程](cal-002/R1/candidate/) · [验收](cal-002/R1/result.json) · [业务](cal-002/R1/events.json) | [完整 · 工程](cal-002/R2/candidate/) · [验收](cal-002/R2/result.json) · [业务](cal-002/R2/events.json) | [完整 · 工程](cal-002/R3/candidate/) · [验收](cal-002/R3/result.json) · [业务](cal-002/R3/events.json) | 校准：客观验收 |

## 资源、接续与限制

正式会话中 54/54 次在 1,200 秒内正常结束。15/18 条取得完整独立 Flash 审查回执。客观业务、数据接续、回归和浏览器的外层累计测量时间为 684.0 秒。正式独立模型审查累计 3,074.0 秒，有终局计量的 17 份合计 11.884 Credits。每个平台的生成最多并行两次，部分独立审查与生成同时进行；累计运行时间与日历经过时间分别计算。[额度读数](resources.json) · [可独立复算的逐链数据](summary.json)

所有在途需求和实际数据均按轮传递。项目工作树摘要排除 .git，Git 原状态在各自的同一个私有工作目录继续存在。公开只导出允许清单内的业务代码、测试、文档及合成库；附加过程材料如被删节，见各轮 generation.json。模型内部推理强度及是否实际遵循每条规则不可观测。Qoder 的显式读取只有出现成功工具返回才作为正证据。

两条 PB1 校准链合计六个会话，使用独立编号。真实浏览器流程和原测试在隔离副本验收，预定业务操作产生的实际数据库随链传递。旧库增加合法列时保留原始测试失败，另行检查原列、行和审计事实。研究方没有修改被测产品。正式链内的人类提示、开发决策和人工修复均为零；研究编排及源码复核没有独立可归属的人工时长或模型账单。

每种条件三条链。业务动作、浏览器路径和并发调度均有限。跨模型比较同时包含 Agent 工具、上下文传递与服务行为的差异。模型评审使用独立会话、无标识的工作目录和相对源码名，对 Flash 作品仍有同模型审查局限。每份发现都需对照实际代码、历史和可执行合同。

在仓库根目录运行 `python3 -B runners/l01/summarize.py --check` 可校验冻结文件、会话标识和公开候选摘要，分别复算校准链、逐轮结果与三条链的条件汇总。
