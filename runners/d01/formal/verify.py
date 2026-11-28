"""Verify formal file identities, evidence coverage, score bindings and group accounting."""
import json
import re
import sys
from pathlib import Path

from summary import DATA, ROOT, PLAN, REQUIREMENTS, SCREENS, calculate, read, sha

def verify():
    freeze=read(ROOT/'benchmarks/D01-ledger/formal/freeze.json')
    for path,expected in freeze['inputs_and_objective_acceptance'].items():
        assert sha(ROOT/path)==expected,path
    assert read(DATA/'statistics.json')==calculate()
    snapshot=read(DATA/'snapshot.json')['entries']
    plan=read(PLAN)['formal']
    for block in range(1,6):
        slots=[s for s in plan if s['block']==block]
        assert len(slots)==12 and len({(s['config'],s['workflow']) for s in slots})==12
    sessions=set()
    counts={'applications':0,'browser_receipts':0,'screenshots':0,'judge_receipts':0}
    for slot in plan:
        n=slot['id'];d=DATA/n;s=snapshot[n]
        if not s['generation_evidence']:
            assert not s['browser_evidence'] and not s['judge_receipts']
            continue
        g=read(d/'result.json')
        assert g['generation_protocol']==freeze['generation_protocol'] and g['limit_seconds']==freeze['generation_wall_seconds']
        assert g['requested_effort']==freeze['requested_effort'] and g['requested_model']==freeze['configurations'][slot['config']]
        for f,h in g['initial_inputs'].items():assert sha(ROOT/'benchmarks/D01-ledger'/f)==h,n
        root=(d/'app').resolve()
        for f,h in g['files'].items():
            p=(root/f).resolve();assert p.is_relative_to(root) and sha(p)==h,(n,f)
        counts['applications']+=int('index.html' in g['files'])
        if not s['browser_evidence']:continue
        for view,size in [('desktop',(1440,900)),('mobile',(390,844))]:
            b=read(d/'browser'/(view+'.json'));assert b['screen']==view and (b['viewport']['width'],b['viewport']['height'])==size
            assert b['complete']==all(b['requirements'][key]=='pass' for key in REQUIREMENTS)
            assert b['actions']=={k:sum(e.get('purpose')==k and e['action'] in ('click','fill','select','key','reopen','fresh') for e in b['events']) for k in ('task','verification','setup')}
            counts['browser_receipts']+=1
            for shot in b['screenshots']:
                assert re.fullmatch(view+'-[a-zA-Z0-9-]+.png',shot['file'])
                assert sha(d/'browser'/shot['file'])==shot['sha256']
                counts['screenshots']+=1
        packets=[]
        for j in s['judge_receipts']:
            sys.path.insert(0,str(ROOT/'runners/d01/evaluation11'))
            from packet11 import prepare
            from scoring import score,parse_answer,verify_native
            raw=read(d/'design'/(j+'.json'));source=d/'browser/anonymous.json'
            if source.is_file():
                from anonymous import bundle
                assert read(source)==bundle(d/'browser')
            meta,_,_,protocol=prepare(source if source.is_file() else d/'browser',raw['alias'])
            assert raw['protocol']==protocol and all(raw[k]==v for k,v in meta.items())
            if raw['status']=='scored':
                verify_native(raw,j,meta)
                assert raw['score']==score(parse_answer(raw['final_answer']),raw['alias'])
            elif raw['status']=='unusable_response':
                assert 'score' not in raw
                if raw.get('final_answer'):
                    try:
                        verify_native(raw,j,meta)
                        score(parse_answer(raw['final_answer']),raw['alias'])
                    except ValueError:
                        pass
                    else:
                        raise AssertionError((n,j,'valid response marked unusable'))
            if raw.get('session_sha256'):
                assert raw['session_sha256'] not in sessions;sessions.add(raw['session_sha256'])
            packets.append(meta);counts['judge_receipts']+=1
        assert len(packets)<=2 and (not packets or all(p==packets[0] for p in packets))
    return counts

if __name__=='__main__':print(json.dumps(verify()))
