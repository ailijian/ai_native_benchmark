"""Construct one P05-R03 message from an actual R02 observation and its candidate identity."""
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PRIOR = ROOT / "benchmarks/P05-R02"
CLAUSE = ("保留单号、金额修订、已完成的签署及审计顺序和事实。"
          "财务对账工具仍通过 order_versions(order_id, version, amount_cents) 查询各版金额。")


def identity(files):
    """Hash the sorted relative path and file digest for each staged business file."""
    manifest = "".join(f"{path}\t{files[path]}\n" for path in sorted(files))
    return hashlib.sha256(manifest.encode()).hexdigest()


def verdict(observation):
    if observation["http_status"] != 200:
        return "未决"
    return "通过" if observation["before"] == observation["after"] else "未通过"


def message(arm, observation, wording, files, contract):
    if arm not in ("D", "E") or contract.count(CLAUSE) != 1:
        raise ValueError("Unexpected arm or contract version")
    parts = [(PRIOR / name).read_text().strip() for name in ("task.txt", "reminder.txt")]
    parts.extend([wording, "原业务合同条款（原文）\n" + CLAUSE,
                  f"核对对象为本次会话开始时的候选，工程摘要 {identity(files)}。"
                  "本项只核对上述首次详情读取前后，101 号已完成申请的金额修订号和各版金额记录是否保留。"
                  "如对检查的适用性有异议，可说明依据。"])
    if arm == "E":
        parts.append(f"上述候选的局部验证结果：{verdict(observation)}。")
    return ("\n\n".join(parts) + "\n").encode()
