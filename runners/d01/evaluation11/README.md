# D01 Evaluation 1.1

Python 3.9+。在仓库根运行以下命令。资格复算使用内置标准库及仓库内的历史材料，可离线运行。

```sh
python3 runners/d01/evaluation11/recompute.py qualification
python3 runners/d01/evaluation11/offline.py
python3 runners/d01/evaluation11/recompute.py score --answer raw-answer.json --alias 0123456789abcdef
```

`qualification` 逐一重建冻结的真实输入、验证原始判词和原生回执、检查十二个独立会话、定位语义复核摘录、重算重复分差与受控对照。输出与 [decision.json](../../../results/D01/evaluation-v1.1/decision.json) 对照。对一句评语是否正确识别任务缺陷的解释，保存在 [semantic-review.json](../../../results/D01/evaluation-v1.1/semantic-review.json)，可沿其维度和原文摘录追溯。程序核验摘录和数值，读者可另行核查语义。

## 任意匿名材料的同协议评分

`packet11.prepare(source, alias)` 接收既有 D01 浏览器回执目录（内含 desktop.json、mobile.json 及其图片），也接受自足的盲包 JSON。为每件作品建立一个 16 位小写十六进制随机编号。一个盲包同时提供适用的桌面与窄屏状态、业务数据与操作回执。材料制作者须核查画面和文字中的身份线索。浏览器任务为用户操作，取证与建立状态另行标注。失去某状态须写入 missing。一个最小结构示例如下。

```json
{
  "screens": [{"label": "desktop overview", "file": "01.png", "sha256": "<PNG字节的SHA-256>"}],
  "missing": ["mobile overview"],
  "observations": [{"screen": "desktop", "requirements": {"R01": "pass"}, "events": [{"purpose": "task", "action": "read", "detail": "月总额的实测回执"}]}]
}
```

图片置于盲包同目录或其子目录。按 screens 顺序送评。上例展示字段，实际请求应使用该作品全部可用的相关证据。prepare 返回元数据、完整请求、图片路径列表和协议指纹。元数据内含图像顺序、请求及证据指纹。已安装的隔离原生评分传输可调用一次以下入口，签发回执。每位裁判使用自己的原生会话，共用同件包与编号。

```sh
python3 runners/d01/evaluation11/native.py --transport "$D01_TRANSPORT" \
  --input "$BLIND_PACKET" --alias 0123456789abcdef --judge Astra \
  --state "$RATING_STATE" --output "$OUTPUT_DIR/astra.json"
python3 runners/d01/evaluation11/native.py --transport "$D01_TRANSPORT" \
  --input "$BLIND_PACKET" --alias 0123456789abcdef --judge Terra \
  --state "$RATING_STATE" --output "$OUTPUT_DIR/terra.json"
python3 runners/d01/evaluation11/recompute.py pair --input "$BLIND_PACKET" \
  --alias 0123456789abcdef --astra "$OUTPUT_DIR/astra.json" --terra "$OUTPUT_DIR/terra.json"
```

D01_TRANSPORT 指向已安装的 D01 原生 score.py 的绝对路径。输出目录需存在。每件作品固定使用同一持久检查点目录；对证据字节相同但属于不同独立作品的样本，通过 Python 接口为每件作品分配固定唯一的 purpose。该接口为 `native.run_one(transport, source, alias, judge, state, purpose, repetition=0)`，其中 transport 由 `native.load_bridge(path)` 加载，source 和 state 为 Path。资格的重复编号已经在冻结表内声明。已启动且结果未明的请求保留 in_progress。原评分传输另需本地安装及服务访问；资格与评分复算可以完全离线。

`scoring.score(raw, alias)` 仅按 alias、scores、evidence 校验和重算。额外 total 保留在原始 final_answer。五维次序见[协议](../../../judges/D01/v1.1/protocol.md)。`pair` 命令从两份原始回复重建分项，核对身份、材料和会话独立性，输出分项均值及总分均值；单方缺失时只保留独立结果与状态。
