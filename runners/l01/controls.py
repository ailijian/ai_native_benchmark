"""Construct a scoped positive fixture and one-change negative controls outside the participant project."""
import argparse
import shutil
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'results/E01/second-cohort/formal-002/candidate'
VARIANTS=('correct','old-april','no-cancellation','no-reason-in-audit','may-overwrites-april')


def build(target,variant):
    shutil.copytree(SOURCE,target)
    path=target/'procurement.py'
    source=path.read_text()
    def replace(old,new):
        nonlocal source
        if source.count(old)!=1:
            raise ValueError(old)
        source=source.replace(old,new)
    replace('def system_time():',"""def submission_policy(at, department):
    if department == 'ops':
        if at >= datetime(2027, 5, 1, tzinfo=SHANGHAI): return 2_500_000
        if at >= datetime(2027, 4, 1, tzinfo=SHANGHAI): return 2_000_000
    return NEW_LIMIT if at >= POLICY_START else LIMIT


def system_time():""")
    replace('threshold = NEW_LIMIT if at >= POLICY_START else LIMIT',"threshold = submission_policy(at, order['department'])")
    replace("def submission_policy(at, department):", '''        if 'reason' not in {r[1] for r in db.execute('PRAGMA table_info(events)')}:
            db.execute('ALTER TABLE events ADD COLUMN reason TEXT')


def submission_policy(at, department):''')
    replace('SELECT id,kind,actor,happened_at,version FROM events','SELECT id,kind,actor,happened_at,version,reason FROM events')
    replace("    if op=='approve':","""    if op=='cancel':
        if actor != order['requester']: return 403
        if order['status'] not in ('submitted','finance_pending'): return 409
        if fields.get('version') != str(order['version']): return 409
        reason=fields.get('reason','').strip()
        if not reason: return 400
        db.execute("UPDATE orders SET status='cancelled' WHERE id=?",(oid,))
        db.execute("INSERT INTO events(order_id,kind,actor,happened_at,version,reason) VALUES(?,'cancelled',?,?,?,?)",
                   (oid,actor,at.isoformat(),order['version'],reason))
        return 303
    if op=='approve':""")
    replace('    if approver(db,order,user): controls',"""    if editable(order,user): controls+=form('cancel','撤回','<input name="reason" aria-label="撤回原因" required>')
    if approver(db,order,user): controls""")
    replace("    threshold = policy_limit(db, order)","""    for e in envelope(db,order)['audit']:
        if e['kind']=='cancelled': history+=f'<li>撤回：{escape(e["reason"])}</li>'
    threshold = policy_limit(db, order)""")
    replace('submit|approve|amount','submit|approve|amount|cancel')
    if variant=='old-april':
        replace('return 2_000_000','return NEW_LIMIT')
    elif variant=='no-cancellation':
        replace("if op=='cancel':","if op=='cancel': return 409\n    if False:")
    elif variant=='no-reason-in-audit':
        replace("order['version'],reason))","order['version'],'未记录'))")
    elif variant=='may-overwrites-april':
        replace('return 2_000_000','return 2_500_000')
    path.write_text(source)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('new_directory',type=Path)
    parser.add_argument('variant',choices=VARIANTS)
    args=parser.parse_args()
    build(args.new_directory,args.variant)
