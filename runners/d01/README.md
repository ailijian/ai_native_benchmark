# 用真实浏览器复验 D01

产品自身是静态 Web 应用。外层验收使用 Node.js、Playwright 1.62.1 与 Chrome。使用已安装的 Playwright（可通过 NODE_PATH 指定），或在本目录按 package.json 准备依赖。校准使用 Chrome 158.0.8127.37、简体中文、上海时区，桌面 1440×900、手机视口 390×844、像素比 1。手机结果来自窄屏 Chrome，真实手机触控、软键盘和读屏体验尚待验证。

在仓库根目录执行，最后的路径须为新目录。

```sh
node runners/d01/browser.cjs results/D01/cal-002/app results/D01/cal-002/recipe.cjs ./d01-check
python3 runners/d01/oracle.py
python3 runners/d01/summarize.py --check
```

浏览器按同源静态文件响应请求，使用回环源、独立存储和固定业务时间。跨源 HTTP、WebSocket 和 Service Worker 受到限制。请只把已检查的作品资产目录作为输入。每次截取浏览器视口原图，等待有限过渡动画稳定；PNG 及其 SHA-256 记入该视口回执。第一次采集的 cal-001、cal-002 及两组派生对照使用合成 HTTP 域；如需重放这些原始路径可设置 `D01_REPLAY_LEGACY_ORIGIN=1`。回环源复验另有记录。

每件产品的 recipe 只描述如何从可见的按钮、表单、账单与统计抵达任务状态。填写后通过用户界面重新打开账单，对日期、金额、类别、成员逐一核对。外层不读取应用内部账本或替作品写数据。T03、T04、T07 共用一段真实记账历史。T05、T06 和 R09 使用全新的浏览器存储，避免前一条写入失败影响独立检查。动作数包含为核对数据进行的往返。R10 同时查看两屏的操作记录与溢出检查。

`lost_save` 与 `extra_steps` 是专供校准的可选第四参数。在 cal-002 上前者阻断存储写入，后者对原有入口加上重复确认。常规运行默认 original。对照通过外层插入受控行为，作品源文件与普通运行相同。

三项复核应分别读取状态：`locator_unresolved` 表示本次脚本未定位可见控件，可在独立记录中使用真实 UI 的另一条路径核对；`unsupported` 表示验收能力不足；`fail` 需要实际观察值与预期不符。存在可用替代入口且同一需求另有确定缺陷时汇总为 `pass_with_defect`。额外分层评价、匿名输入重建及原始回执见 [D01 结果](../../results/D01/README.md)。

## 重放 1.0 的新增校准证据

从仓库根目录执行下例。目标目录须尚未存在。最后两个参数选择原样作品与 1.0 验收语义，原 0.1 的调用方式继续可用。

```sh
node runners/d01/browser.cjs results/D01/v1/cal-016/app results/D01/v1/cal-016/recipe.cjs ../d01-replay-cal-016 original v1
python3 runners/d01/verify_v1.py
python3 runners/d01/report_v1.py --check
```

运行器在桌面和窄屏 Chrome 中核对三位成员、月份主路径和其他主要入口、负数及缺失日期、纠错后保存、历史与表单操作状态。知晓控件位置的重放仍需要按每件作品的实际界面选路。遇到遮挡或无法完成的前置操作时，保留已看见的结果、确定错误与未核实部分。目录中的 JSON 给出各操作目的和实际界面截图摘要。

`verify_v1.py` 校验原始输入、公开应用、截图、匿名请求、评分回执、60 项正式索引与分母。研究裁决和资格检查见 [D01 研究入口](../../results/D01/v1/README.md)。
