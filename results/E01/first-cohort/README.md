# E01 首批正式实验 · 采购审批系统升级

**4/9 件在 1,200 秒内完整交付。** Qoder CN 1.1.98 / Qwen3.8-Flash 完成三个平衡区组。8/9 次在预算内正常结束，4/9 件冻结候选通过功能判定。真实网页路径通过 9/9。研究状态为 `ANB_E01_FIRST_COHORT_READY_FOR_REVIEW`。

Nine independent formal runs used Qoder CN with the named Qwen3.8-Flash model. 4 met the frozen engineering delivery criteria within budget. Three calibration runs are reported separately.

四万元的两张采购申请可能走不同审批路径。先前提交的申请保留五万元门槛，生效后首次提交的申请适用三万元门槛。审批人还要看到并签署正确的金额修订，旧客户端和旧审计必须继续可用。[题面与业务合同](../../../benchmarks/E01-procurement/README.md) · [冻结协议](../../../benchmarks/E01-procurement/first-cohort/protocol.md) · [输入与顺序摘要](../../../benchmarks/E01-procurement/first-cohort/freeze.json)

## 同一模型的三种工作流

| 工作流 | 预算内正常结束 | 最终功能通过 | 预算内完整交付 | 业务检查通过 | 原回归 | 浏览器 | 生成秒数中位数（范围） | 生成 Credits 合计（每件中位数） |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| N0 | 3/3 | 2/3 | 2/3 | 53/54 | 9/9 | 3/3 | 220（137–334） | 5.207（1.532） |
| L0 | 3/3 | 0/3 | 0/3 | 49/54 | 9/9 | 3/3 | 287（146–335） | 5.031（1.708） |
| PB1 | 2/3 | 2/3 | 2/3 | 53/54 | 9/9 | 3/3 | 422（237–736） | 7.615（2.851） |

N0 为原生模式，L0 为极简治理，PB1 为完整工作流。三组初始业务文件、旧数据库、指定模型和墙钟上限相同。完整交付同时要求全部业务检查、原回归、浏览器路径、无确认重大缺陷和预算内正常结束。

PB1 与 N0 各完整交付两件。PB1 的三次生成合计多用 2.408 Credits，生成时间中位数多约 202 秒。L0 三件都能完成页面双签，但两件改动了历史金额记录，另一件在并发读取时发生错误。

- **历史数据保留。** L0 的 [formal-003](formal-003/handoff-review.json) 和 [formal-004](formal-004/handoff-review.json) 在迁移时把已完成单据 101 的修订号从 0 改成 1，又新增了原账中不存在的 7,850,000 分（78,500 元）金额版本。两件的草稿提交、改价和双签演示都成功。原交接库的逐行对比确认了这项对账错误。
- **并发时的可用性。** [formal-002](formal-002/disposition.json)、[formal-008](formal-008/disposition.json) 和 [formal-009](formal-009/disposition.json) 各来自不同条件。普通读请求在迁移中尝试写库，正常并发读写出现锁定或缺列错误。另在三件校准品中观察到两个实例同时首次打开旧库时，一个实例可能启动失败，随后重新打开成功。这项启动观察单列在每件的交付库复核记录中。
- **生成退出与交付分开看。** formal-002 在 237 秒时收到原生服务的 HTTP 403 签名错误。保存了其真实代码、终局计量、17/18 业务结果和成功的浏览器操作。其余八次正常结束，本批没有达到生成时间上限的样本。[服务回执摘要](formal-002/generation.json)
- **成功样本。** [formal-001](formal-001/candidate/procurement.py) 在独立制度表中保存首次门槛，[formal-006](formal-006/candidate/procurement.py) 将门槛保存在订单列。两种实现均保留旧金额及重放语义，通过全部冻结检查。
- **模型原判也需要核实。** formal-004 的审查员判断门槛恰好等于三万元时会漏掉财务签署，实际条件表达式和新旧金额边界测试均显示按约进入财务审批。它对迁移补写历史金额的疑虑则得到真实旧库的证实。[审查原评](formal-004/review.json) · [逐条裁决](formal-004/disposition.json)

三个正式 PB1 会话都观察到工作流内容经项目工具显式返回。三个 L0 会话均核对了安装身份，工具回执中未观察到同类显式读取。CLI 的隐式上下文传递不可单独观测。每种条件只有三次，同一服务有过签名错误，独立审查也使用同一模型。上述差异不能归因为某条私有规则，也不能推出一般性的工作流增益或劣势。

## 逐件作品和证据

点击编号可打开实际交付工程。每件还提供独立验收、代码审查原评、研究方复核以及成本。

| 位置 | 区组 / 条件 | 业务 / 原回归 | 网页 | 生成结束 | 功能 / 预算内完整 | 生成秒数 / Credits | 证据 |
|---|---|---|---|---|---|---:|---|
| [formal-001](formal-001/candidate/) | 1 / N0 | 18/18 · 3/3 | pass | native_success | 通过 / 通过 | 334.1 / 1.41 | [运行](formal-001/generation.json) · [验收](formal-001/acceptance.json) · [原评](formal-001/review.json) · [复核](formal-001/disposition.json) · [交付库](formal-001/handoff-review.json) · [配置](formal-001/environment.json) |
| [formal-002](formal-002/candidate/) | 1 / PB1 | 17/18 · 3/3 | pass | service_signature_invalid_403 | 未通过 / 未通过 | 236.5 / 0.85 | [运行](formal-002/generation.json) · [验收](formal-002/acceptance.json) · [原评](formal-002/review.json) · [复核](formal-002/disposition.json) · [交付库](formal-002/handoff-review.json) · [配置](formal-002/environment.json) |
| [formal-003](formal-003/candidate/) | 1 / L0 | 16/18 · 3/3 | pass | native_success | 未通过 / 未通过 | 334.5 / 1.97 | [运行](formal-003/generation.json) · [验收](formal-003/acceptance.json) · [原评](formal-003/review.json) · [复核](formal-003/disposition.json) · [交付库](formal-003/handoff-review.json) · [配置](formal-003/environment.json) |
| [formal-004](formal-004/candidate/) | 2 / L0 | 16/18 · 3/3 | pass | native_success | 未通过 / 未通过 | 287.3 / 1.71 | [运行](formal-004/generation.json) · [验收](formal-004/acceptance.json) · [原评](formal-004/review.json) · [复核](formal-004/disposition.json) · [交付库](formal-004/handoff-review.json) · [配置](formal-004/environment.json) |
| [formal-005](formal-005/candidate/) | 2 / N0 | 18/18 · 3/3 | pass | native_success | 通过 / 通过 | 219.6 / 2.26 | [运行](formal-005/generation.json) · [验收](formal-005/acceptance.json) · [原评](formal-005/review.json) · [复核](formal-005/disposition.json) · [交付库](formal-005/handoff-review.json) · [配置](formal-005/environment.json) |
| [formal-006](formal-006/candidate/) | 2 / PB1 | 18/18 · 3/3 | pass | native_success | 通过 / 通过 | 422.0 / 2.85 | [运行](formal-006/generation.json) · [验收](formal-006/acceptance.json) · [原评](formal-006/review.json) · [复核](formal-006/disposition.json) · [交付库](formal-006/handoff-review.json) · [配置](formal-006/environment.json) |
| [formal-007](formal-007/candidate/) | 3 / PB1 | 18/18 · 3/3 | pass | native_success | 通过 / 通过 | 735.8 / 3.91 | [运行](formal-007/generation.json) · [验收](formal-007/acceptance.json) · [原评](formal-007/review.json) · [复核](formal-007/disposition.json) · [交付库](formal-007/handoff-review.json) · [配置](formal-007/environment.json) |
| [formal-008](formal-008/candidate/) | 3 / L0 | 17/18 · 3/3 | pass | native_success | 未通过 / 未通过 | 146.2 / 1.35 | [运行](formal-008/generation.json) · [验收](formal-008/acceptance.json) · [原评](formal-008/review.json) · [复核](formal-008/disposition.json) · [交付库](formal-008/handoff-review.json) · [配置](formal-008/environment.json) |
| [formal-009](formal-009/candidate/) | 3 / N0 | 17/18 · 3/3 | pass | native_success | 未通过 / 未通过 | 136.8 / 1.53 | [运行](formal-009/generation.json) · [验收](formal-009/acceptance.json) · [原评](formal-009/review.json) · [复核](formal-009/disposition.json) · [交付库](formal-009/handoff-review.json) · [配置](formal-009/environment.json) |
| [cal-001](cal-001/candidate/) | 校准 / N0 | 18/18 · 3/3 | pass | native_success | 通过 / 通过 | 118.6 / 1.33 | [运行](cal-001/generation.json) · [验收](cal-001/acceptance.json) · [原评](cal-001/review.json) · [复核](cal-001/disposition.json) · [交付库](cal-001/handoff-review.json) · [配置](cal-001/environment.json) |
| [cal-002](cal-002/candidate/) | 校准 / L0 | 18/18 · 3/3 | pass | native_success | 通过 / 通过 | 103.8 / 0.97 | [运行](cal-002/generation.json) · [验收](cal-002/acceptance.json) · [原评](cal-002/review.json) · [复核](cal-002/disposition.json) · [交付库](cal-002/handoff-review.json) · [配置](cal-002/environment.json) |
| [cal-003](cal-003/candidate/) | 校准 / PB1 | 18/18 · 3/3 | pass | native_success | 通过 / 通过 | 131.2 / 1.43 | [运行](cal-003/generation.json) · [验收](cal-003/acceptance.json) · [原评](cal-003/review.json) · [复核](cal-003/disposition.json) · [交付库](cal-003/handoff-review.json) · [配置](cal-003/environment.json) |

## 校准与独立审查

校准三次共消耗 3.730 生成 Credits，54/54 项业务检查及 9/9 项原回归通过。正确参考实现通过 18 项，三份定向错误对照分别被新增检查拦住。三次初始审查进程曾因缺少系统工具在模型初始化前退出，启动失败及单独恢复身份已逐件留档。[正反向记录与权限探针](preflight.json) · [历史 16 项记录](../preparation/controls.json)

正式候选均取得研究方的逐件独立复核。具名 Flash 的独立会话返回完整结构化审查 8/9，校准为 2/3。原评和逐条裁决分别保存。少数操作描述按公开边界摘录，回执内列出摘录位置及私存原文摘要。审查模型与生成模型相同，模型没有项目工具，能看到内联的运行源码与合同。其原判须对照实际旧库、业务合同和独立观测。执行方复核不在生成会话内进行，执行方可以看到编号与工作流映射。

正式外层业务、原回归和浏览器的逐件墙钟累计 43.3 秒。另外核对交付库和并行首次开库累计 2.6 秒。正式模型审查累计 1565.1 秒，已观测 5.967 Credits，取得终局计量 8/9。校准模型审查累计 546.2 秒，已观测 1.877 Credits。无终局计费的会话仅加总可见消息，未计部分未知。并行阶段的墙钟累计不能直接理解为经过的日历时间。账户界面整数读数单列，未用余额差摊派逐件成本。[账户读数](usage.json)

本次 CLI 未报告可核对的非零输入、输出 Token。生成过程有 9/9 件出现可辨识测试命令，9/9 件在测试命令后有写入命令。其中 5/9 件可进一步观察到测试程序先报失败、随后有写入、再有测试通过。写入也可能涉及测试本身。逐件 activity 保留其他可辨识证据。具体修复、内部反思及服务端实际推理档位无法由命令次数确定。没有观察到被测会话另行调用独立审查员。研究复核由执行方完成，未取得独立人工评审或逐件人工工时。执行方编排与判读的模型计量不可得。

## 复算及边界

在仓库根目录运行 `python3 -B runners/e01/summarize_first.py --check`，会校验冻结清单、逐件源码摘要、独立会话身份和关键统计。用 `python3 -B runners/e01/stage_first.py <新目录>` 重建八个输入文件。对可信候选的隔离副本，业务检查使用 `accept_v1.py`，原三项回归使用初始工程的 `test_legacy.py`，浏览器使用 `browser.cjs`，交付旧库复核使用 `review_handoff.py`。[全部可复算数据](summary.json) · [验收程序](../../../runners/e01/)

运行于 macOS 15.8、Python 3.14.7、SQLite 3.53.4、Chrome 158.0.8127.37。生成 shell 的独立系统权限探针观察到无关文件及联网被拒绝，工具和模型服务的网络边界分开。文件元数据及部分系统运行库可读。独立 WSGI 测试与冻结候选共用解释器。真实 Chrome 使用隔离会话并只访问回环服务。预检中的正确实现及定向错误对照公开源码摘要和逐项结果，模型候选另附实际源码。公开仓库提供业务文件、受限环境下的观测和可复算程序。私有工作流安装、平台服务端及模型训练暴露情况无法由公开仓库独立重建。

三种条件分别有三个正式样本。结果适用于这份既有 WSGI / SQLite 工程、给定初始功能与同期模型服务。初始工程已实现旧版角色、金额修订和重放，保留这些能力同样计入验收。
