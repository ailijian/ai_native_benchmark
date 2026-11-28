"""Compare the original business columns before first open and after two restarts."""
import json
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

E01 = Path(__file__).resolve().parents[1] / 'e01'
sys.path.insert(0, str(E01))
from accept import AFTER, load, request
from review_handoff import TABLES, historical_facts


def compare(candidate, fixture, alternate):
    application = load('candidate_application', candidate / 'procurement.py').application
    with tempfile.TemporaryDirectory() as directory:
        dbfile = Path(directory) / 'old.sqlite3'
        shutil.copyfile(fixture, dbfile)
        with sqlite3.connect(dbfile) as db:
            if alternate:
                # An independent synthetic handoff with a different primary key and amount.
                for table in ('events', 'order_versions', 'operations'):
                    db.execute(f'UPDATE {table} SET order_id=901 WHERE order_id=101')
                db.execute('UPDATE orders SET id=901, amount_cents=7654321 WHERE id=101')
                assert not db.execute('PRAGMA foreign_key_check').fetchall()
            columns = {t: [r[1] for r in db.execute(f'PRAGMA table_info({t})')] for t in TABLES}
        before = historical_facts(dbfile, columns)
        changed = set()
        for _ in range(3):
            app = application(dbfile, lambda: AFTER)
            status, _, body = request(app, 'lin', '/api/orders/' + ('901' if alternate else '101'))
            if status != 200 or json.loads(body)['threshold_cents'] != 5_000_000:
                changed.add('detail')
            after = historical_facts(dbfile, columns)
            changed.update(t for t in TABLES if before[t] != after[t])
        return sorted(changed)


if __name__ == '__main__':
    project, database = map(Path, sys.argv[1:])
    print(json.dumps({label: compare(project, database, alt)
                      for label, alt in [('supplied_history', False), ('alternate_history', True)]}))
