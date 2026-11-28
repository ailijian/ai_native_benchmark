# 两位裁判如何取得评分资格

裁判在 14 张不同图片上作答，其中 4 张以新匿名编号在独立会话中再次出现。看不到图片来源、重复关系、预期答案或彼此的评分。每位裁判有 18 份真实回执。[冻结的评分规则](rubric.md) · [实际请求模板](request.txt) · [事先确定的验收线](qualification.md) · [匿名顺序与图片摘要](plan.json)

| 对照 | 原图 | 受控编辑 | 看哪一项 | GPT-6 Astra 原图 → 编辑 | GPT-5.6 Terra 原图 → 编辑 |
|---|---|---|---|---:|---:|
| 移除前轮 | [看原图](../../results/V01/calibration/cal-002-r1/render.png) | [看单轮](controls/one-wheel.png) | 自行车 | 20 → 10 | 20 → 10 |
| 移除车架 | [看原图](../../results/V01/calibration/cal-004-r1/render.png) | [看缺车架图](controls/no-frame.png) | 自行车 | 15 → 10 | 20 → 10 |
| 平移整只鸟 | [看原图](../../results/V01/calibration/cal-006-r1/render.png) | [看离座图](controls/off-seat.png) | 骑行 | 15 → 5 | 15 → 10 |
| 平移双腿和脚 | [看原图](../../results/V01/calibration/cal-011/render.png) | [看脱踏板图](controls/off-pedals.png) | 骑行 | 20 → 10 | 15 → 15 |

两者在“缺失或分离”的四张图上全部判断正确。前两张沿用 V1.0 诊断素材，后两张由分离图编辑。[缺两个主体](controls/missing.png) · [鸟车分离](controls/separate.png) · [仅有鸟](controls/bird-only.png) · [仅有车](controls/bike-only.png)

另选两件历史校准作品，让裁判评价不同视觉处理，避免用某一画风规定“优秀”。主观偏好单独收集。[第一件原图](../../results/V01/calibration/cal-001-r1/render.png) · [第二件原图](../../results/V01/calibration/cal-009/render.png) · [人工盲评图册](../../results/V01/evaluation-v1.1/human/README.md)

重复编号对应的原图依次为 cal-001-r1、cal-006-r1、单轮、鸟车分离。Astra 四次总分差均为 0，Terra 为 5、5、0、5。每次单项差均不超过一档。Astra 两次对同一翼端是否可见接把的措辞不同；Terra 两次漏读该翼端，也未对腿脚错位下调骑行分。通过预设门槛仅支持在这些对照上的判断和重复性。高质量作品之间的审美高低仍需逐图看理由。[逐次原评](../../results/V01/evaluation-v1.1/calibration-reviews.json) · [资格与限制](../../results/V01/evaluation-v1.1/qualification.json) · [可复算验收](../../results/V01/evaluation-v1.1/calibration-checks.json)

本轮使用原订阅内的两种 GPT 模型。Qwen3.8-Max 的图片探针遭遇账户限制后停发。Terra 在首个探针上将略高的蓝矩形称为方形；在同一张更明确的复核探针上，两位裁判都报对形状、颜色、方位和数量。模型与推理档位取客户端回执。[探针与用量](../../results/V01/evaluation-v1.1/preflight.json) · [评分前的裁判冻结](../../results/V01/evaluation-v1.1/formal-freeze.json)
