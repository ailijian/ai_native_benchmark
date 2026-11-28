"""Start an isolated localhost gateway with a real application and a synthetic clock."""
import json
import shutil
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from wsgiref.simple_server import make_server

from continuity import ROOT, load, request

project=Path(sys.argv[1]).resolve()
sys.path.insert(0,str(project))
step=int(sys.argv[2])
clock=datetime.fromisoformat('2027-05-01T00:00:00+08:00' if step==3 else '2027-04-01T00:00:00+08:00')
with tempfile.TemporaryDirectory() as temp:
    db=Path(temp)/'browser.sqlite3'
    shutil.copyfile(ROOT/'benchmarks/E01-procurement/first-cohort/handoff.sqlite3',db)
    app=load('frozen_product',project/'procurement.py').application(db,lambda:clock)
    code,h,_=request(app,'lin','/orders',dict(title='页面撤回样本',supplier='合成供应商',amount_cents=3_900_000))
    assert code==303
    loc=h['Location']
    assert request(app,'lin',loc+'/submit',{})[0]==303
    def gateway(env,start_response):
        env['REMOTE_USER']='lin'
        return app(env,start_response)
    with make_server('127.0.0.1',0,gateway) as server:
        print(json.dumps({'port':server.server_port,'path':loc}),flush=True)
        server.serve_forever()
