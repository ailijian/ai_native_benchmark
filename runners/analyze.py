"""Summarize all planned formal slots in native units. Run at repository root."""
import csv
import json
import statistics
import sys
from pathlib import Path

from schedule import CONDITIONS, CONFIGS, order

DIMENSIONS = ("pelican", "bicycle", "riding", "composition", "creativity")


def summarize(records):
    valid = [r for r in records if r["status"] == "valid_delivery"]
    started = [r for r in records if r["started_utc"]]
    paired = [r for r in valid if r["visual"]["paired_total"] is not None]
    totals = [r["visual"]["paired_total"] for r in paired]
    row = {"planned": len(records), "started": len(started), "valid": len(valid),
           "valid_per_planned": len(valid)/len(records), "valid_per_started": len(valid)/len(started) if started else None,
           "paired_n": len(paired), "disagreement_n": sum(r["visual"]["disagreement"] for r in paired)}
    def stats(prefix, vals):
        row[prefix+"_n"] = len(vals)
        for key, fn in (("mean", statistics.mean), ("median", statistics.median), ("min", min), ("max", max)):
            row[f"{prefix}_{key}"] = round(fn(vals), 3) if vals else None
        row[prefix+"_sd"] = round(statistics.stdev(vals), 3) if len(vals)>1 else None
    stats("score", totals)
    for i, dim in enumerate(DIMENSIONS):
        stats(dim, [r["visual"]["paired_dimensions"][i] for r in paired])
    stats("seconds", [r["elapsed_seconds"] for r in started if r["elapsed_seconds"] is not None])
    for key in ("credits", "input_tokens", "cached_input_tokens", "output_tokens"):
        stats(key, [r["usage"][key] for r in started if r["usage"].get(key) is not None])
    observed = [r["activity"]["svg_versions_observed"] for r in started
                if r["activity"].get("svg_versions_observed") is not None]
    row["version_monitor_n"] = len(observed)
    row["multiple_versions_n"] = sum(n >= 2 for n in observed)
    return row


def rows(root):
    grouped = {(c, w): [] for c in CONFIGS for w in CONDITIONS}
    for key, block, c, w in order():
        record = json.loads((root/key/"result.json").read_text())
        if (record["id"], record["block"], record["config"], record["workflow"]) != (key, block, c, w):
            raise ValueError("record does not match schedule: " + key)
        grouped[c,w].append(record)
    for (c,w), records in grouped.items():
        yield {"config": c, "workflow": w, **summarize(records)}


if __name__ == "__main__":
    data = list(rows(Path("results/V01")))
    writer = csv.DictWriter(sys.stdout, fieldnames=list(data[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(data)
