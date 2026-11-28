"""Offline migration replay; source judgments and original statuses remain archived."""
import copy
import json
from pathlib import Path

from packet11 import ROOT, sha
from scoring import pair, parse_answer, score, verify_native


def replay():
    rows = []
    for p in sorted((ROOT/"results/D01/v1/judging").glob("*/*/*.json")):
        r = json.loads(p.read_text())
        judge = {"C-H": "Astra", "C-T": "Terra"}[p.name[:3]]
        verify_native(r, judge, r)
        raw = parse_answer(r["final_answer"])
        s = score(raw, r["alias"])
        rows.append(dict(source=str(p.relative_to(ROOT)), source_sha256=sha(p.read_bytes()),
                         prior_status=r["status"], alias=r["alias"], original_total=raw.get("total"),
                         calculated_total=s["total"], scores=s["scores"]))
    assert len(rows) == 24
    mismatches = [r for r in rows if r["original_total"] != r["calculated_total"]]
    assert len(mismatches) == 1
    assert mismatches[0]["source"].endswith("qualification/cal-004/C-T-0.json")
    assert (mismatches[0]["original_total"], mismatches[0]["calculated_total"]) == (85, 90)
    sample = dict(alias="a", scores=[0, 5, 10, 15, 20], evidence=["依据"]*5)
    rejected = []
    for label, key, value in (
        ("wrong alias", "alias", "b"), ("missing scores", "scores", None),
        ("invalid level", "scores", [0,5,11,15,20]), ("boolean level", "scores", [False,5,10,15,20]),
        ("null level", "scores", [None,5,10,15,20]), ("missing dimension", "scores", [0,5,10,15]),
        ("missing evidence", "evidence", None), ("blank evidence", "evidence", ["依据"]*4+[" "]),
    ):
        candidate = copy.deepcopy(sample)
        if value is None: candidate.pop(key)
        else: candidate[key] = value
        try: score(candidate, "a")
        except ValueError: rejected.append(label)
        else: raise AssertionError(label)
    try: parse_answer('{"alias":"a","alias":"b"}')
    except ValueError: rejected.append("duplicate JSON key")
    else: raise AssertionError("duplicate key")
    for key, value in (("client_model","other"),("client_effort","low"),("client_cli","other"),
                       ("session_sha256",""),("attachment_sha256",[]),("request_sha256","bad"),
                       ("seconds",201),("tool_calls",1)):
        candidate = {**r, key:value}
        try: verify_native(candidate, judge, r)
        except ValueError: rejected.append(key)
        else: raise AssertionError(key)
    other = {**sample, "scores": [10,5,10,15,20], "total": 999}
    assert score(other, "a")["total"] == 60 and other["total"] == 999
    assert pair(sample, other) == dict(dimension_means=[5,5,10,15,20], total_mean=55,
        dimension_differences_at_least_10=[1], total_difference_over_15=False)
    assert pair(sample, None) is None
    return dict(historical_receipts=rows, rejected_inputs=rejected, mean_checks="pass")


if __name__ == "__main__":
    print(json.dumps(replay(), ensure_ascii=False, indent=2))
