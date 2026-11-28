"""Run one isolated, budgeted native judgment using the installed D01 transport."""
import argparse
import importlib.util
import json
import os
import sys
from pathlib import Path

from packet11 import ROOT, prepare
from scoring import CLIENT, MODELS, parse_answer, score, verify_native

sys.path.insert(0, str(ROOT / "runners"))
from evaluate_v11 import evaluate_once, write_json

CANDIDATES = {"Astra": "C-H", "Terra": "C-T"}


def load_bridge(path):
    sys.path.insert(0, str(path.resolve().parent))
    spec = importlib.util.spec_from_file_location("d01_native_transport", path.resolve())
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.normalize = score
    return module


def run_one(transport, source, alias, judge, state, purpose, repetition=0):
    meta, request, files, protocol = prepare(source, alias)
    meta.update(purpose=purpose, repeat=repetition)
    candidate = CANDIDATES[judge]
    spec = dict(model=MODELS[judge], cli=CLIENT, effort="medium", limit_seconds=200)
    if transport.spec(candidate) != spec:
        raise ValueError("transport configuration mismatch")

    def recover(key):
        result = transport.receipt(meta, candidate, key)
        if result is None:
            return None
        unit = transport.base / "units" / ("d01-rate-" + key)
        answers = [e["item"]["text"] for e in transport.read_events(unit)
                   if e.get("item", {}).get("type") == "agent_message"]
        result["final_answer"] = answers[-1] if answers else None
        if result["status"] == "scored":
            try:
                verify_native(result, judge, meta)
                result["score"] = score(parse_answer(result["final_answer"]), alias)
            except ValueError:
                result.pop("score", None)
                result["status"] = "unusable_response"
        result.pop("original_dimension_format", None)
        return result

    def submit(key):
        transport.run("d01-rate-" + key, candidate, "N0", request.encode(), files, False, 200)
        return recover(key)

    row = evaluate_once(state, meta, protocol, spec, submit, recover, validate=score)
    return {**meta, **row}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--transport", type=Path, required=True, help="installed D01 score.py transport")
    p.add_argument("--input", type=Path, required=True, help="browser directory or anonymous bundle JSON")
    p.add_argument("--alias", required=True)
    p.add_argument("--judge", choices=CANDIDATES, required=True)
    p.add_argument("--state", type=Path, required=True, help="durable private checkpoint directory")
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    source, state, output = (v.resolve() for v in (args.input, args.state, args.output))
    os.chdir(ROOT)
    bridge = load_bridge(args.transport)
    result = run_one(bridge, source, args.alias, args.judge, state, "blind-rating")
    write_json(output, result)
    print(result["status"])


if __name__ == "__main__":
    main()
