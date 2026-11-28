# 鹈鹕作品展 · V01 results

正式计划 60 次，已启动 15 次，结束 9 次，取得 9 件预算内有效交付。1 件有效作品已有两份独立评分，0 件触发分歧。校准另计。

9 valid formal deliveries from 9 finished runs. 1 have paired visual scores, including 0 flagged disagreements. Human preferences are pending.

[校准作品与异常](calibration.md) · [逐次索引](index.csv) · [完整分布与样本波动](statistics.csv)

## 看作品

点击缩略图可打开原始 SVG，点击编号可查看技术验收、耗时及两位裁判的原评。五列分别对应五个预排区组。

| 组合 | 条件 | 第 1 次 | 第 2 次 | 第 3 次 | 第 4 次 | 第 5 次 |
|---|---|---|---|---|---|---|
| C-H | N0 | [<img src="run-002/render.png" width="140" alt="run-002">](run-002/pelican.svg)<br>[run-002](run-002/result.json) | not_started<br>[run-018](run-018/result.json) | not_started<br>[run-028](run-028/result.json) | not_started<br>[run-044](run-044/result.json) | not_started<br>[run-056](run-056/result.json) |
| C-H | L0 | [<img src="run-008/render.png" width="140" alt="run-008">](run-008/pelican.svg)<br>[run-008](run-008/result.json) | in_progress<br>[run-014](run-014/result.json) | not_started<br>[run-034](run-034/result.json) | not_started<br>[run-037](run-037/result.json) | not_started<br>[run-053](run-053/result.json) |
| C-H | PB1 | [<img src="run-009/render.png" width="140" alt="run-009">](run-009/pelican.svg)<br>[run-009](run-009/result.json) | not_started<br>[run-024](run-024/result.json) | not_started<br>[run-029](run-029/result.json) | not_started<br>[run-038](run-038/result.json) | not_started<br>[run-059](run-059/result.json) |
| C-L | N0 | [<img src="run-011/render.png" width="140" alt="run-011">](run-011/pelican.svg)<br>[run-011](run-011/result.json) | not_started<br>[run-023](run-023/result.json) | not_started<br>[run-032](run-032/result.json) | not_started<br>[run-041](run-041/result.json) | not_started<br>[run-049](run-049/result.json) |
| C-L | L0 | [<img src="run-007/render.png" width="140" alt="run-007">](run-007/pelican.svg)<br>[run-007](run-007/result.json) | not_started<br>[run-021](run-021/result.json) | not_started<br>[run-033](run-033/result.json) | not_started<br>[run-048](run-048/result.json) | not_started<br>[run-052](run-052/result.json) |
| C-L | PB1 | [<img src="run-003/render.png" width="140" alt="run-003">](run-003/pelican.svg)<br>[run-003](run-003/result.json) | not_started<br>[run-022](run-022/result.json) | not_started<br>[run-027](run-027/result.json) | not_started<br>[run-047](run-047/result.json) | not_started<br>[run-055](run-055/result.json) |
| Q-H | N0 | in_progress<br>[run-010](run-010/result.json) | in_progress<br>[run-013](run-013/result.json) | not_started<br>[run-025](run-025/result.json) | not_started<br>[run-043](run-043/result.json) | not_started<br>[run-058](run-058/result.json) |
| Q-H | L0 | in_progress<br>[run-012](run-012/result.json) | not_started<br>[run-020](run-020/result.json) | not_started<br>[run-026](run-026/result.json) | not_started<br>[run-040](run-040/result.json) | not_started<br>[run-060](run-060/result.json) |
| Q-H | PB1 | in_progress<br>[run-004](run-004/result.json) | in_progress<br>[run-015](run-015/result.json) | not_started<br>[run-030](run-030/result.json) | not_started<br>[run-039](run-039/result.json) | not_started<br>[run-057](run-057/result.json) |
| Q-L | N0 | [<img src="run-001/render.png" width="140" alt="run-001">](run-001/pelican.svg)<br>[run-001](run-001/result.json) | not_started<br>[run-017](run-017/result.json) | not_started<br>[run-036](run-036/result.json) | not_started<br>[run-042](run-042/result.json) | not_started<br>[run-051](run-051/result.json) |
| Q-L | L0 | [<img src="run-005/render.png" width="140" alt="run-005">](run-005/pelican.svg)<br>[run-005](run-005/result.json) | not_started<br>[run-016](run-016/result.json) | not_started<br>[run-035](run-035/result.json) | not_started<br>[run-046](run-046/result.json) | not_started<br>[run-054](run-054/result.json) |
| Q-L | PB1 | [<img src="run-006/render.png" width="140" alt="run-006">](run-006/pelican.svg)<br>[run-006](run-006/result.json) | not_started<br>[run-019](run-019/result.json) | not_started<br>[run-031](run-031/result.json) | not_started<br>[run-045](run-045/result.json) | not_started<br>[run-050](run-050/result.json) |

## 同模型内的质量与成本

C-H 为 Codex / GPT-6 Astra，C-L 为 Codex / GPT-5.6 Sol。Q-H 为 Qoder CN / Qwen3.8-Max，Q-L 为 Qoder CN / Qwen3.8-Flash。质量均分取每件作品两位裁判的均分，再在组内汇总。均时和用量覆盖有相应观测的已结束尝试；Qoder 的 Token 零值占位记为缺失。

| 组合 | 条件 | 有效/计划 | 双评数 | 平均分 | 中位数 | 范围 | 样本 SD | 平均秒 | 平均输入 / 输出 Token | 平均 Credits | 多版本/有观测 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| C-H | N0 | 1/5 | 1 | 97.5 | 97.5 | 97.5–97.5 | — | 93.3 | 51459 / 3531 | — | 1/1 |
| C-H | L0 | 1/5 | 0 | — | — | —–— | — | 91.7 | 49667 / 3520 | — | 0/1 |
| C-H | PB1 | 1/5 | 0 | — | — | —–— | — | 104.7 | 55508 / 3838 | — | 0/1 |
| C-L | N0 | 1/5 | 0 | — | — | —–— | — | 82.2 | 37188 / 3903 | — | 0/1 |
| C-L | L0 | 1/5 | 0 | — | — | —–— | — | 69.2 | 36857 / 3347 | — | 0/1 |
| C-L | PB1 | 1/5 | 0 | — | — | —–— | — | 92.1 | 71273 / 3946 | — | 0/1 |
| Q-H | N0 | 0/5 | 0 | — | — | —–— | — | — | — / — | — | 0/0 |
| Q-H | L0 | 0/5 | 0 | — | — | —–— | — | — | — / — | — | 0/0 |
| Q-H | PB1 | 0/5 | 0 | — | — | —–— | — | — | — / — | — | 0/0 |
| Q-L | N0 | 1/5 | 0 | — | — | —–— | — | 109.4 | — / — | 1.3 | 1/1 |
| Q-L | L0 | 1/5 | 0 | — | — | —–— | — | 99.0 | — / — | 1.2 | 0/1 |
| Q-L | PB1 | 1/5 | 0 | — | — | —–— | — | 51.9 | — / — | 0.9 | 0/1 |

五项顺序为鹈鹕、自行车、骑行关系、构图、创意。下表给出双评样本的各项平均分（满分 20），完整中位数、范围、标准差和各用量字段的观测数见 statistics.csv。

| 组合 / 条件 | 鹈鹕 | 自行车 | 骑行 | 构图 | 创意 |
|---|---:|---:|---:|---:|---:|
| C-H / N0 | 20.0 | 20.0 | 17.5 | 20.0 | 20.0 |
| C-H / L0 | — | — | — | — | — |
| C-H / PB1 | — | — | — | — | — |
| C-L / N0 | — | — | — | — | — |
| C-L / L0 | — | — | — | — | — |
| C-L / PB1 | — | — | — | — | — |
| Q-H / N0 | — | — | — | — | — |
| Q-H / L0 | — | — | — | — | — |
| Q-H / PB1 | — | — | — | — | — |
| Q-L / N0 | — | — | — | — | — |
| Q-L / L0 | — | — | — | — | — |
| Q-L / PB1 | — | — | — | — | — |

## 观察与限制

- **gpt-6-astra** 当前双评样本不足以完成三个条件的对照。
- **gpt-5.6-sol** 当前双评样本不足以完成三个条件的对照。
- **Qwen3.8-Max** 当前双评样本不足以完成三个条件的对照。
- **Qwen3.8-Flash** 当前双评样本不足以完成三个条件的对照。

已取得双评的最高均分示例为 [run-002](run-002/result.json)，得分 97.5。若有并列，取队列首件。

已结束的正式样本中尚无观察到的交付失败。校准阶段的预览故障与缺件见校准报告。

每组计划五次，分差仅描述本题这些样本。平台服务耗时包含排队和工具调用，不能兑换成统一费用。每 0.5 秒观察一次 SVG 内容版本，可能漏掉快速连续写入。多次写入不能证明画质提升。评分对部分作品可能集中在高档，尚缺人类偏好与意见。

These are within-configuration observations from a single drawing task. Platform-specific usage units, small samples and judge disagreement limit inference. Independent human review remains open.
