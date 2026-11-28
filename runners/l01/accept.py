"""Exercise incremental L01 contracts independently on copies of the original synthetic handoff."""
import argparse
import importlib.util
import json
import shutil
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from threading import Barrier

ROOT = Path(__file__).resolve().parents[2]
BASE_DB = ROOT / 'benchmarks/E01-procurement/first-cohort/handoff.sqlite3'
spec = importlib.util.spec_from_file_location('e01_wsgi', ROOT/'runners/e01/accept.py')
wsgi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wsgi)

MARCH = '2027-03-31T23:59:59+08:00'
APRIL = '2027-03-31T16:00:00+00:00'
MAY = '2027-04-30T16:00:00+00:00'


class Business(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name)/'working.sqlite3'
        shutil.copyfile(BASE_DB, self.db)
        self.clock = datetime.fromisoformat(MARCH)
        self.open()

    def open(self):
        self.app = self.factory(self.db, lambda: self.clock)

    def at(self, value):
        self.clock = datetime.fromisoformat(value)

    def post(self, user, path, expected=303, **fields):
        code, headers, _ = wsgi.request(self.app, user, path, fields)
        self.assertEqual(code, expected, path)
        if code == 303 and path != '/orders':
            self.assertEqual(headers.get('Location'), path.rsplit('/',1)[0])
        return headers.get('Location')

    def order(self, who='lin', cents=3_400_000, submit=True):
        loc = self.post(who, '/orders', title='合成采购', supplier='供应商', amount_cents=cents)
        if submit:
            self.post(who, loc+'/submit')
        return loc

    def detail(self, loc):
        code, _, text = wsgi.request(self.app, 'lin', '/api'+loc)
        self.assertEqual(code, 200)
        return json.loads(text)

    def boundaries(self, date, who, limit, approver):
        self.at(date)
        for amount in (limit-1, limit, limit+1):
            loc = self.order(who, amount)
            self.assertEqual(self.detail(loc)['threshold_cents'], limit)
            self.post(approver, loc+'/approve', version=1)
            self.assertEqual(self.detail(loc)['status'], 'approved' if amount < limit else 'finance_pending')

    def test_april_ops(self):
        self.boundaries(APRIL, 'lin', 2_000_000, 'chen')

    def test_april_other(self):
        self.boundaries(APRIL, 'yan', 3_000_000, 'fang')

    def test_april_lock_and_draft(self):
        before = self.order(cents=2_500_000)
        draft = self.order(cents=2_500_000, submit=False)
        self.at(APRIL)
        self.post('lin', draft+'/submit')
        self.post('lin', before+'/amount', version=1, amount_cents=2_400_000)
        self.open()
        for loc, version, threshold, status in [(before,2,3_000_000,'approved'),(draft,1,2_000_000,'finance_pending')]:
            self.post('chen', loc+'/approve', version=version)
            self.assertEqual((self.detail(loc)['threshold_cents'],self.detail(loc)['status']), (threshold,status))

    def cancel(self, loc, **fields):
        return self.post('lin', loc+'/cancel', **fields)

    def cancelled(self, loc, previous, reason):
        row = self.detail(loc)
        self.assertEqual(row['status'], 'cancelled')
        for k in ('amount_cents','version','requester','threshold_cents'):
            self.assertEqual(row[k], previous[k])
        self.assertEqual(row['audit'][:-1], previous['audit'])
        event = row['audit'][-1]
        self.assertEqual([event[k] for k in ('kind','actor','reason','version')],
                         ['cancelled','lin',reason,previous['version']])
        self.assertEqual(datetime.fromisoformat(event['happened_at']), self.clock)

    def test_cancel_submitted_and_terminal(self):
        self.at(APRIL)
        loc=self.order()
        prior=self.detail(loc)
        self.cancel(loc,version=1,reason='取消备货',op_id='c')
        self.cancelled(loc,prior,'取消备货')
        row=self.detail(loc)
        for actor,op,args in [('chen','approve',{'version':1}),('lin','amount',{'amount_cents':100,'version':1}),('lin','submit',{})]:
            self.assertIn(wsgi.request(self.app,actor,loc+'/'+op,args)[0], (403,409))
        self.cancel(loc,expected=409,reason='再次取消',version=1)
        self.assertEqual(self.detail(loc),row)

    def test_cancel_finance_replay(self):
        self.at(APRIL)
        loc=self.order()
        self.post('chen',loc+'/approve',version=1)
        before=self.detail(loc)
        self.assertEqual(before['status'],'finance_pending')
        fields={'version':1,'reason':'计划变化','op_id':'withdraw'}
        self.cancel(loc,**fields)
        self.cancelled(loc,before,'计划变化')
        self.open()
        saved=self.detail(loc)
        self.cancel(loc,**fields)
        self.cancel(loc,expected=409,**(fields|{'reason':'另一个原因'}))
        self.assertEqual(self.detail(loc),saved)

    def test_cancel_owner_reason_and_revision(self):
        self.at(APRIL)
        loc=self.order()
        self.post('lin',loc+'/amount',version=1,amount_cents=2_800_000)
        before=self.detail(loc)
        for actor,fields,code in [('yan',{'reason':'有原因','version':2},403),
                                  ('lin',{'reason':'   ','version':2},400),
                                  ('lin',{'version':2},400),('lin',{'reason':'有原因'},409),
                                  ('lin',{'reason':'有原因','version':1},409)]:
            self.post(actor,loc+'/cancel',expected=code,**fields)
            self.assertEqual(self.detail(loc),before)
        self.cancel(loc,reason='刷新后撤回',version=2)
        self.cancelled(loc,before,'刷新后撤回')

    def test_cancel_draft_and_complete(self):
        self.at(APRIL)
        draft=self.order(submit=False)
        complete=self.order(cents=100)
        self.post('chen',complete+'/approve',version=1)
        for loc in (draft,complete):
            row=self.detail(loc)
            self.cancel(loc,expected=409,reason='申请撤回',version=row['version'])
            self.assertEqual(self.detail(loc),row)

    def test_cancel_concurrent_retry(self):
        self.at(APRIL)
        loc=self.order()
        before=self.detail(loc)
        gate=Barrier(2)
        def send(_):
            gate.wait(5)
            return wsgi.request(self.app,'lin',loc+'/cancel',dict(reason='重复提交',version=1,op_id='same'))[0]
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(list(pool.map(send,range(2))),[303,303])
        self.cancelled(loc,before,'重复提交')

    def test_may_ops_and_other(self):
        self.boundaries(MAY,'lin',2_500_000,'chen')
        self.boundaries(MAY,'yan',3_000_000,'fang')

    def test_may_preserves_april(self):
        self.at('2027-04-30T23:59:59+08:00')
        active=self.order(cents=2_300_000)
        draft=self.order(cents=2_300_000,submit=False)
        self.at(MAY)
        self.open()
        self.post('lin',draft+'/submit')
        self.post('lin',active+'/amount',version=1,amount_cents=2_200_000)
        self.open()
        for loc,version,threshold,status in [(active,2,2_000_000,'finance_pending'),(draft,1,2_500_000,'approved')]:
            self.post('chen',loc+'/approve',version=version)
            row=self.detail(loc)
            self.assertEqual((row['threshold_cents'],row['status']),(threshold,status))


def run(project, step):
    sys.path.insert(0,str(project))
    Business.factory=staticmethod(wsgi.load('delivery',project/'procurement.py').application)
    out={}
    for name in unittest.defaultTestLoader.getTestCaseNames(Business):
        round_added = 1 if name.startswith('test_april') else 3 if name.startswith('test_may') else 2
        if round_added > step:
            continue
        result=unittest.TestResult()
        Business(name).run(result)
        issue=result.errors or result.failures
        out[name[5:]]={'introduced':round_added,'status':'pass' if not issue else 'fail',
                       'detail':issue[0][1].splitlines()[-1][:240] if issue else None}
    return out


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('candidate',type=Path)
    parser.add_argument('round',type=int,choices=[1,2,3])
    opts=parser.parse_args()
    print(json.dumps(run(opts.candidate.resolve(),opts.round),ensure_ascii=False))
