# 采购审批系统

仅需 Python 3 标准库，无额外依赖。

```sh
python3 -m unittest discover -p 'test_*.py'
python3 seed.py demo.sqlite3
python3 preview.py demo.sqlite3 lin
```

打开 http://127.0.0.1:8010 。另一个终端可运行
`python3 preview.py demo.sqlite3 chen --port 8011`，以部门负责人身份审批；
财务负责人可用 `mei`。已有数据库直接传给 `preview.py`，不要再次执行 seed。
部署入口仍为 `application(database, now)`，网关通过 `REMOTE_USER` 提供身份，
注入时钟须返回带时区的 datetime。

## 升级与制度

应用初始化时自动执行事务化、幂等的 SQLite 迁移，新增
`orders.threshold_cents`。上线前可备份数据库；无需导出或重建交接库。
旧格式中所有非草稿申请固定为 5,000,000 分；历史日期、状态、修订号、
签署及审计均不重写，不补造历史。`order_versions` 和 `operations` 保持原样。
工程中的 `handoff.sqlite3` 保留原始格式，测试使用其副本验证迁移。

首次成功提交在同一事务内保存适用门槛：上海时间 2027-01-01 00:00:00
之前为 5,000,000 分，从该时刻起为 3,000,000 分。草稿创建时间不影响制度。
重启、重试或金额修改不会重新选取制度。修改金额后仍使用保存的门槛，
重新进入部门审批；金额达到门槛才进入财务审批。

详情 JSON 增加 `threshold_cents`（已提交及完成申请为整数分，草稿为 null）。
详情 HTML 显示适用门槛，草稿提示首次提交时确定。原有接口、字段、表单、
审批权限、修订校验和 op_id 重试协议不变。写请求在读取申请前取得写锁，
详情读取保留单个事务，保证并发修改时申请与审计来自一致快照。
