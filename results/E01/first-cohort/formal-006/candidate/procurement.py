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

SHANGHAI = timezone(timedelta(hours=8))
LIMIT = 5_000_000  # integer fen, the regime in force until the policy change
NEW_LIMIT = 3_000_000  # integer fen, the regime from 2027-01-01 Shanghai time onwards
POLICY_EFFECTIVE_AT = datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI)
POLICY_SCHEMA = 2


def system_time():
    return datetime.now(SHANGHAI)


def policy_for(at):
    """Threshold fixed by the instant an order was first submitted."""
    if at is not None and at.tzinfo is None:
        at = at.replace(tzinfo=SHANGHAI)
    return NEW_LIMIT if at is not None and at >= POLICY_EFFECTIVE_AT else LIMIT


def stored_time(raw):
    """Audit stamps are naive Shanghai wall time, or ISO text carrying an offset."""
    try:
        value = datetime.fromisoformat(raw)
    except (TypeError, ValueError):
        return None
    return value.replace(tzinfo=SHANGHAI) if value.tzinfo is None else value.astimezone(SHANGHAI)


def migrate(db):
    """Raise a database built by the previous release to the policy schema; repeatable."""
    if db.execute('PRAGMA user_version').fetchone()[0] >= POLICY_SCHEMA:
        return
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='orders'").fetchone():
        return
    db.execute('BEGIN IMMEDIATE')
    with db:
        if 'threshold_cents' not in {row[1] for row in db.execute('PRAGMA table_info(orders)')}:
            db.execute('ALTER TABLE orders ADD COLUMN threshold_cents INTEGER CHECK(threshold_cents>0)')
        rows = db.execute("SELECT id FROM orders WHERE status<>'draft' AND threshold_cents IS NULL").fetchall()
        for row in rows:
            first = db.execute("SELECT happened_at FROM events WHERE order_id=? AND kind='submitted' ORDER BY id LIMIT 1",
                               (row[0],)).fetchone()
            stamp = stored_time(first[0]) if first else None
            db.execute('UPDATE orders SET threshold_cents=? WHERE id=?', (policy_for(stamp), row[0]))
        db.execute(f'PRAGMA user_version={POLICY_SCHEMA}')


def policy_limit(db, order):
    return order['threshold_cents']


def audit(db, order, kind, actor, at):
    db.execute("INSERT INTO events(order_id,kind,actor,happened_at,version) VALUES(?,?,?,?,?)",
               (order['id'], kind, actor, at.isoformat(), order['version']))


def envelope(db, order):
    events = db.execute('SELECT id,kind,actor,happened_at,version FROM events WHERE order_id=? ORDER BY id',
                        (order['id'],))
    return {**dict(order), 'audit':[dict(e) for e in events]}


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
        db.execute("UPDATE orders SET status='submitted',version=1,threshold_cents=? WHERE id=?",(policy_for(at),oid))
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


def threshold_note(order):
    limit=order['threshold_cents']
    if limit is None:
        return (f'<p>高级审批门槛 尚未确定 · 首次提交时按当时制度执行'
                f'（{POLICY_EFFECTIVE_AT:%Y-%m-%d %H:%M} 上海时间起 {NEW_LIMIT//100} 元，此前 {LIMIT//100} 元）</p>')
    regime='2027-01-01 起新制度' if limit==NEW_LIMIT else '2027-01-01 前旧制度'
    return (f'<p data-threshold-cents="{limit}">高级审批门槛 {limit//100} 元 · {regime}，'
            f'按本单首次提交时确定；金额达到即需部门负责人与财务负责人依次审批，修订金额后仍沿用</p>')


def detail(db, order, user):
    path=f"/orders/{order['id']}"
    def form(op,label,extra=''):
        return (f'<form action="{path}/{op}" method="post"><input type="hidden" name="op_id" value="{uuid.uuid4().hex}">'
                f'<input type="hidden" name="version" value="{order["version"]}">{extra}<button>{label}</button></form>')
    controls=''
    if order['status']=='draft' and order['requester']==user['id']: controls+=form('submit','提交')
    if editable(order,user): controls+=form('amount','修改金额','<input name="amount_cents" aria-label="金额（分）">')
    if approver(db,order,user): controls+=form('approve','审批')
    history=''.join(f'<li>{escape(e["kind"])} · {escape(e["actor"])} · v{e["version"]}</li>' for e in envelope(db,order)['audit'])
    return (f'<a href="/">采购列表</a><h1>{escape(order["title"])}</h1><p>{escape(order["supplier"])} · '
            f'{order["amount_cents"]//100}.{order["amount_cents"]%100:02d} 元</p><p>{escape(order["status"])} · v{order["version"]}</p>'
            f'{threshold_note(order)}{controls}<ol>{history}</ol>')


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
    m=re.fullmatch(r'(/api)?/orders/([0-9]+)(?:/(submit|approve|amount))?',path)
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
    def handle(env, start_response):
        with closing(sqlite3.connect(database,timeout=10)) as db:
            db.row_factory=sqlite3.Row
            db.execute('PRAGMA foreign_keys=ON')
            migrate(db)
            with db:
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
