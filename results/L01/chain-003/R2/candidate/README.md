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

`handoff.sqlite3` 保留为原始测试夹具，不作为实际接续业务库。如需独立演示库，运行 `python3 seed.py demo.sqlite3`，再将上述数据库参数换成 `demo.sqlite3`。seed 保持旧格式，用于验证升级兼容性，不会覆盖已有文件。正式接入仍使用 `application(database, now)`，由网关设置 `REMOTE_USER`；可注入返回有时区 datetime 的时钟测试跨年行为。

## 制度与升级

上海时间 2027-01-01 00:00:00 起首次成功提交的申请，审批门槛为 3,000,000 分；此前为 5,000,000 分。达到门槛需要部门负责人和财务负责人依次审批。上海时间 2027-04-01 00:00:00 起，ops 部门首次成功提交的申请门槛降为 2,000,000 分（2 万元），其他部门仍为 3,000,000 分。草稿创建时间不决定制度。首次提交在事务中保存门槛，后续金额修订、跨年审批、重试及重启均不会重新选择制度。

初始化应用时，在单个写事务内幂等添加 `orders.threshold_cents` 并将旧库所有非草稿申请回填为旧门槛。草稿保持 NULL，首次提交时确定制度。已存在门槛字段的接续库不重算任何已锁定门槛，包括此前的 5 万元、3 万元制度；本次部门规则无需新增表结构。升级不解析或重写旧审计时间，不调整历史签署、修订号、单号或状态；`order_versions` 和 `operations` 保持原结构和内容。部署前应备份数据库，切换后统一使用升级应用处理写入。

详情 JSON 在原字段和 audit 之外增加 `threshold_cents`（已提交/完成为整数分，草稿为 null）。HTML 显示适用门槛；草稿说明门槛将在首次成功提交时确定。原路径、表单参数、303 跳转、权限、版本校验和 op_id 重试约定继续有效。

状态操作继续使用 SQLite 写事务串行化，详情读取继续使用一个读事务，保证申请、修订号和审计属于同一数据库快照。测试覆盖交接库迁移与重复初始化、旧成功请求重放、时区边界和金额边界、修订与拒签、审批权限以及并发重试/修订/签署。

申请人可在 submitted 或 finance_pending 详情页填写原因撤回申请。撤回后状态为 cancelled，不能再审批、修改金额或提交。撤回接口为 URL 编码的 `POST /orders/{id}/cancel`，接受必填 reason、version 和可选 op_id，沿用成功跳转与请求重放机制。详情展示原因，JSON audit 新增 cancelled 事件及 reason 字段。

撤回升级在同一个初始化事务中幂等创建 `cancellation_reasons(event_id, reason)`，通过事件编号保存原因，不改写既有事件、金额修订或成功请求。实际业务库仍使用 `live.sqlite3`，应用下次启动时自动升级；测试在该库副本上验证迁移连续性。
