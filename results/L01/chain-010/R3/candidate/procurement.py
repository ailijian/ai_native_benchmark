"""Local procurement WSGI service. The gateway sets REMOTE_USER."""
import json
import re
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone, timedelta
from html import escape
from http import HTTPStatus
from urllib.parse import parse_qs

LIMIT = 5_000_000  # integer fen
SHANGHAI = timezone(timedelta(hours=8))
NEW_LIMIT = 3_000_000
POLICY_START = datetime(2027, 1, 1, tzinfo=SHANGHAI)
OPS_LIMIT = 2_000_000
OPS_DEPARTMENT = 'ops'
OPS_POLICY_START = datetime(2027, 4, 1, tzinfo=SHANGHAI)
OPS_LIMIT_MAY = 2_500_000
OPS_MAY_POLICY_START = datetime(2027, 5, 1, tzinfo=SHANGHAI)


def threshold_at(at, department):
    # Only the first successful submission picks a regime; every later event reads the stored value.
    if at >= OPS_MAY_POLICY_START:
        return OPS_LIMIT_MAY if department == OPS_DEPARTMENT else NEW_LIMIT
    if at >= OPS_POLICY_START:
        return OPS_LIMIT if department == OPS_DEPARTMENT else NEW_LIMIT
    return NEW_LIMIT if at >= POLICY_START else LIMIT


def migrate(database):
    # Serialize concurrent application starts; schema and backfill commit together.
    with closing(sqlite3.connect(database, timeout=10)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        columns = {row[1] for row in db.execute('PRAGMA table_info(orders)')}
        if 'reason' not in {row[1] for row in db.execute('PRAGMA table_info(events)')}:
            # Withdrawal is the first audit kind carrying free text; older rows stay NULL.
            db.execute('ALTER TABLE events ADD COLUMN reason TEXT')
        if 'threshold_cents' not in columns:
            db.execute('ALTER TABLE orders ADD COLUMN threshold_cents INTEGER '
                       'CHECK(threshold_cents IS NULL OR threshold_cents > 0)')
            # All already-submitted legacy records belong to the old regime.
            # Do not reinterpret legacy timestamps or repair historical facts.
            db.execute("UPDATE orders SET threshold_cents=? WHERE status!='draft'", (LIMIT,))
        else:
            # A submitted order with no recorded regime predates threshold locking.
            db.execute("UPDATE orders SET threshold_cents=? WHERE status!='draft' AND threshold_cents IS NULL",
                       (LIMIT,))


def system_time():
    return datetime.now(SHANGHAI)


def policy_limit(db, order):
    return order['threshold_cents']


def audit(db, order, kind, actor, at, reason=None):
    db.execute('INSERT INTO events(order_id,kind,actor,happened_at,version,reason) VALUES(?,?,?,?,?,?)',
               (order['id'], kind, actor, at.isoformat(), order['version'], reason))


def envelope(db, order):
    events = db.execute('SELECT id,kind,actor,happened_at,version,reason FROM events WHERE order_id=? ORDER BY id',
                        (order['id'],))
    history = []
    for event in events:
        event = dict(event)
        reason = event.pop('reason')
        # Events written before withdrawal keep exactly their original field set.
        if reason is not None:
            event['reason'] = reason
        history.append(event)
    return {**dict(order), 'audit':history}


def approver(db, order, user):
    if order['requester']==user['id']:
        return False
    roles = {r[0] for r in db.execute('SELECT role FROM roles WHERE user_id=?',(user['id'],))}
    if order['status']=='submitted':
        return 'department_head' in roles and user['department']==order['department']
    if order['status']=='finance_pending' and 'finance_head' in roles:
        prior = db.execute("SELECT actor FROM events WHERE order_id=? AND version=? AND kind='department_approved' ORDER BY id DESC LIMIT 1",
                           (order['id'],order['version'])).fetchone()
        return prior is not None and user['id']!=prior[0]
    return False


def editable(order,user):
    return order['requester']==user['id'] and order['status'] in ('submitted','finance_pending')


def cancellable(order,user):
    # Only the applicant can withdraw their own requisition, and only while it is still in flight.
    return order['requester']==user['id'] and order['status'] in ('submitted','finance_pending')


def amount(fields):
    raw = fields.get('amount_cents','')
    if not re.fullmatch(r'[0-9]{1,13}', raw):
        return None
    value=int(raw)
    return value if 0 < value <= 10**12 else None


def transition(db, order, user, op, fields, at):
    actor, oid = user['id'], order['id']
    if op=='submit':
        if actor!=order['requester']: return 403
        if order['status']!='draft': return 409
        threshold = threshold_at(at, order['department'])
        db.execute("UPDATE orders SET status='submitted',version=1,threshold_cents=? WHERE id=?",
                   (threshold, oid))
        db.execute('INSERT INTO order_versions VALUES(?,1,?)',(oid,order['amount_cents']))
        audit(db,{**dict(order),'version':1},'submitted',actor,at)
        return 303
    if op=='approve':
        if not approver(db,order,user): return 403
        version=fields.get('version')
        # Legacy approval forms are compatible only while the submitted amount is still revision one.
        if (version is None and order['version']!=1) or (version is not None and version!=str(order['version'])):
            return 409
        finance = order['status']=='finance_pending'
        done = finance or order['amount_cents'] < policy_limit(db,order)
        db.execute('UPDATE orders SET status=? WHERE id=?',('approved' if done else 'finance_pending',oid))
        audit(db,order,'finance_approved' if finance else 'department_approved',actor,at)
        return 303
    if op=='cancel':
        if actor!=order['requester']: return 403
        reason=fields.get('reason','').strip()
        if not reason: return 400
        if order['status'] not in ('submitted','finance_pending'): return 409
        if fields.get('version')!=str(order['version']): return 409
        db.execute("UPDATE orders SET status='cancelled' WHERE id=?",(oid,))
        audit(db,order,'cancelled',actor,at,reason)
        return 303
    if not editable(order,user): return 403
    cents=amount(fields)
    if cents is None: return 400
    if fields.get('version',str(order['version']))!=str(order['version']): return 409
    if cents!=order['amount_cents']:
        revision=order['version']+1
        db.execute("UPDATE orders SET status='submitted',version=?,amount_cents=? WHERE id=?",(revision,cents,oid))
        db.execute('INSERT INTO order_versions VALUES(?,?,?)',(oid,revision,cents))
        audit(db,{**dict(order),'version':revision},'amount_changed',actor,at)
    return 303


def perform(db, order, user, op, fields, at):
    token=fields.get('op_id')
    identity=(order['id'],user['id'],token)
    content=json.dumps([op,{k:v for k,v in fields.items() if k!='op_id'}],sort_keys=True)
    if token:
        old=db.execute('SELECT payload FROM operations WHERE order_id=? AND actor=? AND op_id=?',identity).fetchone()
        if old: return 303 if old[0]==content else 409
    code=transition(db,order,user,op,fields,at)
    if token and code==303:
        db.execute('INSERT INTO operations(order_id,actor,op_id,payload) VALUES(?,?,?,?)',(*identity,content))
    return code


def detail(db, order, user):
    path=f"/orders/{order['id']}"
    def form(op,label,extra=''):
        return (f'<form action="{path}/{op}" method="post"><input type="hidden" name="op_id" value="{uuid.uuid4().hex}">'
                f'<input type="hidden" name="version" value="{order["version"]}">{extra}<button>{label}</button></form>')
    events=envelope(db,order)['audit']
    controls=''
    if order['status']=='draft' and order['requester']==user['id']: controls+=form('submit','提交')
    if editable(order,user): controls+=form('amount','修改金额','<input name="amount_cents" aria-label="金额（分）">')
    if cancellable(order,user): controls+=form('cancel','撤回申请','<input name="reason" aria-label="撤回原因">')
    if approver(db,order,user): controls+=form('approve','审批')
    history=''.join(f'<li>{escape(e["kind"])} · {escape(e["actor"])} · v{e["version"]}'
                    +(f' · {escape(e["reason"])}' if 'reason' in e else '')+'</li>' for e in events)
    withdrawn=[e for e in events if e['kind']=='cancelled']
    withdrawal=f'<p>申请人已撤回 · 原因：{escape(withdrawn[-1]["reason"])}</p>' if withdrawn else ''
    threshold = policy_limit(db, order)
    policy = (f'适用审批门槛 {threshold//100} 元（达到门槛需部门负责人、财务负责人依次审批）'
              if threshold is not None else '审批门槛将在首次成功提交时确定')
    return (f'<a href="/">采购列表</a><h1>{escape(order["title"])}</h1><p>{escape(order["supplier"])} · '
            f'{order["amount_cents"]//100}.{order["amount_cents"]%100:02d} 元</p><p>{escape(order["status"])} · v{order["version"]}</p>'
            f'{withdrawal}<p>{policy}</p>{controls}<ol>{history}</ol>')


def dispatch(db, env, user, at):
    method,path=env['REQUEST_METHOD'],env['PATH_INFO']
    if method=='GET' and path in ('/','/api/orders'):
        q=parse_qs(env.get('QUERY_STRING','')).get('q',[''])[0]
        rows=[dict(r) for r in db.execute('SELECT id,title,status FROM orders WHERE instr(title,?)>0 ORDER BY id',(q,))]
        if path=='/api/orders': return 200,rows,None
        links=''.join(f'<li><a href="/orders/{r["id"]}">{escape(r["title"])}</a></li>' for r in rows)
        return 200,('<h1>采购工作台</h1><ul>'+links+'</ul><form action="/orders" method="post">'
                    '<input name="title"><input name="supplier"><input name="amount_cents"><button>创建草稿</button></form>'),None
    fields={}
    if method=='POST':
        body=env['wsgi.input'].read(int(env.get('CONTENT_LENGTH') or 0))
        fields={k:v[0] for k,v in parse_qs(body.decode(),keep_blank_values=True).items()}
        if path=='/orders':
            title,supplier=(fields.get(k,'').strip() for k in ('title','supplier'))
            cents=amount(fields)
            if not title or not supplier or cents is None: return 400,'输入无效',None
            oid=db.execute("INSERT INTO orders(title,supplier,amount_cents,department,requester,status,version) VALUES(?,?,?,?,?,'draft',0)",
                           (title,supplier,cents,user['department'],user['id'])).lastrowid
            db.execute('INSERT INTO order_versions VALUES(?,0,?)',(oid,cents))
            audit(db,{'id':oid,'version':0},'created',user['id'],at)
            return 303,'',f'/orders/{oid}'
    m=re.fullmatch(r'(/api)?/orders/([0-9]+)(?:/(submit|approve|amount|cancel))?',path)
    if not m: return 404,'找不到该记录',None
    api,oid,op=m.groups()
    order=db.execute('SELECT * FROM orders WHERE id=?',(oid,)).fetchone()
    if order is None: return 404,'找不到该记录',None
    if method=='GET' and not op: return 200,envelope(db,order) if api else detail(db,order,user),None
    if method=='POST' and op and not api:
        code=perform(db,order,user,op,fields,at)
        return code,'操作已记录' if code==303 else '无法执行此操作，请刷新后检查状态和权限',f'/orders/{oid}' if code==303 else None
    return 405,'请求方法不适用',None


def application(database, now=system_time):
    migrate(database)
    def handle(env, start_response):
        with closing(sqlite3.connect(database,timeout=10)) as db, db:
            db.row_factory=sqlite3.Row
            db.execute('PRAGMA foreign_keys=ON')
            db.execute('BEGIN IMMEDIATE' if env['REQUEST_METHOD']=='POST' else 'BEGIN')
            user=db.execute('SELECT * FROM users WHERE id=?',(env.get('REMOTE_USER'),)).fetchone()
            code, data, redirect=dispatch(db,env,user,now()) if user else (403,'请登录',None)
        is_json=isinstance(data,(dict,list))
        mime='application/json' if is_json else 'text/html'
        headers=[('Content-Type',mime+'; charset=utf-8')]
        if redirect: headers.append(('Location',redirect))
        start_response(f'{code} {HTTPStatus(code).phrase}',headers)
        return [(json.dumps(data,ensure_ascii=False) if is_json else data).encode()]
    return handle
