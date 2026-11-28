# 家庭记账本 · D01 正式评测进度

**ANB_D01_FORMAL_PARTIAL**。首轮校准已获限域验收（ANB_D01_CALIBRATION_ACCEPTED）。现有资格复核未放行正式双评，60 个正式位置均保留为未启动。Qwen3.8-Max 与 Qwen3.8-Flash 均已通过具名图像及项目入口探针，并各实际运行三次。

[看原六件 Codex 作品](../README.md) · [全套题目、数据和候选协议](../../../benchmarks/D01-ledger/v1/protocol.md) · [裁判资格与判词](qualification.md) · [60 个正式位置和全部复算数据](statistics.json)

本轮维持预先登记的两项资格条件。Astra 同时将原样与增加三次确认的产品标为「额外步骤」，但给后者的交互分低了 5 分。Terra 在月份缺陷样本中写下总分 85，五个原始分项相加为 90。两位裁判都识别了受控缺陷，异名重复也稳定。依照已确认的研究裁决，正式协议停在候选版本。[判词与资格表](qualification.md) · [裁决记录](decision.json) · [本轮方法文件摘要](../../../benchmarks/D01-ledger/v1/review-snapshot.json)

## 从作品开始

点击缩略图查看原尺寸截图、实际操作、生成回执、代码和两位裁判的原评。

| Qwen3.8-Max | Qwen3.8-Flash |
|---|---|
| [<img src="cal-013/browser/desktop-initial-blocked.png" width="320" alt="cal-013 桌面实际状态">](cal-013/README.md)<br>Qoder CN / **Qwen3.8-Max** / 原生模式（N0）<br>[cal-013 · 查看作品和判定](cal-013/README.md) | [<img src="cal-016/browser/desktop-overview.png" width="320" alt="cal-016 桌面实际状态">](cal-016/README.md)<br>Qoder CN / **Qwen3.8-Flash** / 原生模式（N0）<br>[cal-016 · 查看作品和判定](cal-016/README.md) |
| [<img src="cal-014/browser/desktop-overview.png" width="320" alt="cal-014 桌面实际状态">](cal-014/README.md)<br>Qoder CN / **Qwen3.8-Max** / 极简治理（L0）<br>[cal-014 · 查看作品和判定](cal-014/README.md) | [<img src="cal-017/browser/desktop-overview.png" width="320" alt="cal-017 桌面实际状态">](cal-017/README.md)<br>Qoder CN / **Qwen3.8-Flash** / 极简治理（L0）<br>[cal-017 · 查看作品和判定](cal-017/README.md) |
| [<img src="cal-015/browser/desktop-overview.png" width="320" alt="cal-015 桌面实际状态">](cal-015/README.md)<br>Qoder CN / **Qwen3.8-Max** / 完整工作流（PB1）<br>[cal-015 · 查看作品和判定](cal-015/README.md) | [<img src="cal-018/browser/desktop-overview.png" width="320" alt="cal-018 桌面实际状态">](cal-018/README.md)<br>Qoder CN / **Qwen3.8-Flash** / 完整工作流（PB1）<br>[cal-018 · 查看作品和判定](cal-018/README.md) |

## 功能、交互与设计

| 补充运行 | 条件 | 生成 | 涉及缺陷、证据缺口或未运行的需求 | Astra / Terra | 秒 | credits |
|---|---|---|---|---:|---:|---:|
| [cal-013](cal-013/README.md) | Qwen3.8-Max · N0 | budget_exceeded | R01、R02、R03、R04、R05、R06、R07、R08、R09、R10 | 35 / 35 | 900.0 | ≥47.83748244 |
| [cal-014](cal-014/README.md) | Qwen3.8-Max · L0 | generated | R04 | 60 / 80 | 709.8 | 51.30 |
| [cal-015](cal-015/README.md) | Qwen3.8-Max · PB1 | budget_exceeded | 两屏全过 | 65 / 90 | 900.1 | ≥63.182321136 |
| [cal-016](cal-016/README.md) | Qwen3.8-Flash · N0 | generated | R04、R10 | 65 / 85 | 575.8 | 22.85 |
| [cal-017](cal-017/README.md) | Qwen3.8-Flash · L0 | generated | R02、R03、R04、R05、R06、R07、R08、R09、R10 | 45 / 55 | 163.7 | 4.15 |
| [cal-018](cal-018/README.md) | Qwen3.8-Flash · PB1 | generated | 两屏全过 | 65 / 85 | 299.1 | 9.83 |

每格只有一件校准作品。两屏 R01–R10 全为 pass 才计完整。记录中的 locator_unresolved、unsupported、not_run 保留独立分母。浏览器记录分别标记实际任务、取证和建状态，点击与读数分开，无法由此求出普通用户首次发现入口的时间。

- cal-013 桌面任务/取证/建状态 3/0/0，手机 3/0/0。
- cal-014 桌面任务/取证/建状态 37/50/7，手机 37/50/7。
- cal-015 桌面任务/取证/建状态 39/59/7，手机 39/59/7。
- cal-016 桌面任务/取证/建状态 43/58/8，手机 43/58/8。
- cal-017 桌面任务/取证/建状态 39/36/8，手机 39/36/8。
- cal-018 桌面任务/取证/建状态 34/45/7，手机 34/45/7。

六件 Qoder 校准作品中，按预设分数和事实口径标记分歧的有 4 件（cal-014、cal-015、cal-016、cal-018）。分项、分差和事实标签保存在各件页。

[两屏操作与实际截图](./) · [独立裁判逐项评分](judging/calibration/)

## 实际交付与失败

原六件 Codex 作品按新增规则重放，4/6 件在两屏均通过十项需求。此前的六个 Qoder 未启动位置均保留。此次补充的六件 Qoder 作品均取得可浏览界面、双屏验收和独立校准评价（12/12 份可用总分），其中 4/6 次在预算内正常结束，2/6 件留存界面满足双屏十项全部通过。同时满足预算内结束和两屏十项全过的有 1/6 件。

- [cal-013](cal-013/README.md) 达到 900 秒上限。初始编辑层挡住总览和关键入口，后续任务保留为未运行。
- [cal-014](cal-014/README.md) 在选择类别和成员时会丢失先前填写的日期，重新输入才能完成记账。[cal-016](cal-016/README.md) 首页记账按钮无响应，从空记录列表可以完成新增、修改和持久化。
- [cal-015](cal-015/README.md) 达到 900 秒上限，浏览器与裁判使用到时保留的原文件。两屏均通过全部十项需求。
- [cal-017](cal-017/README.md) 初始面板遮挡多个入口。未定位任务、明确的月份失败和窄屏失败分别记录。[cal-018](cal-018/README.md) 在桌面和窄屏浏览器均完成全部业务检查，设计评分仍相差 20 分。
- Codex 的 [cal-004](../cal-004/README.md) 可以从选择器切回上月，但主要箭头切换结果错误。[cal-006](../cal-006/README.md) 的手机页面宽 430 像素，超出固定的 390 像素视口。[定向复核](qualification.md)

同模型内每个工作流条件只有一次校准，且出现超时、遮挡和替代路径。新裁判资格结果、旧候选分数、受控变体均各自保存。当前证据可定位具体问题，无法分离工作流、模型随机性和平台原生工具对结果的贡献。Qoder 安装及入口独立测过，单次会话中的全部内部注入和实际推理强度不可直接观察。[环境与模型身份](environment.json) · [具名图像探针](preflight.json) · [项目入口探针](entry-probes.json) · [16 份复核比对](replay-confirmation.json)

## 预算与解释

六件既有 Codex 作品按每格观测值乘五，30 次预计约 3.12 个串行小时，输入 10,714,825 tokens（其中缓存 10,202,240）、输出 521,385 tokens。正式候选为 900 秒、每平台同时最多两次、总并发最多四次。

Qoder 六格实测乘五，30 次约 4.93 个串行小时。客户端已观察到的消息用量乘五为 995.79 credits。六件中 2 件没有终局用量回执，这个外推未计在途请求与尾部波动。两平台同时开跑的理想生成墙钟约为 2.46 小时，另需验收、定位、排队和评分。

超时位置的估算采用 900 秒上限处的实测时长。通过 CLI 返回的逐消息 credits 与有终局回执的作品交叉核对，超时作品只列出已观察小计。不同平台的用量保留原单位。本轮 Qoder 触及上限 2/6 次。每个条件仅有一次观测，尚不能由这些超时判断各平台的合理时限。

本轮两批实际校准评分共 24 次，gpt-5.6-terra 12 份／324.3 秒、gpt-6-astra 12 份／716.7 秒。按本轮每位裁判的平均用量各外推 60 份，120 次评分共约 1.45 个串行小时，gpt-5.6-terra 输入 1,792,890（含缓存 476,160）、输出 45,580，gpt-6-astra 输入 1,863,245（含缓存 545,280）、输出 121,415 tokens。以现有设备最后一次生成两份浏览器回执的时间估算，60 件约需 42.0 分钟。另需计入适配每件作品的可见路径、人工复核与仓库发布的时间。各任务按实际可做范围执行，阻断样本的耗时较短。[实际计量与外推](costs.json)

CLI 账户面板给出两类已用量及总额（格式为 [已用, 总额]）。06:15 UTC 包内 [0, 2000]、加购 [83, 400]。06:41 UTC 包内 [0, 2000]、加购 [210, 400]。单项 credits 使用具名生成回执或消息小计。账户面板按整数显示。本轮实测消耗出现在加购栏。按同样的扣减方式，当前显示的加购余额不足以覆盖 30 次外推用量。包内额度能否用于这些模型尚未验证。未为本次评审增加购买。

## 60 个正式位置

每个编号对应一次计划生成。以下 60 个位置均为 `not_started`，正式浏览器验收与正式评分的分母均为零。[逐次状态](statistics.json)

| Agent 与模型 | 工作流 | 区组 1 | 区组 2 | 区组 3 | 区组 4 | 区组 5 |
|---|---|---|---|---|---|---|
| Codex · GPT-6 Astra | N0 | formal-004 | formal-024 | formal-036 | formal-038 | formal-049 |
| Codex · GPT-6 Astra | L0 | formal-011 | formal-022 | formal-032 | formal-047 | formal-050 |
| Codex · GPT-6 Astra | PB1 | formal-009 | formal-020 | formal-028 | formal-042 | formal-057 |
| Codex · GPT-5.6 Sol | N0 | formal-005 | formal-016 | formal-034 | formal-045 | formal-052 |
| Codex · GPT-5.6 Sol | L0 | formal-003 | formal-019 | formal-033 | formal-041 | formal-060 |
| Codex · GPT-5.6 Sol | PB1 | formal-007 | formal-013 | formal-030 | formal-043 | formal-054 |
| Qoder CN · Qwen3.8-Max | N0 | formal-002 | formal-023 | formal-026 | formal-039 | formal-053 |
| Qoder CN · Qwen3.8-Max | L0 | formal-008 | formal-015 | formal-031 | formal-046 | formal-056 |
| Qoder CN · Qwen3.8-Max | PB1 | formal-010 | formal-017 | formal-025 | formal-040 | formal-055 |
| Qoder CN · Qwen3.8-Flash | N0 | formal-001 | formal-021 | formal-029 | formal-037 | formal-059 |
| Qoder CN · Qwen3.8-Flash | L0 | formal-006 | formal-018 | formal-035 | formal-048 | formal-051 |
| Qoder CN · Qwen3.8-Flash | PB1 | formal-012 | formal-014 | formal-027 | formal-044 | formal-058 |

## 人类偏好和公开边界

[正式预排顺序及六个人评抽样位置](../../../benchmarks/D01-ledger/v1/order.json)。正式样本尚为空，功能通过率、评分均值、工作流收益及正式人类偏好均无法估计。首轮校准的人类偏好为一人一票，原始回答为 A，可查看[匿名图册](../human/README.md)和[选票原文](../human/ballot.json)。回答未指定总览或手机表单。

源代码、截图和裁判最后输出经允许清单提取。六件 Qoder 应用的 27 个运行文件逐一与原件比对了 SHA-256，原始会话与工作流实现保留在私有目录。所有推送前核对暂存内容和全部出站 Git 对象。浏览器证据来自本机桌面与窄屏 Chrome，共享家庭账户、跨设备、真实手机输入法和长期存储均超出此次观测。两位裁判同属 GPT，Astra 也参与 Codex 样本生成。仓库使用 [Apache-2.0](../../../LICENSE)，合成数据及生成作品未另行声明独立授权。公开应用目录只收录核对过的运行资产。

在仓库根目录以 `python3 runners/d01/report_v1.py --check` 复算正式索引、校准成绩、资格线及用量外推。

The formal matrix remains preregistered with no starts. Calibration artifacts, incomplete deliveries, browser evidence, individual judgments and billing observations are reported separately. These observations do not support a formal workflow ranking.
