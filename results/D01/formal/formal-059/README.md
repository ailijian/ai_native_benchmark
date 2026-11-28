# formal-059 · 家庭记账本

Qoder CN / Qwen3.8-Flash / 原生模式（N0）

生成状态为 **预算内生成**。实际耗时 597.5 秒，限时 900 秒。[生成身份、原件摘要与用量](result.json)

[原始静态应用](app/index.html) · [文件目录](app/)

## 实际使用界面

[<img src="browser/desktop-overview.png" width="560" alt="桌面浏览器实际界面">](browser/desktop-overview.png)
桌面 · Qoder CN / Qwen3.8-Flash / 原生模式（N0）  · [截图与操作记录](browser/desktop.json)

[<img src="browser/mobile-overview.png" width="245" alt="窄屏浏览器实际界面">](browser/mobile-overview.png)
窄屏 · Qoder CN / Qwen3.8-Flash / 原生模式（N0）  · [截图与操作记录](browser/mobile.json)

[全部截图](browser/) · [可重放的操作路径](recipe.cjs) · [十项需求与六种状态](../../../../benchmarks/D01-ledger/v1/protocol.md)

| 业务需求 | 桌面 | 窄屏 |
|---|---|---|
| R01 当月总额 | pass_with_defect | pass_with_defect |
| R02 类别统计 | pass_with_defect | pass_with_defect |
| R03 三位成员统计 | pass_with_defect | pass_with_defect |
| R04 新增支出 | unsupported | unsupported |
| R05 历史查找 | pass_with_defect | pass_with_defect |
| R06 纠错与统计更新 | pass_with_defect | pass_with_defect |
| R07 月份切换 | pass_with_defect | pass_with_defect |
| R08 重开持久化 | not_run | not_run |
| R09 拒绝错误并恢复 | fail | fail |
| R10 响应式操作 | fail | fail |

已知路径的浏览器操作次数如下。任务、核对、建状态分别计数。

- desktop · 563 次任务操作、510 次核对、11 次建状态操作。
- mobile · 563 次任务操作、510 次核对、11 次建状态操作。

## 产品与界面评价

| 裁判 | 产品 | 层级 | 一致性 | 视觉 | 表现力 | 程序总分 |
|---|---:|---:|---:|---:|---:|---:|
| [Astra](design/Astra.json) | 5 | 10 | 5 | 5 | 10 | 35 |
| [Terra](design/Terra.json) | 10 | 10 | 5 | 10 | 10 | 45 |

双评总分均值 40，总分差 10。分项差至少 10 分的维度序号为 无。

在仓库根目录运行下列命令，以浏览器打开显示的本机地址。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory results/D01/formal/formal-059/app
```
