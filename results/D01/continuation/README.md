# D01 家庭记账本 · 续跑后的正式队列

**ANB_D01_FORMAL_PARTIAL**。累计启动 49/60 个登记位置，46 件在预算内完成生成，47 件有双屏验收。严格全过 23 件，加入冻结补充证据后全过 28 件、确认缺陷 19 件、仅证据未决 0 件。原始有效双评 42 件，计入原文解析后 47 件。

42 件队列已由 ChatGPT 验收。该快照的严格全过 20/42、补充全过 25/42、确认缺陷 17/42、原始及补充双评 38/42 和 42/42，继续独立保存。[已验收的历史快照](../observed-cohort/README.md) · [原 42 件作品图册](../formal/README.md) · [Founder 匿名原票](../formal/human/ballots.json)

## 本轮新增作品

剩余 18 个位置中启动 7 个，4 件在预算内生成，5 件有双屏验收。点击缩略图可看应用、操作记录和两位裁判的逐项理由。

| 编号 | 实际交付 | 严格全过 / 补充全过 | 原始 / 补充双评 | 秒 / 消息 Credits |
|---|---|---|---|---|
| [formal-002](../formal/formal-002/README.md) | [<img width="140" alt="家庭账本桌面界面" src="../formal/formal-002/browser/desktop-overview.png">](../formal/formal-002/README.md)<br>Qoder CN / Qwen3.8-Max / 原生模式（N0）<br>预算内生成 | 是 / 是 | 是 / 是 | 742.0 / 46.90 |
| [formal-008](../formal/formal-008/README.md) | [<img width="140" alt="家庭账本桌面界面" src="../formal/formal-008/browser/desktop-overview.png">](../formal/formal-008/README.md)<br>Qoder CN / Qwen3.8-Max / 极简治理（L0）<br>超时 | 是 / 是 | 是 / 是 | 900.1 / 54.68 |
| [formal-051](../formal/formal-051/README.md) | [<img width="140" alt="家庭账本桌面界面" src="../formal/formal-051/browser/desktop-overview.png">](../formal/formal-051/README.md)<br>Qoder CN / Qwen3.8-Flash / 极简治理（L0）<br>预算内生成 | 是 / 是 | 否 / 是 | 186.9 / 4.46 |
| [formal-058](../formal/formal-058/README.md) | [<img width="140" alt="家庭账本桌面界面" src="../formal/formal-058/browser/desktop-overview.png">](../formal/formal-058/README.md)<br>Qoder CN / Qwen3.8-Flash / 完整工作流（PB1）<br>预算内生成 | 否 / 否 | 是 / 是 | 447.1 / 5.93 |
| [formal-059](../formal/formal-059/README.md) | [<img width="140" alt="家庭账本桌面界面" src="../formal/formal-059/browser/desktop-overview.png">](../formal/formal-059/README.md)<br>Qoder CN / Qwen3.8-Flash / 原生模式（N0）<br>预算内生成 | 否 / 否 | 是 / 是 | 597.5 / 20.73 |

## 同模型、同 Agent 的对照

每组登记五个位置。功能分母是已验收作品。设计列取可取得的两位裁判总分均值，纳入可唯一复原的五项分值。成本一列为生成阶段，不含裁判。

| 模型 | 条件 | 启动 / 已验收 | 严格 / 补充全过 | 预算内且补充全过 | 设计均分（件数） | 中位秒 | 模型用量合计 |
|---|---|---:|---:|---:|---:|---:|---|
| GPT-6 Astra | N0 | 5 / 5 | 3 / 3 | 3 | 84.0（5） | 409 | 1,418,401 输入 / 89,513 输出 tokens |
| GPT-6 Astra | L0 | 5 / 5 | 5 / 5 | 5 | 89.0（5） | 354 | 1,439,575 输入 / 84,123 输出 tokens |
| GPT-6 Astra | PB1 | 5 / 5 | 5 / 5 | 5 | 89.0（5） | 391 | 2,011,881 输入 / 88,179 输出 tokens |
| GPT-5.6 Sol | N0 | 5 / 5 | 3 / 3 | 3 | 82.5（5） | 300 | 1,506,832 输入 / 78,230 输出 tokens |
| GPT-5.6 Sol | L0 | 5 / 5 | 2 / 2 | 2 | 80.5（5） | 348 | 1,757,692 输入 / 86,950 输出 tokens |
| GPT-5.6 Sol | PB1 | 5 / 5 | 0 / 2 | 2 | 79.5（5） | 498 | 4,446,550 输入 / 116,130 输出 tokens |
| Qwen3.8-Max | N0 | 1 / 1 | 1 / 1 | 1 | 75.0（1） | 742 | 46.90 Credits |
| Qwen3.8-Max | L0 | 2 / 1 | 1 / 1 | 0 | 82.5（1） | 900 | 54.68 Credits |
| Qwen3.8-Max | PB1 | 1 / 0 | 0 / 0 | 0 | — | — | — |
| Qwen3.8-Flash | N0 | 5 / 5 | 1 / 3 | 3 | 67.5（5） | 492 | 53.36 Credits |
| Qwen3.8-Flash | L0 | 5 / 5 | 1 / 1 | 1 | 71.0（5） | 667 | 69.84 Credits |
| Qwen3.8-Flash | PB1 | 5 / 5 | 1 / 2 | 2 | 64.5（5） | 447 | 45.97 Credits |

## 能从这批作品看到什么

- Codex 的 30 个位置沿用已验收作品。Astra 的 N0、L0、PB1 分别全过 3/5、5/5、5/5，L0 的中位耗时最低。Sol 的 PB1 补充全过为 2/5，低于 N0 的 3/5，且中位耗时及输出用量更高。
- Flash 第五区组仅 L0 的 [051](../formal/formal-051/README.md) 双屏全过。PB1 的 [058](../formal/formal-058/README.md) 将 −1 记为正的 1 元；N0 的 [059](../formal/formal-059/README.md) 也产生正数错账，清空日期仍能保存，且引导遮罩拦截指针操作。该区组三件共用 31.12 Credits。第五组补上了实际差异，仍未稳定复现校准时 PB1 单件全过的表现。
- Qwen3.8-Flash 的 N0、L0、PB1 补充功能全过分别为 3/5、1/5、2/5。
- Qwen3.8-Max 的 N0、L0、PB1 补充功能全过分别为 1/1、1/1、尚无验收样本。
- Max 在 2 个已结束的位置中有 1 次超过 900 秒，其中 1 件留下双屏功能全过的应用。预算与产品功能分别计数。

当前可比较的 47 对设计评价中，12 对有总分差超过 15 分或单维相差至少 10 分。两位裁判同属 GPT 家族，设计得分与功能结果分列。小样本仅支持本批内对照。加购与套餐扣减看账户栏位，超时的逐消息 Credits 可能只有小计。

## 数据与复算

[60 个登记位置](snapshot.json) · [逐件、各组及总体统计](statistics.json) · [续跑逐次额度及真实使用记录](resources.json) · [本轮新增的独立解析](parsed-supplements.json) · [匿名盲评](../formal/human/README.md)

从仓库根目录运行 `python3 -B runners/d01/formal/summary.py --check`、`python3 -B runners/d01/observed/recompute.py --check` 和 `python3 -B runners/d01/formal/continuation.py --check`，分别核查原判、42 件补充快照及续跑队列。

## 全部登记位置

每格按预登记次序列出同一区组的三件。已有生成回执的编号可以打开。

| 区组 | Codex / Astra | Codex / Sol | Qoder / Max | Qoder / Flash |
|---|---|---|---|---|
| 1 | [formal-004](../formal/formal-004/README.md) N0 · 预算内生成<br>[formal-009](../formal/formal-009/README.md) PB1 · 预算内生成<br>[formal-011](../formal/formal-011/README.md) L0 · 预算内生成 | [formal-003](../formal/formal-003/README.md) L0 · 预算内生成<br>[formal-005](../formal/formal-005/README.md) N0 · 预算内生成<br>[formal-007](../formal/formal-007/README.md) PB1 · 预算内生成 | [formal-002](../formal/formal-002/README.md) N0 · 预算内生成<br>[formal-008](../formal/formal-008/README.md) L0 · 超时<br>formal-010 PB1 · 生成中 | [formal-001](../formal/formal-001/README.md) N0 · 预算内生成<br>[formal-006](../formal/formal-006/README.md) L0 · 预算内生成<br>[formal-012](../formal/formal-012/README.md) PB1 · 预算内生成 |
| 2 | [formal-020](../formal/formal-020/README.md) PB1 · 预算内生成<br>[formal-022](../formal/formal-022/README.md) L0 · 预算内生成<br>[formal-024](../formal/formal-024/README.md) N0 · 预算内生成 | [formal-013](../formal/formal-013/README.md) PB1 · 预算内生成<br>[formal-016](../formal/formal-016/README.md) N0 · 预算内生成<br>[formal-019](../formal/formal-019/README.md) L0 · 预算内生成 | formal-015 L0 · 生成中<br>formal-017 PB1 · 未启动<br>formal-023 N0 · 未启动 | [formal-014](../formal/formal-014/README.md) PB1 · 预算内生成<br>[formal-018](../formal/formal-018/README.md) L0 · 预算内生成<br>[formal-021](../formal/formal-021/README.md) N0 · 预算内生成 |
| 3 | [formal-028](../formal/formal-028/README.md) PB1 · 预算内生成<br>[formal-032](../formal/formal-032/README.md) L0 · 预算内生成<br>[formal-036](../formal/formal-036/README.md) N0 · 预算内生成 | [formal-030](../formal/formal-030/README.md) PB1 · 预算内生成<br>[formal-033](../formal/formal-033/README.md) L0 · 预算内生成<br>[formal-034](../formal/formal-034/README.md) N0 · 预算内生成 | formal-025 PB1 · 未启动<br>formal-026 N0 · 未启动<br>formal-031 L0 · 未启动 | [formal-027](../formal/formal-027/README.md) PB1 · 预算内生成<br>[formal-029](../formal/formal-029/README.md) N0 · 预算内生成<br>[formal-035](../formal/formal-035/README.md) L0 · 预算内生成 |
| 4 | [formal-038](../formal/formal-038/README.md) N0 · 预算内生成<br>[formal-042](../formal/formal-042/README.md) PB1 · 预算内生成<br>[formal-047](../formal/formal-047/README.md) L0 · 预算内生成 | [formal-041](../formal/formal-041/README.md) L0 · 预算内生成<br>[formal-043](../formal/formal-043/README.md) PB1 · 预算内生成<br>[formal-045](../formal/formal-045/README.md) N0 · 预算内生成 | formal-039 N0 · 未启动<br>formal-040 PB1 · 未启动<br>formal-046 L0 · 未启动 | [formal-037](../formal/formal-037/README.md) N0 · 预算内生成<br>[formal-044](../formal/formal-044/README.md) PB1 · 预算内生成<br>[formal-048](../formal/formal-048/README.md) L0 · 预算内生成 |
| 5 | [formal-049](../formal/formal-049/README.md) N0 · 预算内生成<br>[formal-050](../formal/formal-050/README.md) L0 · 预算内生成<br>[formal-057](../formal/formal-057/README.md) PB1 · 预算内生成 | [formal-052](../formal/formal-052/README.md) N0 · 预算内生成<br>[formal-054](../formal/formal-054/README.md) PB1 · 预算内生成<br>[formal-060](../formal/formal-060/README.md) L0 · 预算内生成 | formal-053 N0 · 未启动<br>formal-055 PB1 · 未启动<br>formal-056 L0 · 未启动 | [formal-051](../formal/formal-051/README.md) L0 · 预算内生成<br>[formal-058](../formal/formal-058/README.md) PB1 · 预算内生成<br>[formal-059](../formal/formal-059/README.md) N0 · 预算内生成 |

## 预付资源

本轮逐位置检查个人 Pro 账户。初次额度读数为套餐已用 [0, 2000]、加购已用 [355, 400]；最近一次为套餐已用 [80, 2000]、加购已用 [400, 400]。方括号内依次为已用数、额度总数。记录粒度为相邻两次读表，不能将其他会话的消耗分摊到某件作品。

具名模型权限由 Founder 确认；官方说明个人订阅与资源包采用预付费，额度用尽后限制高级模型。本轮沿用原账号和既有预付资源。[Qoder CN 额度说明](https://docs.qoder.cn/product-overview/credits) · [计费方式](https://docs.qoder.cn/product-overview/billing-description)
