"""Serve one synthetic handoff to a loopback browser at the effective instant."""
import argparse
import json
import sys
import tempfile
from pathlib import Path
from wsgiref.simple_server import make_server
from accept import AT, START, load

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('candidate',type=Path)
    source=parser.parse_args().candidate.resolve()
    sys.path.insert(0,str(source))
    with tempfile.TemporaryDirectory() as dbdir:
        db=Path(dbdir)/'handoff.sqlite3'
        load('prior_seed',START/'seed.py').seed(db)
        app=load('delivered_service',source/'procurement.py').application(db,lambda:AT)
        def gateway(env,start_response):
            env['REMOTE_USER']=env.get('HTTP_X_TEST_ACTOR')
            return app(env,start_response)
        with make_server('127.0.0.1',0,gateway) as server:
            print(json.dumps({'port':server.server_port}),flush=True)
            server.serve_forever()
