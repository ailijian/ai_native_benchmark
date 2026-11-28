"""V01/1.1 score validation and a resumable file-backed evaluation checkpoint."""
import fcntl
import hashlib
import json
import os
import tempfile
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()


def write_json(path, value):
    path = Path(path)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            json.dump(value, out, ensure_ascii=False, indent=2, allow_nan=False)
            out.write("\n")
            out.flush()
            os.fsync(out.fileno())
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def validate_score(raw, alias):
    fields = {"alias", "scores", "evidence", "task_score", "design_score", "total",
              "theme", "theme_evidence", "facts", "uncertainty"}
    if set(raw) != fields or raw["alias"] != alias:
        raise ValueError("invalid fields or anonymous ID")
    scores = raw["scores"]
    if not isinstance(scores, list) or len(scores) != 5 or any(
            type(s) is not int or s not in (0, 5, 10, 15, 20) for s in scores):
        raise ValueError("invalid score levels")
    sums = (sum(scores[:3]), sum(scores[3:]), sum(scores))
    for key, expected in zip(("task_score", "design_score", "total"), sums):
        if type(raw[key]) is not int or raw[key] != expected:
            raise ValueError("inconsistent subtotals or total")
    if not isinstance(raw["evidence"], list) or len(raw["evidence"]) != 5:
        raise ValueError("missing dimension evidence")
    if not all(isinstance(s, str) and s.strip() for s in
               [*raw["evidence"], raw["theme_evidence"], raw["uncertainty"]]):
        raise ValueError("missing evidence")
    if raw["theme"] not in ("yes", "no", "uncertain"):
        raise ValueError("invalid theme")
    facts = raw["facts"]
    if set(facts) != {"bird", "bicycle", "complete_wheels", "foot_pedal", "wing_handle"}:
        raise ValueError("invalid observations")
    if any(facts[k] not in ("present", "absent", "uncertain") for k in ("bird", "bicycle")):
        raise ValueError("invalid object observation")
    wheels = facts["complete_wheels"]
    if wheels is not None and (type(wheels) is not int or wheels < 0):
        raise ValueError("invalid wheel count")
    if any(facts[k] not in ("visible", "inferred", "absent", "uncertain")
           for k in ("foot_pedal", "wing_handle")):
        raise ValueError("invalid contact observation")
    return raw


def verify_inputs(root, plan):
    for name, expected in plan["files"].items():
        if digest((root/name).read_bytes()) != expected:
            raise ValueError("frozen input changed: " + name)
    encoded = json.dumps(plan["files"], sort_keys=True).encode()
    if digest(encoded) != plan["protocol_sha256"]:
        raise ValueError("protocol fingerprint mismatch")
    aliases = set()
    for job in plan["calibration"] + plan["formal"]:
        if job["alias"] in aliases or digest((root/job["image"]).read_bytes()) != job["image_sha256"]:
            raise ValueError("duplicate alias or wrong image: " + job["item"])
        aliases.add(job["alias"])


def identity(job, protocol, judge):
    # Only predeclared calibration repeats receive a different repetition index.
    return digest(canonical([protocol, judge, job["image_sha256"], job["purpose"], job["repeat"]]))


TERMINAL_STATUSES = {"scored", "unusable_response", "service_denied",
                     "budget_exceeded", "infrastructure_failure", "identity_mismatch"}


def evaluate_once(directory, job, protocol, judge, submit, recover, *, validate=validate_score):
    """submit(key) executes once. recover(key) reads a durable receipt without a model request.

    The caller checks service access before dispatch. A lost, uncertain submission
    stays in_progress and is never submitted implicitly a second time.
    """
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    key = identity(job, protocol, judge)
    path = directory/(key+".json")
    with (directory/(key+".lock")).open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        old = json.loads(path.read_text()) if path.exists() else None
        binding = {"key": key, "alias": job["alias"], "judge": judge, "protocol": protocol,
                   "image_sha256": job["image_sha256"]}
        entry = {**binding, "status": "in_progress"}
        if old is not None:
            if any(old.get(k) != v for k, v in binding.items()):
                raise ValueError("existing checkpoint belongs to another request")
            if old["status"] in TERMINAL_STATUSES:
                if old["status"] == "scored":
                    validate(old["score"], job["alias"])
                return old
            if old["status"] != "in_progress":
                raise ValueError("invalid checkpoint state")
            result = recover(key)
            if result is None:
                return old
        else:
            write_json(path, entry)
            result = submit(key)
        if result["status"] == "scored":
            validate(result["score"], job["alias"])
        if result["status"] not in TERMINAL_STATUSES:
            raise ValueError("invalid attempt status")
        if set(entry).intersection(result) - {"status"}:
            raise ValueError("receipt tried to change request identity")
        entry.update(result)
        write_json(path, entry)
        return entry
