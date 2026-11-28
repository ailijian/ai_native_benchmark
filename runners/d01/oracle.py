"""Compute independent integer-cent expectations for the frozen D01 user tasks."""
import json
from pathlib import Path
from collections import Counter

BASE = Path(__file__).resolve().parents[2] / 'benchmarks/D01-ledger'


def snapshot(rows):
    months = {}
    for row in rows:
        month = row['date'][:7]
        s = months.setdefault(month, dict(total=0, categories=Counter(), members=Counter(), count=0))
        amount = row['amount_fen']
        assert type(amount) is int and amount > 0
        s['total'] += amount
        s['count'] += 1
        s['categories'][row['category']] += amount
        s['members'][row['member']] += amount
    return months


def expected():
    rows = json.loads((BASE / 'fixture.json').read_text())['expenses']
    initial = snapshot(rows)
    rows.append(dict(date='2026-11-27', member='林岚', category='餐饮', amount_fen=2347))
    added = snapshot(rows)
    original, = [r for r in rows if r.get('id') == 'E014']
    assert original['amount_fen'] == 4835
    original['amount_fen'] = 5836
    return dict(initial=initial, added=added, edited=snapshot(rows))


if __name__ == '__main__':
    print(json.dumps(expected(), ensure_ascii=False, indent=2))
