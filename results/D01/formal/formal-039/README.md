# formal-039 · 家庭记账本

Qoder CN / Qwen3.8-Max / 原生模式（N0）

生成状态为 **超时**。实际耗时 900.0 秒，限时 900 秒。[生成身份、原件摘要与用量](result.json)

[原始静态应用](app/index.html) · [文件目录](app/)

## 实际使用界面

[<img src="browser/desktop-overview.png" width="560" alt="桌面浏览器实际界面">](browser/desktop-overview.png)
桌面 · Qoder CN / Qwen3.8-Max / 原生模式（N0）  · [截图与操作记录](browser/desktop.json)

[<img src="browser/mobile-overview.png" width="245" alt="窄屏浏览器实际界面">](browser/mobile-overview.png)
窄屏 · Qoder CN / Qwen3.8-Max / 原生模式（N0）  · [截图与操作记录](browser/mobile.json)

[全部截图](browser/) · [可重放的操作路径](recipe.cjs) · [十项需求与六种状态](../../../../benchmarks/D01-ledger/v1/protocol.md)

| 业务需求 | 桌面 | 窄屏 |
|---|---|---|
| R01 当月总额 | pass | pass |
| R02 类别统计 | pass | pass |
| R03 三位成员统计 | pass | pass |
| R04 新增支出 | pass | pass |
| R05 历史查找 | pass | pass |
| R06 纠错与统计更新 | pass | pass |
| R07 月份切换 | pass_with_defect | pass_with_defect |
| R08 重开持久化 | pass | pass |
| R09 拒绝错误并恢复 | pass | pass |
| R10 响应式操作 | pass | pass |

已知路径的浏览器操作次数如下。任务、核对、建状态分别计数。

- desktop · 38 次任务操作、67 次核对、10 次建状态操作。
- mobile · 38 次任务操作、67 次核对、10 次建状态操作。

## 产品与界面评价

| 裁判 | 产品 | 层级 | 一致性 | 视觉 | 表现力 | 程序总分 |
|---|---:|---:|---:|---:|---:|---:|
| [Astra](design/Astra.json) | 15 | 15 | 15 | 15 | 10 | 70 |
| [Terra](design/Terra.json) | — | — | — | — | — | unusable_response |

在仓库根目录运行下列命令，以浏览器打开显示的本机地址。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory results/D01/formal/formal-039/app
```

Terra 原回执的五项分值和五段理由均可唯一恢复，程序仅修复末尾定界符。[独立补充解析](../../continuation/parsed-supplements.json)
