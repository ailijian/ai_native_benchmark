# cal-013 · Qwen3.8-Max · 原生模式

Qoder CN / Qwen3.8-Max / 原生模式（N0）。本次独立校准对应[原未启动位置 cal-007](../../cal-007/result.json)。

生成状态为 `budget_exceeded`，墙钟 900.0 秒，预算 900 秒。[生成回执](result.json) · [实际静态文件](app/) · [浏览器路径](recipe.cjs)

[<img src="browser/desktop-initial-blocked.png" width="510" alt="desktop 浏览器状态">](browser/desktop-initial-blocked.png)
desktop · Qoder CN · Qwen3.8-Max · 原生模式（N0） · [操作及截图摘要](browser/desktop.json)

[<img src="browser/mobile-initial-blocked.png" width="230" alt="mobile 浏览器状态">](browser/mobile-initial-blocked.png)
mobile · Qoder CN · Qwen3.8-Max · 原生模式（N0） · [操作及截图摘要](browser/mobile.json)

| 功能 | 桌面 | 手机 |
|---|---|---|
| R01 | fail | fail |
| R02 | not_run | not_run |
| R03 | not_run | not_run |
| R04 | not_run | not_run |
| R05 | not_run | not_run |
| R06 | not_run | not_run |
| R07 | not_run | not_run |
| R08 | not_run | not_run |
| R09 | not_run | not_run |
| R10 | fail | fail |

[全部截图](browser/) · [功能定义和状态说明](../../../../benchmarks/D01-ledger/v1/protocol.md)

GPT-6 Astra · 35 · [独立原评](../judging/calibration/cal-013/C-H-0.json)

GPT-5.6 Terra · 35 · [独立原评](../judging/calibration/cal-013/C-T-0.json)

双评分项均值（产品、层级、一致性、视觉、表现力）为 0 / 10 / 0 / 15 / 10。总分均值 35。两位裁判总分差 0。

在仓库根目录运行以下命令后，通过本机回环地址打开产品。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory results/D01/v1/cal-013/app
```
