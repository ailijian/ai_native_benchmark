"""Recalculate the first E01 cohort from frozen identities and separate evidence receipts."""
import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[2]
METHOD = ROOT / "benchmarks/E01-procurement/first-cohort"
RESULTS = ROOT / "results/E01/first-cohort"


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def distribution(values):
    if not values:
        return None
    return {k: round(v, 6) for k, v in {
        "total": sum(values), "mean": mean(values), "median": median(values),
        "min": min(values), "max": max(values),
    }.items()}


def position(slot, phase, identities):
    directory = RESULTS / slot["id"]
    if not (directory / "generation.json").exists():
        return {**slot, "phase": phase, "status": "not_started"}
    gen = read(directory / "generation.json")
    accept = read(directory / "acceptance.json")
    review = read(directory / "review.json")
    verdict = read(directory / "disposition.json")
    handoff = read(directory / "handoff-review.json")
    environment = read(directory / "environment.json")
    assert environment["participant_input_manifest_matches"] and environment["public_candidate_files_match_stop_snapshot"]
    assert environment["model_session_sha256"] == gen["native"]["session_sha256"]
    assert environment["initial_business_tree"] == read(METHOD / "freeze.json")["initial_git_tree"]
    assert environment["identical_prompt_sha256"] == read(METHOD / "inputs.json")["files"]["prompt.md"]
    for k, v in slot.items():
        assert gen[k] == v, slot["id"]
    assert gen["phase"] == phase and gen["requested_model"] == gen["native"]["model"] == review["model"]
    for native in (gen["native"], review["native"]):
        identity = native["session_sha256"]
        assert identity not in identities
        identities.add(identity)
    for name, expected in gen["files"].items():
        assert digest(directory / "candidate" / name) == expected
    for name, expected in review["sources"].items():
        assert expected == gen["files"][name]
    assert verdict["source_sha256"] == gen["files"]["procurement.py"]
    if handoff.get("evidence"):
        assert handoff["evidence"]["shipped_database_sha256"] == gen["files"]["handoff.sqlite3"]
    assert len(verdict["external_findings_adjudication"]) == len((review["parsed"] or {}).get("findings", []))
    business = accept["business"]["checks"]
    original = accept["original_regression"]["checks"]
    business_pass = sum(r["status"] == "pass" for r in business.values())
    original_pass = sum(r == "pass" for r in original.values())
    normal = gen["status"] == "generated" and gen["seconds"] <= gen["budget_seconds"]
    functional = (business_pass == len(business) == 18 and original_pass == len(original) == 3
                  and accept["browser"]["result"] == "pass" and verdict["review_finished"]
                  and not verdict["confirmed_major"])
    cold = (handoff.get("evidence") or {}).get("concurrent_first_open_observations", [])
    return {
        **slot, "phase": phase, "status": gen["status"], "within_budget_normal_exit": normal,
        "business_pass": business_pass, "business_planned": 18, "regression_pass": original_pass,
        "regression_planned": 3, "browser": accept["browser"]["result"],
        "major": verdict["confirmed_major"], "functional": functional,
        "within_budget_complete": functional and normal, "generation_seconds": gen["seconds"],
        "generation_credits": gen["native"]["final_credits"],
        "generation_message_subtotal": gen["native"]["message_credits"],
        "external_review_status": review["status"], "external_review_seconds": review["seconds"],
        "external_review_credits": review["native"]["final_credits"],
        "external_review_message_subtotal": review["native"]["message_credits"],
        "objective_seconds": round(sum(accept[k]["seconds"] for k in ("business", "original_regression", "browser")), 3),
        "handoff_review_seconds": round(handoff["seconds"] + handoff.get("additional_seconds", 0), 3),
        "cold_start_pairs_with_incident": sum(r["workers"] != ["pass", "pass"] for r in cold),
        "cold_start_pairs_observed": len(cold), "activity": gen["activity"],
        "self_checks": environment["self_check_command_evidence"], "termination": environment["termination_observed"],
        "explicit_condition_content_seen": environment["condition_text_in_successful_tool_result_observed"],
    }


def totals(rows):
    launched = [r for r in rows if r["status"] != "not_started"]
    def count(field):
        return sum(bool(r[field]) for r in launched)
    return {
        "planned": len(rows), "launched": len(launched), "within_budget_normal_exit": count("within_budget_normal_exit"),
        "functional": count("functional"), "within_budget_complete": count("within_budget_complete"),
        "timeout_with_functional_candidate": sum(r["status"] == "budget_exceeded" and r["functional"] for r in launched),
        "business": [sum(r["business_pass"] for r in launched), 18 * len(launched)],
        "regression": [sum(r["regression_pass"] for r in launched), 3 * len(launched)],
        "browser_pass": sum(r["browser"] == "pass" for r in launched), "with_confirmed_major": count("major"),
        "cold_start_affected_candidates": count("cold_start_pairs_with_incident"),
        "external_review_completed": sum(r["external_review_status"] == "completed" for r in launched),
        "external_review_terminal_credit_receipts": sum(r["external_review_credits"] is not None for r in launched),
        "external_review_credits_observed": round(sum(r["external_review_credits"] if r["external_review_credits"] is not None
                                                else r["external_review_message_subtotal"] or 0 for r in launched), 6),
        "generation_terminal_credit_receipts": sum(r["generation_credits"] is not None for r in launched),
        "generation_credits_observed": round(sum(r["generation_credits"] if r["generation_credits"] is not None
                                                  else r["generation_message_subtotal"] or 0 for r in launched), 6),
        "explicit_condition_content_seen": count("explicit_condition_content_seen"),
        "test_failure_write_pass_seen": sum(r["self_checks"]["observed_failure_then_write_then_passing_run"] for r in launched),
        "test_command_seen": sum(r["activity"].get("commands_mentioning_test_execution", 0) > 0 for r in launched),
        "write_after_test_seen": sum(r["activity"]["observed_write_command_after_test_command"] for r in launched),
        **{k: distribution([r[k] for r in launched if r[k] is not None]) for k in
           ("generation_seconds", "generation_credits", "external_review_seconds", "objective_seconds", "handoff_review_seconds")},
    }


def summarize():
    freeze = read(METHOD / "freeze.json")
    for name, expected in freeze["files"].items():
        assert digest(ROOT / name) == expected, name
    order = read(METHOD / "order.json")
    identities = set()
    cohorts = {}
    for phase in ("calibration", "formal"):
        rows = [position(slot, phase, identities) for slot in order[phase]]
        cohorts[phase] = {"total": totals(rows), "by_workflow": {
            wf: totals([r for r in rows if r["workflow"] == wf]) for wf in ("N0", "L0", "PB1")}, "positions": rows}
    return cohorts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare against the published summary")
    if parser.parse_args().check:
        if summarize() != read(RESULTS / "summary.json"):
            raise SystemExit("Published summary differs")
        print("Frozen identities, receipts and both cohorts match.")
    else:
        print(json.dumps(summarize(), ensure_ascii=False, indent=2))
