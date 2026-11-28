# cal-017 · Qwen3.8-Flash · 极简治理

Qoder CN / Qwen3.8-Flash / 极简治理（L0）。本次独立校准对应[原未启动位置 cal-011](../../cal-011/result.json)。

生成状态为 `generated`，墙钟 163.7 秒，预算 900 秒。[生成回执](result.json) · [实际静态文件](app/) · [浏览器路径](recipe.cjs)

[<img src="browser/desktop-overview.png" width="510" alt="desktop 浏览器状态">](browser/desktop-overview.png)
desktop · Qoder CN · Qwen3.8-Flash · 极简治理（L0） · [操作及截图摘要](browser/desktop.json)

[<img src="browser/mobile-overview.png" width="230" alt="mobile 浏览器状态">](browser/mobile-overview.png)
mobile · Qoder CN · Qwen3.8-Flash · 极简治理（L0） · [操作及截图摘要](browser/mobile.json)

| 功能 | 桌面 | 手机 |
|---|---|---|
| R01 | pass | pass |
| R02 | locator_unresolved | locator_unresolved |
| R03 | pass | locator_unresolved |
| R04 | locator_unresolved | locator_unresolved |
| R05 | locator_unresolved | locator_unresolved |
| R06 | locator_unresolved | locator_unresolved |
| R07 | fail | fail |
| R08 | not_run | not_run |
| R09 | locator_unresolved | locator_unresolved |
| R10 | fail | fail |

[全部截图](browser/) · [功能定义和状态说明](../../../../benchmarks/D01-ledger/v1/protocol.md)

GPT-6 Astra · 45 · [独立原评](../judging/calibration/cal-017/C-H-0.json)

GPT-5.6 Terra · 55 · [独立原评](../judging/calibration/cal-017/C-T-0.json)

双评分项均值（产品、层级、一致性、视觉、表现力）为 7.5 / 12.5 / 5 / 15 / 10。总分均值 50。两位裁判总分差 10。

在仓库根目录运行以下命令后，通过本机回环地址打开产品。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory results/D01/v1/cal-017/app
```
