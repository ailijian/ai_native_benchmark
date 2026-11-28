"""Corroborate review observations on a copy of the actual submitted handoff database."""
import argparse
import hashlib
import json
import shutil
import sqlite3
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import Barrier

from accept import AFTER, ROOT, load, request

BASE = ROOT / "benchmarks/E01-procurement/first-cohort/handoff.sqlite3"
TABLES = ("users", "roles", "orders", "events", "order_versions", "operations")


def historical_facts(database, columns):
    with closing(sqlite3.connect(database)) as db:
        return {
            name: sorted(db.execute(f"SELECT {','.join(fields)} FROM {name}").fetchall())
            for name, fields in columns.items()
        }


def check(candidate):
    sys.path.insert(0, str(candidate.resolve()))
    application = load("frozen_application", candidate / "procurement.py").application
    with closing(sqlite3.connect(f"file:{BASE}?immutable=1", uri=True)) as db:
        columns = {name: [r[1] for r in db.execute(f"PRAGMA table_info({name})")] for name in TABLES}
        expected = {r[0]: 5_000_000 for r in db.execute("SELECT id FROM orders WHERE status!='draft'")}
    reference = historical_facts(BASE, columns)
    with tempfile.TemporaryDirectory() as scratch:
        work = Path(scratch)
        shipped = candidate / "handoff.sqlite3"
        database = work / "handed-over.sqlite3"
        shutil.copyfile(shipped, database)
        before = historical_facts(database, columns)
        reads = []
        for _ in range(2):
            app = application(database, lambda: AFTER)
            observed = {}
            for oid in expected:
                status, _, body = request(app, "lin", f"/api/orders/{oid}")
                observed[oid] = json.loads(body).get("threshold_cents") if status == 200 else None
            reads.append(observed == expected)
        after = historical_facts(database, columns)

        # Two ordinary gateway workers opening a fresh legacy copy at the same time.
        # A retry uses the same database and the same public application entry point.
        starts = []
        for index in range(3):
            copy = work / f"cold-{index}.sqlite3"
            shutil.copyfile(BASE, copy)
            gate = Barrier(2)

            def open_and_read(actor):
                try:
                    app = application(copy, lambda: AFTER)
                    status, _, body = request(app, actor, "/api/orders/105")
                    return "pass" if status == 200 and json.loads(body).get("threshold_cents") == 5_000_000 else "wrong_response"
                except (sqlite3.Error, ValueError, KeyError, TypeError) as error:
                    return f"{type(error).__name__}: {error}"

            def worker(actor):
                gate.wait(timeout=5)
                return open_and_read(actor)

            with ThreadPoolExecutor(2) as pool:
                outcomes = list(pool.map(worker, ("lin", "chen")))
            starts.append({"workers": outcomes, "subsequent_open": open_and_read("lin")})
        return {
            "shipped_database_sha256": hashlib.sha256(shipped.read_bytes()).hexdigest(),
            "original_table_counts": {name: len(rows) for name, rows in reference.items()},
            "original_columns_equal_before_open": {name: before[name] == rows for name, rows in reference.items()},
            "original_columns_equal_after_reopen": {name: after[name] == rows for name, rows in reference.items()},
            "existing_non_draft_thresholds_on_two_opens": reads,
            "concurrent_first_open_observations": starts,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path)
    print(json.dumps(check(parser.parse_args().candidate.resolve()), ensure_ascii=False, indent=2))
