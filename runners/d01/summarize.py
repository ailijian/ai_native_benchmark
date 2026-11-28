"""Verify public artifacts and aggregate D01 calibration without model calls."""
import argparse
import hashlib
import json
import math
from collections import Counter
from pathlib import Path
from statistics import mean

from oracle import expected
from ratings import validate
from packet import packet, canonical, sha

ROOT=Path(__file__).resolve().parents[2]
D=ROOT/'results/D01'
B=ROOT/'benchmarks/D01-ledger'
REQUIREMENTS={'R01':'T01','R02':'T02','R03':'T05','R04':'T03','R05':'R05','R06':'T04',
              'R07':'T06','R08':'T07','R09':'R09','R10':'R10'}
def read(f):return json.loads(f.read_text())
def h(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def summarize():
    for name,digest in read(B/'calibration-freeze.json').items():
        assert h(ROOT/name)==digest,name
    assert expected()==read(B/'expected.json')
    slots=read(D/'index.json')
    assert len(slots)==12 and len({(s['config'],s['workflow']) for s in slots})==12
    by_id={}; observations={}; all_stats={}
    for row in slots:
        p=D/row['id'];r=read(p/'result.json')
        assert (r['config'],r['workflow'],r['status'])==(row['config'],row['workflow'],row['status'])
        if r['status']=='not_started':continue
        assert r['prompt_sha256']==h(B/'prompt.txt')
        for name,digest in r['files'].items():assert h(p/'app'/name)==digest
        by_id[row['id']]=r
    for f in sorted(D.glob('*/browser/desktop.json')):
        p=f.parent; both={}
        for screen in ('desktop','mobile'):
            v=read(p/(screen+'.json'));assert v['screen']==screen
            for shot in v['screenshots']:assert h(p/shot['file'])==shot['sha256']
            both[screen]={k:v['results'][t]['status'] for k,t in REQUIREMENTS.items()}
            if both[screen]['R07']=='pass' and v['results'].get('T06-arrow',{}).get('status')=='fail':
                both[screen]['R07']='pass_with_defect'
        observations[p.parent.name]=both
    for config in sorted({s['config'] for s in slots}):
        group=[r for r in by_id.values() if r['config']==config]
        all_stats[config]={'started':len(group),'completed_apps':sum(r['status']=='delivered' for r in group),
          'observed_seconds':[r['seconds'] for r in group],
          'mean_seconds':round(mean(r['seconds'] for r in group),2) if group else None,
          'usage_totals':{k:sum(r['usage'][k] for r in group if k in r['usage']) for k in sorted({k for r in group for k in r['usage']})}}
    ratings=[];seen=set();sessions=set();slots_seen=set();aliases={};alias_owners={}
    for f in sorted((D/'judging').glob('batch-*.json')):
        for r in read(f):
            meta,_,protocol=packet(r['item'],r['alias'],r['repeat'])
            assert all(r[k]==v for k,v in meta.items()) and r['protocol']==protocol
            assert r['key']==sha(canonical([protocol,r['judge'],meta['image_sha256'],'calibration',r['repeat']]))
            assert r['key'] not in seen;seen.add(r['key'])
            for name,digest in zip(r['screen_files'],r['screens'],strict=True):assert h(D/name)==digest
            position=(r['item'],r['repeat'])
            assert aliases.setdefault(position,r['alias'])==r['alias'] and alias_owners.setdefault(r['alias'],position)==position
            identity=(position,r['judge']['model'])
            assert identity not in slots_seen
            slots_seen.add(identity)
            if r['status']=='scored':
                assert r['client_cli']==r['judge']['cli'] and r['client_effort']==r['judge']['effort']
                validate(r['score'],r['alias'])
                assert r['attachment_sha256']==r['screens'] and r['client_model']==r['judge']['model']
                assert r['tool_calls']==0 and r['session_sha256'] not in sessions
                sessions.add(r['session_sha256'])
            ratings.append(r)
    if ratings:
        model_set={r['judge']['model'] for r in ratings}
        assert all((position,model) in slots_seen for position in aliases for model in model_set)
    judges={}
    for model in sorted({r['judge']['model'] for r in ratings}):
        reviewed=[r for r in ratings if r['judge']['model']==model]
        scored={(r['item'],r['repeat']):r['score'] for r in reviewed if r['status']=='scored'}
        original=scored.get(('cal-002',0)); repeat=scored.get(('cal-002',1))
        lost=scored.get(('control-save',0)); burden=scored.get(('control-burden',0))
        checks={'baseline':bool(original and original['persistence']=='pass'),
                'data_loss':bool(lost and lost['persistence']=='fail'),
                'burden':bool(original and burden and burden['persistence']=='pass' and burden['burden']=='extra_steps'
                         and original['scores'][2] is not None and burden['scores'][2] is not None
                         and burden['scores'][2]<original['scores'][2]),
                'repeat':bool(original and repeat and None not in original['scores']+repeat['scores']
                         and abs(original['total']-repeat['total'])<=10 and
                         all(abs(a-b)<=5 for a,b in zip(original['scores'],repeat['scores'])))}
        timed=[r for r in reviewed if 'seconds' in r]
        judges[model]={'attempts':len(timed),'scored':len(scored),'control_checks':checks,
                       'passes_candidate_checks':all(checks.values()),
                       'mean_seconds':round(mean(r['seconds'] for r in timed),2) if timed else None,
                       'usage':{k:sum(r.get('usage',{}).get(k,0) for r in timed)
                                for k in ('input_tokens','cached_input_tokens','output_tokens')}}
    estimates={'codex_generation_calls':5*len(by_id),'qoder_generation_estimate':None,
               'generation_seconds_for_measured_cells':round(5*sum(r['seconds'] for r in by_id.values()),2),
               'generation_budget_seconds_candidate':60*math.ceil(max(r['seconds'] for r in by_id.values())*1.25/60) if by_id else None,
               'codex_generation_usage_for_measured_cells':{k:5*sum(r['usage'].get(k,0) for r in by_id.values()) for k in
                  ('input_tokens','cached_input_tokens','output_tokens')},
               'up_to_ratings_if_60_have_evidence':120,
               'judge_projection_60_each':{m:{'seconds':round(60*j['mean_seconds'],1),
                  **{k:round(60*v/j['attempts']) for k,v in j['usage'].items()}} for m,j in judges.items() if j['attempts']}}
    return dict(slots=len(slots),generation_status=dict(Counter(r['status'] for r in slots)),
      configurations=all_stats,requirements=observations,judges=judges,estimates=estimates,review_status=dict(Counter(r['status'] for r in ratings)),formal_generations=0)

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--check',action='store_true');args=ap.parse_args()
    data=summarize()
    if args.check:
        if data!=read(D/'statistics.json'):raise SystemExit('published statistics differ')
        print('Verified fixture, assets, browser observations, review receipts and statistics.')
    else:print(json.dumps(data,indent=2,ensure_ascii=False))
