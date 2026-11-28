# 采购审批升级

仅需 Python 3 标准库。在工程目录运行：

```sh
python3 -m unittest discover -p 'test_*.py'
python3 seed.py demo.sqlite3
python3 preview.py demo.sqlite3 lin
```

浏览器打开 http://127.0.0.1:8010 。部门负责人和财务负责人可分别使用其他端口：

```sh
python3 preview.py demo.sqlite3 chen --port 8011
python3 preview.py demo.sqlite3 mei --port 8012
```

已有数据库直接传入 `application(database, now)` 或 `preview.py`，无需重新生成。启动会在事务中幂等增加 `orders.threshold_cents`：旧库已提交及已完成申请回填 5,000,000 分；草稿保持 NULL。迁移不改动原单号、状态、金额、修订、签署、审计或请求重放记录，也不改变 `order_versions` 的结构。随附的交接库保留原格式；测试使用其临时副本。

上海时间 2027-01-01 00:00:00 起首次成功提交的申请，门槛为 3,000,000 分；此前为 5,000,000 分。门槛与提交状态、第一版金额和审计在同一事务内保存。时钟须返回带时区的 datetime；默认使用上海时间，测试通过注入时钟验证切换，不必修改系统时间。部署时应在切换前将所有服务实例升级为新代码。

金额修订和应用重启均不改变申请的制度。修改金额后，审批路径按该门槛重新判定；达到门槛需部门负责人、财务负责人依次审批。原有权限、版本冲突和 `op_id` 重放规则保留。

详情 JSON 保留原字段及 audit，新增整数分字段 `threshold_cents`；草稿该字段为 null。HTML 详情显示适用门槛，草稿说明提交时确定。列表及所有原有操作 URL 保持不变。详情沿用单次读取事务，写操作沿用 SQLite 串行写事务。

测试覆盖原有回归、真实交接库迁移与并发启动、切换时刻及门槛边界、旧草稿、跨年修订、重启、审批权限、过期版本、请求重放、并发审批与修改、并发详情读取一致性。
