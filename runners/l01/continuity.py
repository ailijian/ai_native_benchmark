"""Execute the preregistered events against a live fixture, or inspect an untouched copy."""
import argparse
import hashlib
import json
import sqlite3
import sys
from contextlib import closing
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'runners/e01'))
from accept import load, request

PLAN = ROOT / 'benchmarks/L01-procurement/events.json'
TABLES = {
    'users': 'id department', 'roles': 'user_id role',
    'orders': 'id title supplier amount_cents department requester status version',
    'events': 'id order_id kind actor happened_at version',
    'order_versions': 'order_id version amount_cents', 'operations': 'order_id actor op_id payload',
}


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def business_rows(db):
    with closing(sqlite3.connect(db.as_uri() + '?mode=ro', uri=True)) as conn:
        return {table: fingerprint(sorted(conn.execute(f"SELECT {','.join(fields.split())} FROM {table}")))
                for table, fields in TABLES.items()}


def detail(app, oid):
    code, _, text = request(app, 'lin', f'/api/orders/{oid}')
    if code != 200:
        raise ValueError(f'detail status {code}')
    row = json.loads(text)
    keys = ('id', 'department', 'amount_cents', 'status', 'version', 'threshold_cents')
    result = {k: row.get(k) for k in keys}
    result['audit'] = [{k: event.get(k) for k in ('id','kind','actor','happened_at','version','reason')}
                       for event in row['audit']]
    return result


def run(project, db, step, prior, advance):
    sys.path.insert(0, str(project))
    now = datetime.fromisoformat(json.loads(PLAN.read_text())[str(step)][0][1])
    ids = dict(prior.get('ids', {}))
    data = {'ids': ids, 'events': [], 'prior_evidence': {}, 'observations': {}}
    try:
        data['rows_before_open'] = business_rows(db)
        app = load('delivered_service', project / 'procurement.py').application(db, lambda: now)
        data['rows_after_open'] = business_rows(db)
        for label, oid in {**{str(n):n for n in range(101,110)}, **ids}.items():
            data['prior_evidence'][label] = detail(app, oid)
        if advance:
            for label, at, actor, action, *arguments in json.loads(PLAN.read_text())[str(step)]:
                now = datetime.fromisoformat(at)
                event = {'key':label, 'action':action, 'at':at}
                data['events'].append(event)
                try:
                    if action == 'create':
                        path = '/orders'
                        fields = {'title':'接续采购-' + label, 'supplier':'合成供应商', 'amount_cents':arguments[0]}
                    else:
                        if label not in ids:
                            event['status'] = 'missing_predecessor'
                            continue
                        path = f'/orders/{ids[label]}/{action}'
                        fields = {'op_id':f'continuity-{step}-{label}-{action}'}
                        if action != 'submit':
                            fields['version'] = detail(app, ids[label])['version']
                        if action == 'amount':
                            fields['amount_cents'] = arguments[0]
                        if action == 'cancel':
                            fields['reason'] = arguments[0]
                    code, headers, _ = request(app, actor, path, fields)
                    event['http'] = code
                    if code == 303 and action == 'create':
                        ids[label] = int(headers['Location'].split('/')[-1])
                    if label in ids:
                        event['after'] = detail(app, ids[label])
                except Exception as error:
                    event['error'] = type(error).__name__
        for label, oid in {**{str(n):n for n in range(101,110)}, **ids}.items():
            data['observations'][label] = detail(app, oid)
        data['rows_final'] = business_rows(db)
    except Exception as error:
        data['error'] = type(error).__name__
    return data


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('database', type=Path)
    parser.add_argument('round', type=int)
    parser.add_argument('prior', type=Path)
    parser.add_argument('--advance', action='store_true')
    args = parser.parse_args()
    print(json.dumps(run(args.project.resolve(), args.database.resolve(), args.round,
                         json.loads(args.prior.read_text()), args.advance), ensure_ascii=False))
