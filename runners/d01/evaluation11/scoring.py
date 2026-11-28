"""Pure validation and arithmetic for D01 Evaluation 1.1."""
import json
import re

MODELS = {"Astra": "gpt-6-astra", "Terra": "gpt-5.6-terra"}
CLIENT = "0.171.0-alpha.13.2"


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key: " + key)
        result[key] = value
    return result


def parse_answer(answer):
    text = answer.strip()
    fenced = re.fullmatch(r"```(?:json)?\s*\n(.*?)\n```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    def reject_constant(value):
        raise ValueError("nonfinite JSON literal: " + value)
    return json.loads(text, object_pairs_hook=unique_keys, parse_constant=reject_constant)


def score(raw, alias):
    if not isinstance(raw, dict) or not isinstance(alias, str) or not alias or raw.get("alias") != alias:
        raise ValueError("anonymous identity mismatch")
    scores, evidence = raw.get("scores"), raw.get("evidence")
    if not isinstance(scores, list) or len(scores) != 5 or any(
        type(n) is not int or n not in (0, 5, 10, 15, 20) for n in scores
    ):
        raise ValueError("five integer score levels required")
    if not isinstance(evidence, list) or len(evidence) != 5 or any(
        not isinstance(s, str) or not s.strip() for s in evidence
    ):
        raise ValueError("five nonempty evidence strings required")
    return dict(alias=alias, scores=scores, evidence=evidence, total=sum(scores))


def pair(first, second):
    if first is None or second is None:
        return None
    a, b = (score(row, first["alias"]) for row in (first, second))
    return {
        "dimension_means": [(x+y)/2 for x, y in zip(a["scores"], b["scores"])],
        "total_mean": (a["total"] + b["total"]) / 2,
        "dimension_differences_at_least_10": [i for i, (x, y) in
            enumerate(zip(a["scores"], b["scores"]), 1) if abs(x-y) >= 10],
        "total_difference_over_15": abs(a["total"] - b["total"]) > 15,
    }


def verify_native(receipt, judge, packet):
    if judge not in MODELS or not (
        receipt.get("client_model") == MODELS[judge]
        and receipt.get("client_effort") == "medium" and receipt.get("client_cli") == CLIENT
        and type(receipt.get("tool_calls")) is int and receipt["tool_calls"] == 0
        and re.fullmatch("[0-9a-f]{64}", receipt.get("session_sha256") or "")
        and receipt.get("request_sha256") == packet["request_sha256"]
        and receipt.get("attachment_sha256") == packet["screens"]
        and isinstance(receipt.get("seconds"), (int, float)) and 0 < receipt["seconds"] <= 200
    ):
        raise ValueError("invalid native receipt binding")
