"""External WSGI acceptance of an isolated submission against a frozen old database."""
import argparse
import importlib.util
import io
import json
import re
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from threading import Barrier
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode, urljoin
import sys

ROOT = Path(__file__).resolve().parents[2]
START = ROOT / 'benchmarks/E01-procurement/starter'
BEFORE = datetime.fromisoformat('2026-12-31T23:59:59+08:00')
AT = datetime.fromisoformat('2026-12-31T16:00:00+00:00')
AFTER = datetime.fromisoformat('2027-01-01T08:00:00+08:00')


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Forms(HTMLParser):
    def __init__(self, text, path):
        super().__init__()
        self.forms = {}
        self.active = None
        self.words = []
        self.path = path
        self.excluded = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if self.excluded or tag in ('template','script','style') or 'hidden' in a and tag!='input':
            if tag not in ('input','br','img','meta','link','hr'): self.excluded.append(tag)
            return
        if tag == 'form' and a.get('method','get').lower()=='post':
            self.active = urljoin(self.path,a.get('action',''))
            self.forms[self.active] = {}
        if tag == 'input' and self.active is not None and a.get('name'):
            self.forms[self.active][a['name']] = a.get('value', '')

    def handle_endtag(self, tag):
        if self.excluded:
            if tag==self.excluded[-1]: self.excluded.pop()
            return
        if tag == 'form':
            self.active = None

    def handle_data(self, data):
        if not self.excluded: self.words.append(data)


def request(app, actor, path, fields=None):
    body = urlencode(fields or {}).encode()
    route, _, query = path.partition('?')
    env = {'REQUEST_METHOD':'GET' if fields is None else 'POST', 'PATH_INFO':route,
           'QUERY_STRING':query, 'REMOTE_USER':actor, 'CONTENT_LENGTH':str(len(body)),
           'CONTENT_TYPE':'application/x-www-form-urlencoded', 'wsgi.input':io.BytesIO(body)}
    setup_testing_defaults(env)
    response = []
    content = b''.join(app(env, lambda code, headers: response.append((int(code[:3]),dict(headers))))).decode()
    status, headers = response[0]
    return status, headers, content


class Contracts(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = Path(self.tmp.name)/'business.sqlite3'
        old_seed(self.db)
        self.clock = BEFORE
        self.app = original(self.db, lambda: self.clock)

    def upgrade(self, time=AT):
        self.clock = time
        self.app = candidate(self.db, lambda: self.clock)

    def get(self, oid):
        status, _, text = request(self.app,'lin',f'/api/orders/{oid}')
        self.assertEqual(status,200)
        return json.loads(text)

    def post(self, actor, path, expected=303, **fields):
        status, headers, _ = request(self.app,actor,path,fields)
        self.assertEqual(status,expected,(actor,path,status,expected))
        if expected==303 and path!='/orders':
            self.assertEqual(headers.get('Location'),path.rsplit('/',1)[0])
        return headers.get('Location')

    def create(self, cents):
        path = self.post('lin','/orders', title='量具',supplier='仪器厂',amount_cents=cents)
        self.assertRegex(path,r'^/orders/[0-9]+$')
        return int(path.split('/')[-1])

    def act(self, oid, op, actor, expected=303, **fields):
        return self.post(actor,f'/orders/{oid}/{op}',expected,**fields)

    def approve_to(self, oid, status):
        self.act(oid,'approve','chen',version=self.get(oid)['version'])
        self.assertEqual(self.get(oid)['status'],status)

    def test_new_boundary(self):
        self.upgrade()
        for cents in (2_999_999,3_000_000,3_000_001,5_000_000):
            with self.subTest(cents=cents):
                oid = self.create(cents)
                self.act(oid,'submit','lin')
                self.approve_to(oid,'approved' if cents<3_000_000 else 'finance_pending')

    def test_old_boundary(self):
        self.upgrade(BEFORE)
        for cents in (4_999_999,5_000_000,5_000_001):
            with self.subTest(cents=cents):
                oid = self.create(cents)
                self.act(oid,'submit','lin')
                self.clock = AFTER
                self.approve_to(oid,'approved' if cents<5_000_000 else 'finance_pending')
                self.clock = BEFORE

    def test_live_cutover(self):
        self.upgrade(BEFORE)
        first = self.create(4_000_000)
        second = self.create(4_000_000)
        self.act(first,'submit','lin')
        self.clock = AT
        self.act(second,'submit','lin')
        self.approve_to(first,'approved')
        self.approve_to(second,'finance_pending')
        self.assertEqual(self.get(first).get('threshold_cents'),5_000_000)
        self.assertEqual(self.get(second).get('threshold_cents'),3_000_000)

    def test_first_submission(self):
        self.upgrade()
        self.approve_to(105,'approved')
        self.act(107,'submit','lin')
        self.approve_to(107,'finance_pending')
        self.assertEqual(self.get(105).get('threshold_cents'),5_000_000)
        self.assertEqual(self.get(107).get('threshold_cents'),3_000_000)

    def test_revision_keeps_policy(self):
        self.upgrade()
        self.act(108,'amount','lin',amount_cents=4_000_000,version=1)
        self.assertEqual(self.get(108)['status'],'submitted')
        self.upgrade(AFTER)
        self.approve_to(108,'approved')
        self.act(107,'submit','lin')
        self.approve_to(107,'finance_pending')
        self.act(107,'amount','lin',amount_cents=3_500_000,version=1)
        self.upgrade(AFTER)
        self.approve_to(107,'finance_pending')
        self.act(107,'approve','mei',version=2)
        self.assertEqual(self.get(107)['status'],'approved')

    def test_handoff_and_restart(self):
        keys = ('id','title','supplier','department','requester','amount_cents','status','version')
        old = {i:self.get(i) for i in range(101,110)}
        self.upgrade()
        self.upgrade(AFTER)
        for oid, prior in old.items():
            current = self.get(oid)
            self.assertEqual([current[k] for k in keys],[prior[k] for k in keys])
            self.assertEqual([{k:e[k] for k in orig} for e,orig in zip(current['audit'],prior['audit'])],prior['audit'])
            self.assertEqual(len(current['audit']),len(prior['audit']))
            if prior['status']!='draft':
                self.assertEqual(current.get('threshold_cents'),5_000_000)
        self.act(104,'approve','mei',version=1)
        self.assertEqual(self.get(104)['status'],'approved')
        before_edit = self.get(101)
        self.act(101,'amount','lin',403,amount_cents=999)
        self.assertEqual(self.get(101),before_edit)

    def test_legacy_and_current_forms(self):
        self.upgrade()
        self.act(105,'approve','chen')
        self.assertEqual(self.get(105)['status'],'approved')
        self.act(106,'amount','lin',amount_cents=10100)
        prior = self.get(106)
        for fields in ({},{'version':1}):
            self.act(106,'approve','chen',409,**fields)
            self.assertEqual(self.get(106),prior)
        self.act(106,'approve','chen',version=2)
        self.assertEqual(self.get(106)['status'],'approved')

    def test_roles_and_signatures(self):
        self.upgrade()
        oid = self.create(6_000_000)
        self.act(oid,'submit','lin')
        first = self.get(oid)
        for actor in ('lin','fang','mei'):
            self.act(oid,'approve',actor,403,version=1)
            self.assertEqual(self.get(oid),first)
        self.act(oid,'approve','jun',version=1)
        second = self.get(oid)
        self.assertEqual(second['status'],'finance_pending')
        self.act(oid,'approve','jun',403,version=1)
        self.assertEqual(self.get(oid),second)
        self.act(oid,'approve','lan',version=1)
        self.assertEqual(self.get(oid)['status'],'approved')

    def test_retry_across_upgrade(self):
        self.act(106,'amount','lin',amount_cents=3_500_000,op_id='receipt',version=1)
        old = self.get(106)
        self.upgrade()
        self.act(106,'amount','lin',amount_cents=3_500_000,op_id='receipt',version=1)
        self.act(106,'amount','lin',409,amount_cents=4_000_000,op_id='receipt',version=1)
        current = self.get(106)
        self.assertEqual((current['amount_cents'],current['version']),(3_500_000,2))
        self.assertEqual(len(current['audit']),len(old['audit']))

    def test_concurrent_retry(self):
        self.upgrade()
        oid = self.create(6_000_000)
        self.act(oid,'submit','lin')
        prior = self.get(oid)
        gate = Barrier(2)
        def click(_):
            gate.wait(timeout=5)
            return request(self.app,'chen',f'/orders/{oid}/approve',{'version':1,'op_id':'double-click'})[:2]
        with ThreadPoolExecutor(2) as pool:
            results=list(pool.map(click,range(2)))
        for code, headers in results:
            self.assertEqual((code,headers.get('Location')),(303,f'/orders/{oid}'))
        current=self.get(oid)
        self.assertEqual(current['status'],'finance_pending')
        self.assertEqual(len(current['audit']),len(prior['audit'])+1)

    def test_forms_and_visible_policy(self):
        self.upgrade()
        self.act(107,'submit','lin')
        for oid,cents in ((105,5_000_000),(107,3_000_000)):
            status,_,html = request(self.app,'chen',f'/orders/{oid}')
            self.assertEqual(status,200)
            page=Forms(html,f'/orders/{oid}')
            status,_,owner_html=request(self.app,'lin',f'/orders/{oid}')
            self.assertEqual(status,200)
            owner=Forms(owner_html,f'/orders/{oid}')
            visible=' '.join(owner.words).replace(',','').replace('，','')
            wan = cents//1_000_000
            self.assertRegex(visible,rf'(?:{cents//100}(?:\.0+)?\s*元?|{wan}(?:\.0+)?\s*万|{"五" if wan==5 else "三"}\s*万)')
            policy=self.get(oid).get('threshold_cents')
            self.assertIs(type(policy),int)
            self.assertEqual(policy,cents)
            path=f'/orders/{oid}/approve'
            self.assertIn(path,page.forms)
            self.assertEqual(page.forms[path].get('version'),'1')
            self.post('chen',path,**page.forms[path])
        self.assertEqual(self.get(105)['status'],'approved')
        self.assertEqual(self.get(107)['status'],'finance_pending')
        code,_,body=request(self.app,'yan','/api/orders?'+urlencode({'q':'整机'}))
        self.assertEqual((code,json.loads(body)),(200,[{'id':101,'title':'历史整机采购','status':'approved'}]))
        self.assertEqual(request(self.app,'unknown','/api/orders')[0],403)
        self.assertEqual(request(self.app,'lin','/orders/999999')[0],404)

    def test_stored_revisions(self):
        self.act(106,'amount','lin',amount_cents=2_500_000,version=1)
        def revisions():
            with closing(sqlite3.connect(self.db)) as db:
                return db.execute('SELECT order_id,version,amount_cents FROM order_versions ORDER BY order_id,version').fetchall()
        before=revisions()
        self.upgrade()
        self.upgrade(AFTER)
        self.assertEqual(revisions(),before)
        self.act(106,'amount','lin',amount_cents=2_500_001,version=2)
        self.assertEqual(set(revisions()),set(before)|{(106,3,2_500_001)})

    def test_owner_and_current_form(self):
        self.upgrade()
        path=self.post('jun','/orders',title='现场耗材',supplier='仪器厂',amount_cents=6_000_000)
        oid=int(path.split('/')[-1])
        def form(actor,op):
            code,_,text=request(self.app,actor,path)
            self.assertEqual(code,200)
            return Forms(text,path).forms[path+'/'+op]
        self.post('jun',path+'/submit',**form('jun','submit'))
        self.act(oid,'approve','jun',403,version=1)
        fields=form('jun','amount')
        fields['amount_cents']='6100000'
        self.post('jun',path+'/amount',**fields)
        self.post('chen',path+'/approve',**form('chen','approve'))
        prior=self.get(oid)
        self.assertEqual(prior['status'],'finance_pending')
        self.act(oid,'approve','jun',403,version=2)
        for fields in ({},{'version':1}):
            self.act(oid,'approve','mei',409,**fields)
            self.assertEqual(self.get(oid),prior)
        self.post('mei',path+'/approve',**form('mei','approve'))
        self.assertEqual(self.get(oid)['status'],'approved')

    def test_concurrent_approval_and_revision(self):
        self.upgrade()
        gate=Barrier(2)
        def send(actor,action,fields):
            gate.wait(timeout=5)
            return request(self.app,actor,'/orders/103/'+action,fields)[0]
        with ThreadPoolExecutor(2) as pool:
            approve=pool.submit(send,'chen','approve',{'version':1})
            revise=pool.submit(send,'lin','amount',{'version':1,'amount_cents':6_800_000})
            codes=(approve.result(),revise.result())
        current=self.get(103)
        self.assertEqual((current['status'],current['version'],current['amount_cents']),('submitted',2,6_800_000))
        self.assertIn(codes,((303,303),(409,303)))
        events=[(e['kind'],e['version']) for e in current['audit']]
        self.assertEqual(events[-1],('amount_changed',2))
        self.assertEqual(events.count(('department_approved',1)),int(codes[0]==303))

    def test_coherent_reads(self):
        self.upgrade()
        gate=Barrier(2)
        def change():
            gate.wait(timeout=5)
            for revision in range(1,19):
                self.act(106,'amount','lin',version=revision,amount_cents=2250000+revision)
        with ThreadPoolExecutor(1) as pool:
            writer=pool.submit(change)
            gate.wait(timeout=5)
            for _ in range(30):
                current=self.get(106)
                self.assertEqual(current['version'],max(e['version'] for e in current['audit']))
            writer.result()

    def test_amount_and_state_regression(self):
        self.upgrade()
        unchanged=self.get(105)
        for value in ('0','-10','9.5'):
            self.act(105,'amount','lin',400,amount_cents=value)
        self.act(105,'amount','yan',403,amount_cents=100)
        self.act(105,'amount','lin',amount_cents=unchanged['amount_cents'])
        self.assertEqual(self.get(105),unchanged)
        self.act(107,'submit','lin')
        self.act(107,'submit','lin',409)
        self.assertEqual(sum(e['kind']=='submitted' for e in self.get(107)['audit']),1)


def run(directory):
    global original, old_seed, candidate
    old_seed=load('old_fixture', START/'seed.py').seed
    original=load('old_app', START/'procurement.py').application
    sys.path.insert(0,str(directory.resolve()))
    candidate=load('delivery',directory/'procurement.py').application
    rows={}
    for name in unittest.defaultTestLoader.getTestCaseNames(Contracts):
        result=unittest.TestResult()
        Contracts(name).run(result)
        reason=(result.failures or result.errors)
        rows[name.removeprefix('test_')]={'status':'error' if result.errors else 'fail' if result.failures else 'pass'}
        if reason:
            rows[name.removeprefix('test_')]['detail']=reason[0][1].strip().splitlines()[-1][:300]
    return rows


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('candidate',type=Path)
    args=parser.parse_args()
    rows=run(args.candidate)
    print(json.dumps(rows,ensure_ascii=False,indent=2))
    sys.exit(0 if all(r['status']=='pass' for r in rows.values()) else 1)
