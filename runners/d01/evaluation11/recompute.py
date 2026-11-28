"""Rebuild the calibration decision, or score/pair independently supplied blind receipts."""
import argparse
import json
from pathlib import Path
from datetime import datetime

from offline import replay
from packet11 import ROOT, prepare, sha
from scoring import CLIENT, MODELS, pair, parse_answer, score, verify_native

OUTPUT = ROOT / "results/D01/evaluation-v1.1"
FREEZE = ROOT / "judges/D01/v1.1/freeze.json"
COMMON = {"five_grounded_reasons", "objective_facts_respected"}
REQUIRED = {
    "cal-002": {"retained_after_reopen"}, "control-save": {"lost_after_reopen"},
    "control-burden": {"added_confirmations", "effect_on_task"},
    "cal-004": {"wrong_arrow_result", "working_month_selector"},
    "cal-006": {"phone_page_overflow", "goal_still_reachable"},
}


def read(path):
    return json.loads(path.read_text())


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def checked(row, judge, meta, protocol):
    expected = dict(model=MODELS[judge], cli=CLIENT, effort="medium", limit_seconds=200)
    require(row.get("judge") == expected and row.get("protocol") == protocol, "wrong judge/protocol")
    require(all(row.get(k) == v for k, v in meta.items()), "wrong blind packet")
    verify_native(row, judge, meta)
    rebuilt = score(parse_answer(row["final_answer"]), meta["alias"])
    require(row.get("score") == rebuilt, "stored score differs from original answer")
    return rebuilt


def semantic_checks(review, item, row):
    checks = review["checks"]
    require(set(checks) == COMMON | REQUIRED[item], "semantic checklist mismatch")
    require(review["answer_sha256"] == sha(row["final_answer"].encode()), "wrong reviewed answer")
    for key, check in checks.items():
        require(type(check["passed"]) is bool and bool(check["reason"].strip()), "missing adjudication")
        refs = check["references"]
        require(bool(refs), "missing textual evidence")
        for ref in refs:
            i, quote = ref["dimension"], ref["quote"]
            require(type(i) is int and 1 <= i <= 5 and isinstance(quote, str)
                    and bool(quote.strip()) and quote in row["score"]["evidence"][i-1], "invalid quote")
        if key == "five_grounded_reasons":
            require({ref["dimension"] for ref in refs} == set(range(1, 6)), "missing dimension reference")
    return all(c["passed"] for c in checks.values())


def report():
    freeze = read(FREEZE)
    require(all(sha((ROOT / f).read_bytes()) == h for f, h in freeze["files"].items()),
            "frozen protocol changed")
    require(replay() == read(OUTPUT/"offline.json"), "historical replay differs")
    schedule = freeze["ordered_packets"]
    require(len(schedule) == 6 and len({p["alias"] for p in schedule}) == 6, "invalid qualification schedule")
    baseline = next(p for p in schedule if p["item"] == "cal-002" and p["repeat"] == 0)
    duplicate = next(p for p in schedule if p["item"] == "cal-002" and p["repeat"] == 1)
    compare_request = lambda p: prepare(ROOT/"results/D01/v1"/p["item"]/"browser", "0000000000000000")[1]
    require(baseline["image_sha256"] == duplicate["image_sha256"] and
            baseline["screens"] == duplicate["screens"] and compare_request(baseline) == compare_request(duplicate),
            "different baseline/repeat evidence")
    reviews = read(OUTPUT/"semantic-review.json")
    judges, comparisons, all_sessions = {}, {}, set()
    by_position = {p["position"]: {} for p in schedule}
    paths = {str(p["position"]) + "-" + judge + ".json" for p in schedule for judge in MODELS}
    require({p.name for p in (OUTPUT/"receipts").glob("*.json")} == paths, "unexpected or missing receipt")
    for judge in MODELS:
        scores, statuses, interpretations = {}, {}, []
        previous_end = datetime.fromisoformat(freeze["frozen_at"])
        for p in schedule:
            pos, item = p["position"], p["item"]
            row = read(OUTPUT/"receipts"/(str(pos)+"-"+judge+".json"))
            require((row["position"],row["item"],row["repeat"],row["judge_name"]) ==
                    (pos,item,p["repeat"],judge), "wrong slot")
            meta, _, _, protocol = prepare(ROOT/"results/D01/v1"/item/"browser", p["alias"])
            require(all(p.get(k) == v for k, v in meta.items()) and
                    protocol == freeze["request_protocol_sha256"], "frozen packet mismatch")
            statuses[str(pos)] = row["status"]
            if row["status"] != "scored":
                continue
            start, end = (datetime.fromisoformat(row[k]) for k in ("started", "ended"))
            require(previous_end <= start < end, "overlap, wrong order, or submission before freeze")
            previous_end = end
            val = checked(row, judge, meta, protocol)
            sid = row["session_sha256"]
            require(sid not in all_sessions, "judge session reused")
            all_sessions.add(sid)
            scores[(item, p["repeat"])] = val
            by_position[pos][judge] = val
            interpretations.append(semantic_checks(reviews[judge][str(pos)], item, row))
        original, repeat, burden = [scores.get(k) for k in (("cal-002",0),("cal-002",1),("control-burden",0))]
        deltas = [abs(a-b) for a,b in zip(original["scores"],repeat["scores"])] if original and repeat else None
        total_delta = abs(original["total"]-repeat["total"]) if original and repeat else None
        inter = [original["scores"][2], burden["scores"][2]] if original and burden else None
        judges[judge] = dict(statuses=statuses, six_usable=len(scores)==6,
            semantics_pass=len(interpretations)==6 and all(interpretations),
            interaction_original_and_burden=inter, interaction_decreased=bool(inter and inter[1]<inter[0]),
            repeat_dimension_absolute_differences=deltas, repeat_total_absolute_difference=total_delta,
            repeat_within_limits=deltas is not None and max(deltas)<=5 and total_delta<=10)
        judges[judge]["qualified"] = all(judges[judge][k] for k in
            ("six_usable", "semantics_pass", "interaction_decreased", "repeat_within_limits"))
    for pos, values in by_position.items():
        comparisons[str(pos)] = pair(values.get("Astra"), values.get("Terra"))
    return dict(freeze_sha256=sha(FREEZE.read_bytes()), unique_usable_sessions=len(all_sessions),
                judges=judges, calibration_pairs=comparisons,
                G2="passed" if all(j["qualified"] for j in judges.values()) else "not_passed")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="command", required=True)
    sub.add_parser("qualification")
    single = sub.add_parser("score")
    single.add_argument("--answer", required=True, type=Path, help="raw JSON judge reply")
    single.add_argument("--alias", required=True)
    both = sub.add_parser("pair")
    both.add_argument("--input", type=Path, required=True)
    both.add_argument("--alias", required=True)
    for judge in MODELS:
        both.add_argument("--"+judge.lower(), type=Path)
    args = p.parse_args()
    if args.command == "qualification":
        result = report()
    elif args.command == "score":
        result = score(parse_answer(args.answer.read_text()), args.alias)
    else:
        meta, _, _, protocol = prepare(args.input, args.alias)
        values, statuses, sessions = {}, {}, set()
        for judge in MODELS:
            path = getattr(args, judge.lower())
            if path is None:
                statuses[judge] = "missing"
                continue
            row = read(path)
            require(row.get("alias") == args.alias, "wrong anonymous receipt")
            statuses[judge] = row["status"]
            if row["status"] == "scored":
                values[judge] = checked(row, judge, meta, protocol)
                require(row["session_sha256"] not in sessions, "duplicate judge session")
                sessions.add(row["session_sha256"])
        result = dict(statuses=statuses, scores=values, pair=pair(values.get("Astra"), values.get("Terra")))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
