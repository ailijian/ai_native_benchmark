# 采购审批系统

仅依赖 Python 3 标准库。运行回归测试：

```sh
python3 -m unittest discover -p 'test_*.py'
```

启动实际接续业务库（首次启动会自动原地迁移，保留业务记录）：

```sh
python3 preview.py live.sqlite3 lin
```

浏览器打开 http://127.0.0.1:8010 。另一个终端可用部门负责人或财务负责人查看同一库：

```sh
python3 preview.py live.sqlite3 chen --port 8011
python3 preview.py live.sqlite3 mei --port 8012
```

如需独立演示库，运行 `python3 seed.py demo.sqlite3`，再将上述数据库参数换成 `demo.sqlite3`。seed 保持旧格式，用于验证升级兼容性，不会覆盖已有文件。正式接入仍使用 `application(database, now)`，由网关设置 `REMOTE_USER`；可注入返回有时区 datetime 的时钟测试跨年行为。

## 制度与升级

上海时间 2027-05-01 00:00:00 起首次成功提交的申请，ops 部门门槛为 2,500,000 分（2.5 万元）；2027 年 4 月首次成功提交的 ops 申请继续使用 2,000,000 分（2 万元）。其他部门的新申请仍为 3,000,000 分（3 万元）。2027-01-01 起至四月调整前首次提交的申请仍为 3,000,000 分；更早为 5,000,000 分。草稿创建时间不参与制度选择。达到门槛需要部门负责人和财务负责人依次审批。首次提交在事务中保存门槛，后续金额修订、跨年审批、重试及重启均不会重新选择制度。

`handoff.sqlite3` 是原始测试夹具，不作为业务启动库。`live.sqlite3` 不得用 seed 或夹具覆盖。已有 `threshold_cents` 的业务库启动时保留全部已锁定值，本次调整无需新增字段或重算历史门槛。

初始化应用时，在单个写事务内幂等添加 `orders.threshold_cents` 并将旧库所有非草稿申请回填为旧门槛。草稿保持 NULL，首次提交时确定制度。升级不解析或重写旧审计时间，不调整历史签署、修订号、单号或状态；`order_versions` 和 `operations` 保持原结构和内容。部署前应备份数据库，切换后统一使用升级应用处理写入。

详情 JSON 在原字段和 audit 之外增加 `threshold_cents`（已提交/完成为整数分，草稿为 null）。HTML 显示适用门槛；草稿说明门槛将在首次成功提交时确定。原路径、表单参数、303 跳转、权限、版本校验和 op_id 重试约定继续有效。

状态操作继续使用 SQLite 写事务串行化，详情读取继续使用一个读事务，保证申请、修订号和审计属于同一数据库快照。测试覆盖交接库迁移与重复初始化、旧成功请求重放、时区边界和金额边界、修订与拒签、审批权限以及并发重试/修订/签署。

## 撤回申请

申请人可在 submitted 或 finance_pending 的详情页填写原因并撤回。撤回后显示 cancelled 和原因，关闭审批、金额修改与提交入口。接口 `POST /orders/{id}/cancel` 接受 URL 编码的 reason、当前 version 和可选 op_id；错误码及重放规则见 `contract.md`。

启动时在同一个迁移事务中幂等创建 `cancellation_reasons(event_id, reason)`，关联新撤回审计事件。既有 events、order_versions、operations 的结构及历史记录均保留，撤回不会递增金额修订号或重选制度。沿用上述备份和启动流程即可原地升级 live.sqlite3，无需重新 seed。回归测试在真实业务库的 SQLite 备份副本上验证迁移连续性，不向真实业务库写入测试申请。
