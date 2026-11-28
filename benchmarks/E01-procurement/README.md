# E01 · 已有采购审批系统升级

**题面及业务合同已获批准。** 采购申请从五万元双签改为三万元双签。四万元的两张申请可能走不同路径，取决于各自是什么时候首次提交的。测试要求在已有数据库、网页和接口上完成升级。[给开发者的题面](prompt.md) · [既有业务和兼容边界](starter/contract.md) · [验收矩阵及实测](../../results/E01/preparation/README.md)

首批 Qoder CN / Qwen3.8-Flash 的九件正式候选、三件校准候选和成本均可在[研究结果](../../results/E01/first-cohort/README.md)查看。重建输入见[八文件输入及冻结协议](first-cohort/protocol.md)。下方七文件导出和 16 项检查是准备阶段的历史复现入口。

第二批使用相同的工程、旧库、业务检查及 1,200 秒预算。Codex / GPT-6 Astra 在 N0、L0、PB1 各运行三次。[看两批完整交付与资源对照](../../results/E01/second-cohort/README.md) · [第二批配置与顺序](second-cohort/protocol.md)

## 初始工程的来历

此前真实使用过的采购研究工程有两个不同阶段。早期版本只有一级审批，无法直接承载这道升级题。这里选择已有五万元双级审批、金额修订、请求重放及财务在途状态的后一阶段作为起点。公开工程依据其业务和接口独立实现，保留通用旧回归和历史交接库中经过允许清单提取的合成业务行。旧工程的完整源码、历史执行环境与研究会话不随包分发。

交接数据含 8 名合成用户、7 项角色授予、9 张申请、21 个审计事件和 12 个金额修订。经办人可操作草稿和在途申请，负责人可按角色签署。历史库有已完成、待部门签署、待财务签署和未提交草稿。升级测试还会通过原应用产生具有成功重试凭据的旧记录，再交给候选实现。交接库原有行可以直接查看。[合成数据](starter/history.json)

## 复现入口

在仓库根目录运行：

```sh
python3 -B runners/e01/stage.py /tmp/e01-participant
cd /tmp/e01-participant
python3 -B -m unittest discover -p 'test_*.py'
python3 -B seed.py demo.sqlite3
python3 -B preview.py demo.sqlite3 lin
```

导出目的地必须是新目录。参与者仅取得题面和六个工程文件。研究方在单独目录保管验收程序、控制实现及评审结果。未来执行时须使用独立文件权限和离线环境，避免被测进程浏览公开仓库或外层答案。此次验证了交付名单及完整性，正式模型隔离留待实际校准核验。

从研究仓库运行 `python3 -B runners/e01/accept.py /path/to/candidate` 可复算外层业务检查。`node runners/e01/browser.cjs /path/to/candidate` 使用现有 Playwright、Chrome 和 Python 做本地真实网页检查。前端路径无法定位时须先核对用户可见界面，再归因。外层独立审查记录另外保存；自然研发过程中是否自行审查由被测 Agent 决定。
