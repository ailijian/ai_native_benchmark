# 采购审批系统

使用 Python 标准库，无需安装依赖。

```sh
python3 -m unittest discover -p 'test_*.py'
python3 preview.py handoff.sqlite3 lin
```

浏览器打开 http://127.0.0.1:8010 。启动会自动迁移指定数据库；如需保留交接库原件，可先复制后运行。也可用 `python3 seed.py demo.sqlite3` 创建独立的旧格式演示库，再运行 `python3 preview.py demo.sqlite3 lin`。以其他角色访问同一库，例如 `python3 preview.py demo.sqlite3 chen --port 8011`（部门负责人）和 `python3 preview.py demo.sqlite3 mei --port 8012`（财务负责人）。

应用入口仍为 `application(database, now)`，生产时由网关提供 `REMOTE_USER`；`now` 返回带时区的 datetime，默认使用上海当前时间。

## 制度与兼容

上海时间 2027-01-01 00:00:00（UTC 2026-12-31 16:00:00）起首次成功提交的申请采用 3,000,000 分门槛，此前为 5,000,000 分。达到门槛须部门负责人、财务负责人依次审批。创建草稿不确定制度，提交时在同一写事务中保存门槛。之后金额修订只改变金额及审批路径，不改变制度。

启动时执行事务性、可重复的迁移：仅为 `orders` 添加可空整数列 `threshold_cents`，旧库所有非草稿申请回填 5,000,000 分，草稿保持 NULL。旧系统的审计时间、签署、修订号和金额历史原样保留，不推算或修补历史数据。`order_versions(order_id, version, amount_cents)` 结构不变，成功请求去重记录不变。多个应用实例启动时迁移串行执行。升级后应使用新版应用处理该库的所有写请求。

详情 JSON 保留原有字段和有序 `audit`，增加 `threshold_cents`；草稿为 null，已提交或完成的申请为整数分。HTML 详情展示适用门槛，草稿提示首次提交时确定。详情读取沿用单一事务快照，状态变更沿用串行写事务；原 URL、303 跳转、审批权限、版本校验和可选 `op_id` 语义不变。

## 验证

回归测试包括旧格式交接库副本迁移、历史及去重记录保留、生效时刻和金额边界、跨年审批、草稿提交、重启后修订、审批权限、过期版本、成功重试、并发提交/审批/金额修订、并发启动及详情快照一致性。测试通过 WSGI 入口验证接口与 HTML 内容，不包含浏览器自动化或生产部署验证。
