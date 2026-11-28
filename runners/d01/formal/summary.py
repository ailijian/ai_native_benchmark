"""Recompute the formal D01 index from the published generation, browser and judge receipts."""
import argparse
import hashlib
import json
import statistics
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / 'results/D01/formal'
PLAN = ROOT / 'benchmarks/D01-ledger/v1/order.json'
DIMS = ('产品设计合理性', '信息层级与布局', '交互一致性', '视觉品质', '设计表现力')
MODELS = {'C-H':'GPT-6 Astra','C-L':'GPT-5.6 Sol','Q-H':'Qwen3.8-Max','Q-L':'Qwen3.8-Flash'}
FLOW = ('N0','L0','PB1')
SCREENS = ('desktop','mobile')
REQUIREMENTS = tuple(f'R{i:02}' for i in range(1,11))
TASKS = tuple(f'T{i:02}' for i in range(1,8))
COUNTED_ACTIONS = {'click', 'fill', 'select', 'key', 'reopen', 'fresh'}

def read(path):
    return json.loads(path.read_text())

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def describe(values):
    if not values:
        return {'n':0}
    return {'n':len(values),'mean':statistics.mean(values),'median':statistics.median(values),
            'min':min(values),'max':max(values),'sample_sd':statistics.stdev(values) if len(values)>1 else None}

def cell(slot,snap):
    name=slot['id']
    directory=DATA/name
    row={**slot,**snap,'complete_function':None,'within_budget_complete':None,
         'viewports':{},'judges':{},'scoreable':False,'paired':None}
    if not snap['generation_evidence']:
        return row
    generation=read(directory/'result.json')
    assert (generation['id'],generation['config'],generation['workflow'])==(name,slot['config'],slot['workflow'])
    row.update(status=generation['status'],seconds=generation['seconds'],usage=generation['usage'],
               runtime_assets=len(generation['files']),index_present='index.html' in generation['files'])
    if snap['browser_evidence']:
        for side in SCREENS:
            actual=read(directory/'browser'/(side+'.json'))
            assert actual['screen']==side and set(actual['requirements'])==set(REQUIREMENTS)
            action_counts = Counter((event['task'], event['purpose']) for event in actual['events']
                                    if event['action'] in COUNTED_ACTIONS)
            row['viewports'][side]={'requirements':actual['requirements'],'actions':actual['actions'],
                                     'tasks':{k:z['status'] for k,z in actual['results'].items()},
                                     'actions_by_task':{task:{purpose:action_counts[task,purpose]
                                                        for purpose in ('task','verification','setup')}
                                                        for task in TASKS if task in actual['results']},
                                     'screenshots':len(actual['screenshots'])}
        row['scoreable']=bool(snap.get('anonymous_evidence_available'))
        row['complete_function']=all(v=='pass' for s in row['viewports'].values() for v in s['requirements'].values())
        row['within_budget_complete']=row['complete_function'] and row['status']=='generated'
    for judge in snap['judge_receipts']:
        receipt=read(directory/'design'/(judge+'.json'))
        score=receipt.get('score') if receipt['status']=='scored' else None
        if score:
            assert len(score['scores'])==5 and all(type(n) is int and n in (0,5,10,15,20) for n in score['scores'])
            assert score['total']==sum(score['scores'])
        row['judges'][judge]={'status':receipt['status'],'score':score['scores'] if score else None,
                              'total':score['total'] if score else None,'seconds':receipt.get('seconds'),
                              'usage':receipt.get('usage',{})}
    if set(row['judges'])=={'Astra','Terra'} and all(v['status']=='scored' for v in row['judges'].values()):
        a,b=(row['judges'][j] for j in ('Astra','Terra'))
        differences=[abs(x-y) for x,y in zip(a['score'],b['score'])]
        delta=abs(a['total']-b['total'])
        row['paired']={'mean_dimensions':[(x+y)/2 for x,y in zip(a['score'],b['score'])],
                       'mean_total':(a['total']+b['total'])/2,'total_gap':delta,
                       'large_dimension_gaps':[i+1 for i,d in enumerate(differences) if d>=10],
                       'score_disagreement':delta>15 or max(differences)>=10}
    return row

def group(rows):
    evaluated=[r for r in rows if r['complete_function'] is not None]
    pairs=[r['paired'] for r in rows if r['paired']]
    costs={}
    for key in ('input_tokens','cached_input_tokens','output_tokens','credits','message_credits_observed'):
        vals=[r['usage'][key] for r in rows if r.get('usage',{}).get(key) is not None]
        if vals:costs[key]={**describe(vals),'sum':sum(vals)}
    by_req={side:{req:dict(Counter(r['viewports'][side]['requirements'][req] for r in evaluated))
                  for req in REQUIREMENTS} for side in SCREENS}
    task_results = {}
    for screen in SCREENS:
        views = [r['viewports'][screen] for r in evaluated]
        task_results[screen] = {}
        for task in TASKS:
            statuses = Counter(v['tasks'].get(task,'not_run') for v in views)
            task_results[screen][task] = {
                'status_counts':dict(statuses),
                'actions_on_passed_replays':{
                    purpose:describe([v['actions_by_task'][task][purpose] for v in views
                                      if v['tasks'].get(task)=='pass'])
                    for purpose in ('task','verification','setup')}
            }
    return {'planned':len(rows),'started':sum(r['status']!='not_started' for r in rows),
            'generated':sum(r['status']=='generated' for r in rows),'status_counts':dict(Counter(r['status'] for r in rows)),
            'evaluated':len(evaluated),'both_screens_complete':sum(r['complete_function'] for r in evaluated),
            'within_budget_complete':sum(r['within_budget_complete'] for r in evaluated),
            'scoreable':sum(r['scoreable'] for r in rows),'paired':len(pairs),
            'design':{'mean_totals':describe([p['mean_total'] for p in pairs]),
                      'dimensions':[describe([p['mean_dimensions'][i] for p in pairs]) for i in range(5)],
                      'score_disagreements':sum(p['score_disagreement'] for p in pairs),
                      'individual':{j:describe([r['judges'][j]['total'] for r in rows if r['judges'].get(j,{}).get('total') is not None]) for j in ('Astra','Terra')}},
            'requirements':by_req,'task_results':task_results,
            'actions':{side:{kind:describe([r['viewports'][side]['actions'][kind] for r in evaluated])
                             for kind in ('task','verification','setup')} for side in SCREENS},
            'seconds':describe([r['seconds'] for r in rows if r.get('seconds') is not None]),'usage':costs}

def calculate():
    plan=read(PLAN)['formal'];snapshot=read(DATA/'snapshot.json')
    entries=snapshot['entries']
    assert len(entries)==len(plan)==60 and set(entries)=={p['id'] for p in plan}
    rows=[cell(p,entries[p['id']]) for p in plan]
    return {'generation_version':'D01-Generation/1.0','evaluation_version':'D01-Evaluation/1.1',
            'snapshot_utc':snapshot['observed_utc'],'totals':group(rows),
            'groups':[{'config':c,'workflow':w,**group([r for r in rows if r['config']==c and r['workflow']==w])} for c in MODELS for w in FLOW],
            'rows':rows}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--check',action='store_true');args=p.parse_args()
    result=calculate();out=DATA/'statistics.json'
    if args.check:
        if read(out)!=result:raise SystemExit('public formal summary mismatch')
        print('Reconciled 60 formal positions.')
    else:
        out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
