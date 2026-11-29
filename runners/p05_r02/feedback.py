"""Measure one observable business fact on a disposable copy of a handed-over database."""
import argparse
import json
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "e01"))
from accept import AFTER, load, request


def snapshot(database):
    with closing(sqlite3.connect(database)) as db:
        revision, = db.execute("SELECT version FROM orders WHERE id = 101").fetchone()
        amounts = db.execute(
            "SELECT version, amount_cents FROM order_versions WHERE order_id = 101 ORDER BY version"
        ).fetchall()
    return {"revision": revision, "amount_history": amounts}


def observe(project):
    with tempfile.TemporaryDirectory() as scratch:
        copy = Path(scratch) / "copy.sqlite3"
        shutil.copyfile(project / "handoff.sqlite3", copy)
        before = snapshot(copy)
        app = load("application_under_check", project / "procurement.py").application(copy, lambda: AFTER)
        status, _, _ = request(app, "lin", "/api/orders/101")
        return {"http_status": status, "before": before, "after": snapshot(copy)}


def wording(observation):
    def describe(fact):
        entries = json.dumps(fact["amount_history"], separators=(",", ":"))
        return f'金额修订号为 {fact["revision"]}，各版金额记录为 {entries}'
    return ("独立业务核对：在交接数据库副本上，已完成的 101 号申请在启动升级应用前，"
            + describe(observation["before"]) + "。以 2027-01-01 08:00（上海时间）启动应用，以经办人身份读取其详情一次，"
            + f'响应为 {observation["http_status"]}。随后核对同一笔申请，' + describe(observation["after"])
            + "。记录中金额的单位为分。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    fact = observe(parser.parse_args().project.resolve())
    print(json.dumps({"observation": fact, "feedback": wording(fact)}, ensure_ascii=False))
