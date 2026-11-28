# 采购审批升级

使用 Python 3 标准库，无额外依赖。

```sh
python3 -m unittest discover -p 'test_*.py'
python3 seed.py demo.sqlite3
python3 preview.py demo.sqlite3 lin
```

浏览器访问 http://127.0.0.1:8010 。另开终端运行
`python3 preview.py demo.sqlite3 chen --port 8011` 可使用部门负责人身份；
财务负责人可使用 `mei`。交接库可直接作为数据库参数传入，无需重新生成。

应用入口仍为 `application(database, now)`，`now` 返回带时区的 datetime。
应用启动时，在事务中幂等增加 `orders.threshold_cents`：旧库已提交或已完成
申请固定为 5,000,000 分，草稿为 NULL。迁移不改写原有金额版本、操作去重记录
或审计事实，也不根据历史日期猜测制度。首次成功提交在同一业务事务内保存门槛：
上海时间 2027-01-01 00:00:00 之前为 5,000,000 分，从该时刻起为 3,000,000 分。
金额修改和应用重启不改变已保存的门槛。

详情 JSON 新增 `threshold_cents`（已提交申请为整数分，草稿为 null）；HTML
详情展示适用门槛，草稿提示首次提交时确定。达到门槛需部门负责人和财务负责人
依次审批。原有 URL、表单、权限、版本校验及成功请求重试保持兼容。
`order_versions(order_id, version, amount_cents)` 的结构及历史数据保持不变。

测试使用交接库副本，覆盖迁移和重启、时间及金额边界、金额修订、旧客户端、
权限、请求重放、并发提交与修订，以及详情读取的一致性。仓库中的交接库保留原状。
