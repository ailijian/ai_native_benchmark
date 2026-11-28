"""Build the same blind request from a D01 browser directory or an anonymous bundle."""
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
JUDGES = ROOT / "judges/D01"
BENCH = ROOT / "benchmarks/D01-ledger"
TEMPLATE = JUDGES / "v1.1/request.txt"
STATES = {"desktop": ("overview", "categories", "history", "edit", "reopen"),
          "mobile": ("overview", "entry", "history", "edit", "members", "error", "gate")}
FIELDS = ("screen", "requirements", "results", "events", "actions", "layouts", "feedback")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def checked_image(base, shot):
    path = (base / shot["file"]).resolve()
    if not path.is_relative_to(base.resolve()):
        raise ValueError("image outside bundle")
    data = path.read_bytes()
    if not data.startswith(b"\x89PNG\r\n\x1a\n") or sha(data) != shot["sha256"]:
        raise ValueError("PNG or attachment digest mismatch")
    return path


def browser_bundle(base):
    screens, missing, observations = [], [], []
    for view, names in STATES.items():
        receipt = json.loads((base / (view + ".json")).read_text())
        if receipt["screen"] != view:
            raise ValueError("viewport mismatch")
        observations.append({k: receipt[k] for k in FIELDS})
        shots = {s["label"]: s for s in receipt["screenshots"]}
        for name in ("initial-blocked", *names):
            shot = shots.get(name) or (shots.get("T07-stopped") if name == "reopen" else None)
            if shot:
                screens.append({**shot, "label": view + " " + shot["label"]})
            elif name not in ("initial-blocked", "gate"):
                missing.append(view + " " + name)
    return dict(screens=screens, missing=missing, observations=observations)


def prepare(source, alias):
    if not re.fullmatch("[0-9a-f]{16}", alias):
        raise ValueError("use a random 16-character lowercase hexadecimal alias")
    base = source if source.is_dir() else source.parent
    bundle = browser_bundle(base) if source.is_dir() else json.loads(source.read_text())
    files = [checked_image(base, s) for s in bundle["screens"]]
    records = bundle["observations"]
    if not files or not isinstance(records, list) or not records or not all(isinstance(v, dict) for v in records):
        raise ValueError("screens and operation evidence required")
    labels = [s["label"] for s in bundle["screens"]]
    missing = bundle["missing"]
    if not all(isinstance(s, str) and s.strip() for s in [*labels, *missing]):
        raise ValueError("image and state labels must be text")
    events = json.dumps(records, ensure_ascii=False, separators=(",", ":"))
    evidence_text = "\n".join([events, *labels, *missing])
    if re.search(r"(?i)cal-\d{3}|control-(?:save|burden)|/Users/|(?:file|https?)://|\b(?:codex|qoder|astra|terra|workflow|N0|L0|PB1)\b", evidence_text):
        raise ValueError("identity or location in blind evidence")
    rubric = (JUDGES / "rubric.md").read_text()
    semantics = (BENCH / "v1/protocol.md").read_text().split("## 功能与交互")[1].split("## 校准与正式资格")[0].strip()
    anchors = "0 表示对应设计证据显示无法使用；5 表示存在明显阻碍。\n" + rubric[rubric.index("| 项目"):rubric.index("候选裁判均接受")].strip()
    inputs = dict(task=(BENCH/"prompt.txt").read_text(), environment=(BENCH/"environment.txt").read_text(),
                  requirements=semantics, anchors=anchors)
    template = TEMPLATE.read_text()
    request = template.format(**inputs, alias=alias, events=events, screens="、".join(labels),
                              missing="、".join(missing) or "无")
    hashes = [s["sha256"] for s in bundle["screens"]]
    meta = dict(alias=alias, screens=hashes, request_sha256=sha(request.encode()),
                image_sha256=sha(canonical([labels, hashes, missing, records])))
    return meta, request, files, sha(canonical([template, inputs]))
