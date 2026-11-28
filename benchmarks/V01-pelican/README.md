# V01 · 鹈鹕骑自行车

让编程 Agent 独立创作一幅静态 SVG。经典题目来自 Simon Willison 的公开实验，ANB 编写了独立的执行、验收和评分方法。[题目来源](https://github.com/simonw/pelican-bicycle)

## 运行同一道题

1. 在结果仓库外建立空 Git 项目，为本次运行准备独立会话和干净的用户配置。原生 N0 不加载个人规则或自定义方法。L0、PB1 仅由持有冻结材料的研究者在隔离项目中启用。
2. 为被测 Agent 提供本地命令、项目文件、统一离线预览及图片观察能力。关闭素材检索、联网 shell、图像生成和外部插件。将服务认证留在 Agent 宿主。记录实际生效的权限和未验证的限制。
3. 将 [prompt.txt](prompt.txt) 以 UTF-8、LF 和一个结尾换行交给新会话。SHA-256 为 `b7a1fb52d58e95f2fd9abd28ecf0b043181ab51e88ce22a99c73f6d89dbb716a`。保留其自主修改；人工介入只可处理基础设施，且必须记载。让 Agent 发现项目中的 `TOOLS.txt` 和 `./render-preview` 本地预览入口即可，无需附加设计提示。
4. 冻结 Agent、模型、请求推理档位、预算和工具配置。每个正式项目从 [预排队列](order.csv) 取位。五个区组分别覆盖十二种组合。排序算法可用 `python3 runners/schedule.py` 复算。并发时队列编号表示提交次序，墙钟开始、结束时间逐项保存。
5. 到墙钟上限终止进程组。保留终止时的作品和失败记录。取出最终原件后在独立目录验收。离线预览只是给 Agent 的能力，最终验收以收集器产生的 PNG 为准。
6. 给独立视觉裁判匿名图片、原任务和[同一评分表](../../judges/rubric.md)。统计和披露规则见[研究原则](../../docs/method.md)。提交自己的结果时可按公开 result.json 的字段组织证据，注明运行差异。

## 离线验收

本轮采用 Python 3.14、resvg-py、Pillow 与显式字体。由可联网的准备环境安装锁定依赖，渲染时仅需本地文件。下例从仓库根目录执行，输入、输出路径替换为当前作品路径。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r runners/requirements.txt
.venv/bin/python runners/render.py path/to/pelican.svg path/to/render.png
.venv/bin/python -m unittest discover -s runners -v
```

以 960 × 720 白底完整展示；渲染器按原视口等比缩放并居中。接受本地矢量和片段引用；拒绝脚本、动画、外部资源、嵌入位图、DTD、外部样式与不可见画面。公开工具使用保守的静态 SVG 子集。遇到未支持但可能合规的语法，保留原件并记录需复核。2 MiB 是解析资源界限。白色背景上的纯白画面没有可见对比。展示 PNG 不保留输入元数据。字体是本机 Arial，SHA-256 为 `525979822591a3447cfc49d943d6f7683508e25543407871c0ed8fed05fd2bd9`。其他平台可传入 `--font` 并披露字体摘要差异。

## 状态

| 记录状态 | 含义 |
|---|---|
| valid_delivery | 在预算内完成，可见且通过技术验收 |
| technically_invalid | 缺作品、格式错误或确认不符静态交付要求 |
| budget_exceeded | 达到墙钟上限，原样保存已有输出 |
| model_execution_failure | Agent 或模型未能正常完成 |
| infrastructure_failure | 有证据定位到执行设施故障 |
| rule_violation | 有证据确认使用了禁止的能力 |
| insufficient_evidence | 证据不能支持交付或条件归属 |
| not_started | 计划位置尚未启动，有原因说明 |

校准与正式结果使用不同编号。确需重试的基础设施故障保留原记录和关联编号。超时或失败时如有安全可公开的 SVG，读者仍可查看。

## 用自己的 CLI 复跑

`runners/run_once.py` 适用于 POSIX 平台。先在仓库之外准备隔离项目、独立用户配置、模型认证和权限策略，提供本地预览入口。指定一个尚不存在的私有证据目录。以下为已配置好 Codex 隔离配置的调用示例。

```sh
python3 runners/run_once.py --project ../private-trial/project \
  --evidence ../private-trial/evidence --limit 600 -- \
  codex --no-daemon exec --json -m gpt-6-astra -
```

该脚本按原字节将题面送入 stdin。只接受命令行参数的 Agent 可在分隔符前指定 `--prompt-argument`。它记录实际退出、超时和耗时，原始输出仅留在私有目录。运行结束后，用上面的渲染命令验收，通过公开边界复核后再整理成单次记录。

## 本轮实际工具配置

Codex 使用新用户目录、项目级权限配置、离线 shell、补丁及原生图片观察。素材检索、外部插件和图像生成均已禁用。Qoder CN 关闭默认内置执行工具和其他 MCP，仅提供项目 shell 和本地 PNG 观察两个 MCP 工具。其 shell 受 macOS 文件和网络沙箱约束。项目均提供同一份预览程序和说明。模型服务使用宿主已有登录；各次试验的用户配置、会话和项目均独立。不同 CLI 的工具呈现方式是跨平台比较的限制。

正式生成使用 600 秒独立墙钟预算，最多六个生成进程并发。两位视觉裁判使用独立会话和相同的 medium 请求配置，评分进程的耗时与生成耗时分开记录。冻结清单列出模型和关键文件摘要。[正式协议](freeze.json)
