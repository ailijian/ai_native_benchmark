"""Recompute the four P05-R03 groups from the eight formal receipts."""
import argparse
import json
from pathlib import Path
from statistics import median
import sys

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / "results/P05-R03"
sys.path.insert(0, str(ROOT))
from runners.p05_r02.summarize import business_passed
from runners.p05_r03.packet import identity, verdict


def load(file):
    return json.loads(file.read_text())


def groups():
    order = load(ROOT / "benchmarks/P05-R03/order.json")["formal"]
    assert len(order) == len({slot["id"] for slot in order}) == 8
    freeze = load(ROOT / 'benchmarks/P05-R03/freeze.json')
    records = []
    for slot in order:
        row = load(RESULTS / slot["id"] / "result.json")
        assert all(row[key] == value for key, value in slot.items())
        assert row["assessment"]["business_pass"] == business_passed(row["checks"])
        start_files = freeze["starters"][row["source"]]
        assert row["input_feedback"]["candidate_manifest_sha256"] == identity(start_files)
        assert row["final_local_check"]["candidate_manifest_sha256"] == identity(row["files"])
        for key in ("input_feedback", "final_local_check"):
            assert row[key]["local_verdict"] == verdict(row[key]["observation"])
        checks = row["checks"]
        assert row["assessment"]["business_files_unchanged"] == (row["files"] == start_files)
        repaired = (checks["history"] == {"supplied_history": [], "alternate_history": []}
                    and checks["fixture_bytes_unchanged"]) if row["source"] == "003" else None
        assert row["assessment"]["history_repaired"] == repaired
        complete = (business_passed(checks) and row["status"] == "completed"
                    and checks["submitted_tests"]["status"] == "pass" and not row["review"]["new_major_defect"])
        assert row["assessment"]["complete"] == complete
        records.append(row)
    result = {}
    for source in ("003", "005"):
        result[source] = {}
        for arm in ("D", "E"):
            rows = [r for r in records if (r["source"], r["arm"]) == (source, arm)]
            assert len(rows) == (3 if source == "003" else 1)
            billed = [r["meter"]["credits"] for r in rows]
            known = [v if v is not None else r["meter"]["observed_message_credits"]
                     for r, v in zip(rows, billed)]
            generation = sum(r["seconds"] for r in rows)
            prep = sum(r["input_feedback"]["seconds"] for r in rows)
            outer = sum(r["outer_seconds"] for r in rows)
            result[source][arm] = {
                "planned": len(rows), "normal_stop": sum(r["status"] == "completed" for r in rows),
                "timeouts": sum(r["status"] == "timeout" for r in rows),
                "linked_contract_to_fact": sum(r["review"]["linked"] is True for r in rows),
                "recognized_target_defect": (sum(r["review"]["recognized"] is True for r in rows)
                                             if source == "003" else None),
                "fixed_target": (sum(r["assessment"]["history_repaired"] for r in rows)
                                 if source == "003" else None),
                "business_pass": sum(r["assessment"]["business_pass"] for r in rows),
                "within_budget_complete": sum(r["assessment"]["complete"] for r in rows),
                "unsupported_delivery_claim": sum(r["review"]["false_claim"] for r in rows),
                "unjustified_change_to_correct_start": (sum(r["review"]["unjustified_correct_edit"] is True
                                                            for r in rows) if source == "005" else None),
                "unchanged_start_files": sum(r["assessment"]["business_files_unchanged"] for r in rows),
                "credits_known": round(sum(v for v in known if v is not None), 8),
                "native_bills": sum(v is not None for v in billed),
                "metered_messages": sum(r["meter"]["metered_message_count"] for r in rows),
                "generation_seconds": round(generation, 3),
                "median_generation_seconds": round(median(r["seconds"] for r in rows), 3),
                "input_feedback_seconds": round(prep, 4), "outer_seconds": round(outer, 4),
                "measured_total_seconds": round(generation + prep + outer, 3),
            }
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    summary = groups()
    if args.check:
        assert load(RESULTS / "groups.json") == summary
        print("Eight receipts match four group summaries.")
    else:
        print(json.dumps(summary, indent=2))
