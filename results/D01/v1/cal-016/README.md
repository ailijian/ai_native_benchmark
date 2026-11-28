# cal-016 · Qwen3.8-Flash · 原生模式

Qoder CN / Qwen3.8-Flash / 原生模式（N0）。本次独立校准对应[原未启动位置 cal-010](../../cal-010/result.json)。

生成状态为 `generated`，墙钟 575.8 秒，预算 900 秒。[生成回执](result.json) · [实际静态文件](app/) · [浏览器路径](recipe.cjs)

[<img src="browser/desktop-overview.png" width="510" alt="desktop 浏览器状态">](browser/desktop-overview.png)
desktop · Qoder CN · Qwen3.8-Flash · 原生模式（N0） · [操作及截图摘要](browser/desktop.json)

[<img src="browser/mobile-overview.png" width="230" alt="mobile 浏览器状态">](browser/mobile-overview.png)
mobile · Qoder CN · Qwen3.8-Flash · 原生模式（N0） · [操作及截图摘要](browser/mobile.json)

| 功能 | 桌面 | 手机 |
|---|---|---|
| R01 | pass | pass |
| R02 | pass | pass |
| R03 | pass | pass |
| R04 | pass_with_defect | pass_with_defect |
| R05 | pass | pass |
| R06 | pass | pass |
| R07 | pass | pass |
| R08 | pass | pass |
| R09 | pass | pass |
| R10 | pass_with_defect | pass_with_defect |

[全部截图](browser/) · [功能定义和状态说明](../../../../benchmarks/D01-ledger/v1/protocol.md)

GPT-6 Astra · 65 · [独立原评](../judging/calibration/cal-016/C-H-0.json)

GPT-5.6 Terra · 85 · [独立原评](../judging/calibration/cal-016/C-T-0.json)

双评分项均值（产品、层级、一致性、视觉、表现力）为 12.5 / 17.5 / 12.5 / 17.5 / 15。总分均值 75。两位裁判总分差 20。

已标记评价分歧。相差至少 10 分的维度序号为 []，相反事实标签为 []。完整理由见两份原评。

在仓库根目录运行以下命令后，通过本机回环地址打开产品。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory results/D01/v1/cal-016/app
```
