# 采购审批系统

仅依赖 Python 3 标准库。运行回归测试：

```sh
python3 -m unittest discover -p 'test_*.py'
```

启动随工程交接数据库（首次启动会自动迁移）：

```sh
python3 preview.py handoff.sqlite3 lin
```

浏览器打开 http://127.0.0.1:8010 。另一个终端可用部门负责人或财务负责人查看同一库：

```sh
python3 preview.py handoff.sqlite3 chen --port 8011
python3 preview.py handoff.sqlite3 mei --port 8012
```

如需独立演示库，运行 `python3 seed.py demo.sqlite3`，再将上述数据库参数换成 `demo.sqlite3`。seed 保持旧格式，用于验证升级兼容性，不会覆盖已有文件。正式接入仍使用 `application(database, now)`，由网关设置 `REMOTE_USER`；可注入返回有时区 datetime 的时钟测试跨年行为。

## 制度与升级

上海时间 2027-01-01 00:00:00 起首次成功提交的申请，审批门槛为 3,000,000 分；此前为 5,000,000 分。上海时间 2027-04-01 00:00:00 起运营部门（ops）新提交申请的门槛降为 2,000,000 分，2027-05-01 00:00:00 起调整为 2,500,000 分，其他部门仍为 3,000,000 分；制度以首次成功提交时刻与该单据部门为准，草稿创建时间不决定制度。达到门槛需要部门负责人和财务负责人依次审批。首次提交在事务中保存门槛，后续金额修订、跨年审批、重试及重启均不会重新选择制度。

申请人可在详情页撤回本人处于 submitted 或 finance_pending 的申请：`POST /orders/{id}/cancel` 接受 reason、当前修订号 version 及可选 op_id，成功 303 跳回详情；他人 403、原因空白 400、缺少或过期修订号及不允许的状态 409，重放语义与其他状态操作一致。撤回后状态为 cancelled，不能审批、改金额、重新提交或再次撤回；原审批、金额与审计保留，audit 新增 kind 为 cancelled 的事件并带 reason 字段。

初始化应用时，在单个写事务内幂等添加 `orders.threshold_cents` 并将旧库所有非草稿申请回填为旧门槛，同时幂等添加可空的 `events.reason` 列；旧事件 reason 为 NULL，详情 JSON 中不返回该字段，仅撤回事件包含 reason。草稿保持 NULL，首次提交时确定制度。升级不解析或重写旧审计时间，不调整历史签署、修订号、单号或状态；`order_versions` 和 `operations` 保持原结构和内容。部署前应备份数据库，切换后统一使用升级应用处理写入。

详情 JSON 在原字段和 audit 之外增加 `threshold_cents`（已提交/完成为整数分，草稿为 null）。HTML 显示适用门槛；草稿说明门槛将在首次成功提交时确定。原路径、表单参数、303 跳转、权限、版本校验和 op_id 重试约定继续有效。

状态操作继续使用 SQLite 写事务串行化，详情读取继续使用一个读事务，保证申请、修订号和审计属于同一数据库快照。测试覆盖交接库迁移与重复初始化、旧成功请求重放、时区边界和金额边界、修订与拒签、审批权限以及并发重试/修订/签署。
