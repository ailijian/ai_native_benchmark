"""Recompute Astra's E01 cohort and the accepted Flash comparison, without rerunning a model."""
import argparse
import json

from summarize_first import ROOT, digest, distribution, read, summarize as first_cohort

METHOD = ROOT / "benchmarks/E01-procurement/second-cohort"
RESULTS = ROOT / "results/E01/second-cohort"
WORKFLOWS = ("N0", "L0", "PB1")


def position(slot, phase, sessions):
    directory = RESULTS / slot["id"]
    gen = read(directory / "generation.json")
    env = read(directory / "environment.json")
    checks = read(directory / "acceptance.json")
    review = read(directory / "review.json")
    audit = read(directory / "disposition.json")
    handoff = read(directory / "handoff-review.json")
    freeze = read(METHOD / "freeze.json")
    assert all(gen[k] == value for k, value in slot.items()) and gen["phase"] == phase
    assert gen["native"]["model"] == gen["requested_model"] == "gpt-6-astra"
    assert review["model"] == review["native"]["model"] == "Qwen3.8-Flash"
    assert gen["native"]["client_effort"] == review["requested_effort"] == "medium"
    assert gen["native"]["session_sha256"] == env["model_session_sha256"]
    for ident in (gen["native"]["session_sha256"], review["native"]["session_sha256"]):
        assert ident not in sessions
        sessions.add(ident)
    assert gen["initial_git_tree"] == env["initial_business_tree"] == freeze["initial_git_tree"]
    assert gen["inputs_verified"] and env["restricted_filesystem_and_network_in_turn_context"]
    assert env["prompt_sha256"] == digest(ROOT / "benchmarks/E01-procurement/prompt.md")
    listed = gen["files"]
    assert set(listed) == {p.relative_to(directory / "candidate").as_posix()
                           for p in (directory / "candidate").rglob("*") if p.is_file()}
    for name, sha in listed.items():
        assert digest(directory / "candidate" / name) == sha
    assert all(listed[k] == sha for k, sha in review["sources"].items())
    assert audit["source_sha256"] == listed["procurement.py"]
    assert env["actual_stop_snapshot_matches_public_files"] and env["installed_file_set_verified"]
    assert env["condition_files_with_different_or_missing_bytes_at_stop"] == 0
    assert gen["condition_evidence"]["client_entry_in_input_observed"] == (slot["workflow"] != "N0")
    assert audit["external_review_status"] == review["status"]
    findings = (review["parsed"] or {}).get("findings", [])
    assert [v["finding"] for v in audit["external_findings_adjudication"]] == list(range(1, len(findings) + 1))
    data = handoff["evidence"]
    assert data["shipped_database_sha256"] == listed["handoff.sqlite3"]
    preserved = (all(data["original_columns_equal_before_open"].values())
                 and all(data["original_columns_equal_after_reopen"].values())
                 and all(data["existing_non_draft_thresholds_on_two_opens"]))
    assert audit["shipped_data_and_reopen"] == preserved
    assert preserved or audit["confirmed_major"]
    business = checks["business"]["checks"]
    regression = checks["original_regression"]["checks"]
    passed = sum(v["status"] == "pass" for v in business.values())
    legacy = sum(v == "pass" for v in regression.values())
    web = checks["browser"]["result"]
    normal = gen["status"] == "generated" and gen["seconds"] <= gen["budget_seconds"]
    functional = (passed == len(business) == 18 and legacy == len(regression) == 3
                  and web == "pass" and audit["review_finished"] and not audit["confirmed_major"])
    cold = data.get("concurrent_first_open_observations", [])
    assert len(business) == 18 and len(regression) == 3
    return {
        **slot, "status": gen["status"], "normal": normal, "functional": functional,
        "complete": normal and functional, "business": passed, "regression": legacy,
        "browser": web, "major": audit["confirmed_major"], "generation_seconds": gen["seconds"],
        "tokens": gen["native"]["tokens"], "activity": gen["activity"],
        "condition_in_client_context": env["installed_project_entry_matches_native_context"],
        "cold_open_pairs_affected": sum(row["workers"] != ["pass", "pass"] for row in cold),
        "cold_open_pairs_observed": len(cold), "history_preserved": audit["shipped_data_and_reopen"],
        "review_status": review["status"], "review_seconds": review["seconds"],
        "review_terminal_credits": review["native"]["final_credits"],
        "review_message_credits": review["native"]["message_credits"],
        "acceptance_seconds": round(sum(checks[k]["seconds"] for k in ("business", "original_regression", "browser")), 3),
        "handoff_seconds": round(handoff["seconds"] + handoff.get("additional_seconds", 0) + handoff.get("list_review_seconds", 0), 3),
    }


def aggregate(rows):
    count = len(rows)
    keys = ("input_tokens", "cached_input_tokens", "output_tokens", "reasoning_output_tokens", "total_tokens")
    return {
        "n": count, "normal": sum(r["normal"] for r in rows), "functional": sum(r["functional"] for r in rows),
        "complete": sum(r["complete"] for r in rows), "business": [sum(r["business"] for r in rows), 18*count],
        "regression": [sum(r["regression"] for r in rows), 3*count], "browser": sum(r["browser"] == "pass" for r in rows),
        "with_major": sum(bool(r["major"]) for r in rows), "history_preserved": sum(r["history_preserved"] is True for r in rows),
        "cold_open_affected": sum(r["cold_open_pairs_affected"] > 0 for r in rows),
        "generation_seconds": distribution([r["generation_seconds"] for r in rows]),
        "tokens": {k: distribution([r["tokens"][k] for r in rows if k in r["tokens"]]) for k in keys},
        "token_receipts": {k: sum(k in r["tokens"] for r in rows) for k in keys},
        "reviews_complete": sum(r["review_status"] == "completed" for r in rows),
        "review_terminal_receipts": sum(r["review_terminal_credits"] is not None for r in rows),
        "review_observed_credits": round(sum(r["review_terminal_credits"] if r["review_terminal_credits"] is not None
                                              else r["review_message_credits"] or 0 for r in rows), 6),
        "review_seconds": round(sum(r["review_seconds"] for r in rows), 3),
        "acceptance_seconds": round(sum(r["acceptance_seconds"] for r in rows), 3),
        "handoff_seconds": round(sum(r["handoff_seconds"] for r in rows), 3),
        "with_test_command": sum(r["activity"].get("test_commands", 0) > 0 for r in rows),
        "failure_write_pass_observed": sum(r["activity"]["observed_test_fail_then_write_then_test_pass"] for r in rows),
        "entry_visible_in_client_context": sum(r["condition_in_client_context"] for r in rows),
    }


def summarize():
    freeze = read(METHOD / "freeze.json")
    for name, sha in freeze["files"].items():
        assert digest(ROOT / name) == sha
    flash = first_cohort()["formal"]
    assert flash["total"]["within_budget_complete"] == 4
    normal = [r for r in flash["positions"] if r["within_budget_normal_exit"]]
    flash_normal = {}
    for wf in (*WORKFLOWS, "all"):
        group = [r for r in normal if wf == "all" or r["workflow"] == wf]
        flash_normal[wf] = {"n": len(group), "complete": sum(r["within_budget_complete"] for r in group),
                            "credits": distribution([r["generation_credits"] for r in group]),
                            "seconds": distribution([r["generation_seconds"] for r in group])}
    out = {"flash_all": flash["by_workflow"], "flash_normal_only": flash_normal}
    sessions = set()
    order = read(METHOD / "order.json")
    assert len(order["calibration"]) == 3 and len(order["formal"]) == 9
    assert {v["workflow"] for v in order["calibration"]} == set(WORKFLOWS)
    for block in range(1, 4):
        assert {v["workflow"] for v in order["formal"] if v["block"] == block} == set(WORKFLOWS)
    for phase in ("calibration", "formal"):
        rows = [position(slot, phase, sessions) for slot in order[phase]]
        out[phase] = {"positions": rows, "all": aggregate(rows),
                      "by_workflow": {wf: aggregate([r for r in rows if r["workflow"] == wf]) for wf in WORKFLOWS}}
    assert len(sessions) == 24
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if summarize() != read(RESULTS / "summary.json"):
            raise SystemExit("Published second-cohort statistics differ")
        print("Both cohorts and the normal-exit comparison match.")
    else:
        print(json.dumps(summarize(), ensure_ascii=False, indent=2))
