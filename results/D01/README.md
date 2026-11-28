# D01 家庭记账本 · 首轮校准

**ANB_D01_CALIBRATION_READY_FOR_REVIEW** · 校准方案 0.1 · 正式生成 0 次

用同一份真实需求和 24 笔合成支出，看看 AI 能否让人记下一笔钱、弄清月底花在哪里，并在改错后找回正确的账。12 个配置位置中，六个 Codex 位置实际启动，六个 Qoder 位置因服务受限停在预检。[题面、数据与协议](../../benchmarks/D01-ledger/README.md) · [匿名人类图册](human/README.md) · [可复算数据](statistics.json)

| 校准作品 | 校准作品 |
|---|---|
| [<img src="cal-001/browser/desktop-overview.png" width="320" alt="cal-001 原始总览">](cal-001/README.md)<br>Codex / GPT-6 Astra · 原生模式（N0）<br>[cal-001 · 查看操作和截图](cal-001/README.md) | [<img src="cal-002/browser/desktop-overview.png" width="320" alt="cal-002 原始总览">](cal-002/README.md)<br>Codex / GPT-5.6 Sol · 极简治理（L0）<br>[cal-002 · 查看操作和截图](cal-002/README.md) |
| [<img src="cal-003/browser/desktop-overview.png" width="320" alt="cal-003 原始总览">](cal-003/README.md)<br>Codex / GPT-6 Astra · 完整工作流（PB1）<br>[cal-003 · 查看操作和截图](cal-003/README.md) | [<img src="cal-004/browser/desktop-overview.png" width="320" alt="cal-004 原始总览">](cal-004/README.md)<br>Codex / GPT-5.6 Sol · 原生模式（N0）<br>[cal-004 · 查看操作和截图](cal-004/README.md) |
| [<img src="cal-005/browser/desktop-overview.png" width="320" alt="cal-005 原始总览">](cal-005/README.md)<br>Codex / GPT-6 Astra · 极简治理（L0）<br>[cal-005 · 查看操作和截图](cal-005/README.md) | [<img src="cal-006/browser/desktop-overview.png" width="320" alt="cal-006 原始总览">](cal-006/README.md)<br>Codex / GPT-5.6 Sol · 完整工作流（PB1）<br>[cal-006 · 查看操作和截图](cal-006/README.md) |

点击任一作品可查看桌面与手机的原始截图、按步骤的实际验收、生成成本和两位裁判的分项评价。要亲自记账，在仓库根目录运行下列命令并打开终端所示的回环地址。替换编号即可试用其他作品。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory results/D01/cal-001/app
```

## 六件作品与全部十二个位置

| 编号 | 生成配置 | 启动状态 | 功能结果或例外 | Astra / Terra 设计总分 | 耗时 / 记录 |
|---|---|---|---|---|---|
| [cal-001](cal-001/README.md) | Codex / GPT-6 Astra · 原生模式（N0） | delivered | 十项通过 | 85 / 95 | 346.1 秒 |
| [cal-002](cal-002/README.md) | Codex / GPT-5.6 Sol · 极简治理（L0） | delivered | 十项通过 | 75 / 95 | 276.3 秒 |
| [cal-003](cal-003/README.md) | Codex / GPT-6 Astra · 完整工作流（PB1） | delivered | 十项通过 | 85 / 95 | 499.6 秒 |
| [cal-004](cal-004/README.md) | Codex / GPT-5.6 Sol · 原生模式（N0） | delivered | R07 | 70 / 95 | 327.7 秒 |
| [cal-005](cal-005/README.md) | Codex / GPT-6 Astra · 极简治理（L0） | delivered | 十项通过 | 90 / 95 | 445.3 秒 |
| [cal-006](cal-006/README.md) | Codex / GPT-5.6 Sol · 完整工作流（PB1） | delivered | R10 | 75 / 80 | 353.0 秒 |
| cal-007 | Qoder CN / Qwen3.8-Max · 原生模式（N0） | 服务阻断，未启动 | — | — | [记录](cal-007/result.json) |
| cal-008 | Qoder CN / Qwen3.8-Max · 极简治理（L0） | 服务阻断，未启动 | — | — | [记录](cal-008/result.json) |
| cal-009 | Qoder CN / Qwen3.8-Max · 完整工作流（PB1） | 服务阻断，未启动 | — | — | [记录](cal-009/result.json) |
| cal-010 | Qoder CN / Qwen3.8-Flash · 原生模式（N0） | 服务阻断，未启动 | — | — | [记录](cal-010/result.json) |
| cal-011 | Qoder CN / Qwen3.8-Flash · 极简治理（L0） | 服务阻断，未启动 | — | — | [记录](cal-011/result.json) |
| cal-012 | Qoder CN / Qwen3.8-Flash · 完整工作流（PB1） | 服务阻断，未启动 | — | — | [记录](cal-012/result.json) |

每个格子至多一件生成作品。这里的分数用于检验测量方法，无法据此判断模型或工作流优劣。金额正确性、交互过程、产品设计分和人类偏好独立报告。具有持久化或统计缺陷的作品会在功能层列出，无论视觉分高低。

## A · 功能是否正确

冻结的 11 月数据为 12 笔、1,353.90 元，最高类别为餐饮 347.70 元，陈宇支出 550.85 元；10 月 12 笔、1,104.64 元。新增 23.47 元后，11 月应为 1,377.37 元；将 48.35 修正为 58.36 后，应为 1,387.38 元，餐饮 381.18 元，陈宇 560.86 元。每次写入通过界面复查金额、日期、类别和成员，并从重新打开的页面核对持久化。错误输入试了负金额及空日期，随后核对金额、笔数。[预期值](../../benchmarks/D01-ledger/expected.json)

六件原作中，四件在两个视口上通过全部十项预设验收。cal-004 的 R07 可通过替代入口完成，但有确定缺陷。cal-006 在 390 像素视口测得页面宽 430 像素，R10 存在横向溢出；其手机月份入口使用原生选择器，已在浏览器中切换至十月再返回十一月。其余已测任务的结果逐件公开。这个覆盖范围限于合成夹具和指定操作。

特别值得复查的是 [cal-004](cal-004/README.md)。真实用户可以用月份选择器看到十月正确金额；点“上个月”却得到 0.00 元。桌面与手机均复现，所以 R07 记为“可完成，另有确定缺陷”。该作总览只列前五类，第六类通过账单筛选的合计查到。空日期被拒绝，但提示“日期不能晚于今天”，对空值的解释不准确。

## B · 如何完成，以及要走几步

每个作品分别用桌面 1440×900、手机视口 390×844 实际完成七项任务。点击、填写、选择、实际读数、错误提示、失败位置和截图均在各作品的 browser 目录。六类金额可直接从概览读出或经筛选后核对。对于“找到账单”，只定位到账单行与成功修改并触发统计更新分别取证。动作数受验收操作者选择和重复核验影响，普通用户的完成时间、发现难度与软键盘操作仍缺少实测。

验收工具在校准中出现过两次误读。一次将页面上相邻的 ¥106.00 和 8% 读成一个小数，改为核对可见文本节点后确认了真实金额。另一次合成 HTTP 域没有提供产品使用的安全上下文能力，cal-003 无法新增。改用浏览器认可的回环源，重新走完实际流程后才判断产品。早期两件作品与两个对照又在回环源上重放，两个视口的任务状态与动作数均相同。部分无效日期反馈读取到原生校验文字或产品提示，原始记录分别保存。[验收修正记录](acceptance-adjustments.json) · [回环源复核](origin-check.json) · [浏览器验收及重放方法](../../runners/d01/README.md)

## C · 在真实截图和操作记录上校准裁判

从 cal-002 派生两项受控变化，作为研究方构造的校准条件。原始界面、指定操作数据和源文件相同。保存失效版本在当前页面仍可新增和修改，桌面与手机均在关闭重开时失败。高负担版每个被拦截入口增加三次低信息量的“继续进入”，共多出 27 次点击/视口；功能检查仍通过。这两组对照均不计为模型生成作品。[原样](cal-002/README.md) · [保存失效的实际回执](control-save/browser/desktop.json) · [高负担操作回执](control-burden/browser/mobile.json) · [受控改动](../../runners/d01/controls.cjs)

本轮共 18 份评审位置，18 份可用：六件原作各两份，两个受控变化各两份，再将一件原样作品换号双评。Astra 和 Terra 都识别了保存失效；原样到高负担版的交互一致性分分别由 15 降至 10、由 20 降至 10。原样异名重复时总分差分别为 0 和 5，单项差均不超过一档。两者达到预设候选资格。对 cal-004，两者均指出月份箭头异常，但五项设计总分分别为 70 和 95。裁判对同一缺陷的重视程度和设计尺度仍明显不同。

两位裁判看到按固定顺序选取的原始截图，以及桌面和手机的相同任务回执，没有收到生成模型、工作流、旧分数或另一裁判的判断。真实图片探针中两者都正确报出左侧紫色圆形及右侧两个绿色长方形。Astra 与 Terra 同属 GPT，且 Astra 也是一位生成模型。只有一个产品来源承担受控对照、只有一张产品包异名重复。资格结论限于当前校准，在正式授权前仍需确认服务状态、协议和人类证据。[候选锚点](../../judges/D01/rubric.md) · [匿名评价回执与资格](judging/README.md)

## D · 人类偏好

H01 看过两份匿名真实界面后回复“A”。回答未区分月底总览和手机录入，也未说明理由，记录为一条偏好。A 对应 cal-001。目前只有一位评价者；这张偏好票没有参与专业评分或功能判定。[原票](human/ballot.json) · [匿名原图](human/README.md)

## 正式实验的资源评估

六个 Codex 格各观测一次，模型生成耗时 276–500 秒。若这六格各执行五次，共 30 次，按各格实测值乘五，约需 3.12 个串行小时、输入 10,714,825 tokens（其中缓存 10,202,240）、输出 521,385 tokens。生成并发候选为 2，理想均衡约 1.56 小时。按观测最大值上浮 25% 并向上取整到分钟，得到候选上限 660 秒/次；校准实际用的是 900 秒。每格只有一次观测，尾部风险未知。Qoder 的另外 30 次没有耗时和 credits 观测，整个 60 次矩阵的生成预算仍有缺口。

若 60 件都形成可评分证据，两位裁判各 60 份，共 120 次。按本轮每份实际回执平均值，Astra 约需 1,542,853 输入、54,827 输出 tokens；Terra 约需 1,473,287 输入、41,733 输出 tokens。串行合计约 63 分钟，双并发理想均衡约 31 分钟；沿用 200 秒/份作为候选上限。新探针、人工复核和重做任务路径另计。客户端一周窗口在生成会话中显示已使用 42%–43%，未给出可承诺的剩余额度。正式启动前须复核。

在已有操作路径的两件作品上，串行冷启动浏览器并跑完两个视口分别用了 20.0、19.4 秒。按这两个观测均值，60 件约 20 分钟机器时间。新 UI 的路径定位和失败人工复核时长未计量，不能把重放时间当作全部验收成本。[浏览器重放计时](browser-timing.json)

| 校准 | 墙钟秒 | 输入 tokens | 其中缓存输入 | 输出 tokens |
|---|---|---|---|---|
| cal-001 | 346.1 | 264,271 | 236,928 | 15,236 |
| cal-002 | 276.3 | 211,521 | 205,056 | 14,200 |
| cal-003 | 499.6 | 671,767 | 647,296 | 21,228 |
| cal-004 | 327.7 | 329,276 | 322,560 | 16,425 |
| cal-005 | 445.3 | 285,608 | 270,976 | 19,586 |
| cal-006 | 353.0 | 380,522 | 357,632 | 17,602 |

Codex 两个指定模型实际返回预期探针结果，六次生成都在各自独立项目和会话中请求 medium。Qoder CN 1.1.98 对 Qwen3.8-Max 的最小请求返回账户错误 112 和定价页，随即停发。Qwen3.8-Flash 本轮没有独立服务回执。Qoder 的当前 Web 生成能力、用量与成功率均未知。每个生成项目均在公开仓库之外准备。N0 使用干净项目和隔离配置；L0 在启动时核对已冻结原文摘要；PB1 核对包与载荷摘要并通过项目安装检查。安装证据只说明条件已就位，无法由此判断某条规则对结果的贡献。生成产品使用离线 HTML、CSS 和 JavaScript。客户端服务网络与生成工具网络分开，沙箱不授予生成工具网络；原生客户端内部路由及实际计算量无法独立观察。[服务探针](preflight.json) · [工具和用量窗口观测](tool-observations.json)

发布只包含允许字段、经审查的静态运行资产、实际截图与公开检查程序。公开回执是提取记录，私有环境和原始会话独立保存。仓库沿用既有 Apache-2.0 LICENSE；生成作品未另作独立权利保证或数据授权。Playwright 使用其原有 Apache-2.0 许可，浏览器及依赖均由复验者本地提供。原作品可能包含自行设计的补充功能，评分范围只覆盖本协议的支出任务。

Six real calibration apps were built from the same fixture, with six Qoder slots held after an account-level denial. Real browser tasks and controlled failures were checked separately from visual judgment and human preference. The resource projection covers the observed Codex configurations. Formal generation awaits review and authorization.
