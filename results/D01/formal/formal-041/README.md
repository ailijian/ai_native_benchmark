# formal-041 · 家庭记账本

Codex / GPT-5.6 Sol / 极简治理（L0）

生成状态为 **预算内生成**。实际耗时 366.0 秒，限时 900 秒。[生成身份、原件摘要与用量](result.json)

[原始静态应用](app/index.html) · [文件目录](app/)

## 实际使用界面

[<img src="browser/desktop-overview.png" width="560" alt="桌面浏览器实际界面">](browser/desktop-overview.png)
桌面 · Codex / GPT-5.6 Sol / 极简治理（L0）  · [截图与操作记录](browser/desktop.json)

[<img src="browser/mobile-overview.png" width="245" alt="窄屏浏览器实际界面">](browser/mobile-overview.png)
窄屏 · Codex / GPT-5.6 Sol / 极简治理（L0）  · [截图与操作记录](browser/mobile.json)

[全部截图](browser/) · [可重放的操作路径](recipe.cjs) · [十项需求与六种状态](../../../../benchmarks/D01-ledger/v1/protocol.md)

| 业务需求 | 桌面 | 窄屏 |
|---|---|---|
| R01 当月总额 | pass_with_defect | pass_with_defect |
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

- desktop · 39 次任务操作、81 次核对、9 次建状态操作。
- mobile · 39 次任务操作、81 次核对、9 次建状态操作。

## 产品与界面评价

| 裁判 | 产品 | 层级 | 一致性 | 视觉 | 表现力 | 程序总分 |
|---|---:|---:|---:|---:|---:|---:|
| [Astra](design/Astra.json) | 15 | 10 | 15 | 15 | 15 | 70 |
| [Terra](design/Terra.json) | 15 | 15 | 15 | 15 | 15 | 75 |

双评总分均值 72.5，总分差 5。分项差至少 10 分的维度序号为 无。

在仓库根目录运行下列命令，以浏览器打开显示的本机地址。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory results/D01/formal/formal-041/app
```
