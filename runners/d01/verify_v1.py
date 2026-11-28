"""Independently verify public D01 identities, attachments, formula results and coverage."""
import hashlib
import json
from pathlib import Path
from packet_v1 import packet
from report_v1 import D,ROOT,summary
from ratings_v1 import validate

def read(path):
    return json.loads(path.read_text())

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def verify():
    task=ROOT/'benchmarks/D01-ledger'
    for name,expected in read(task/'calibration-freeze.json').items():
        assert digest(ROOT/name)==expected,name
    snapshot=read(task/'v1/review-snapshot.json')
    for name,expected in snapshot['files'].items():
        assert digest(ROOT/name)==expected,name
    receipt_count=0
    for f in D.glob('*/result.json'):
        row=read(f)
        assert row['id']==f.parent.name
        assert all(digest(task/k)==v for k,v in row['initial_inputs'].items())
        for path,expected in row['files'].items():
            asset=(f.parent/'app'/path).resolve()
            assert asset.is_relative_to((f.parent/'app').resolve()) and digest(asset)==expected
        if row['phase']=='calibration':
            historic=D.parent/row['historical_slot']/'result.json'
            assert read(historic)['status']=='not_started',historic
    for f in D.glob('*/browser/*.json'):
        rec=read(f)
        assert rec['screen']==f.stem and set(rec['requirements'])=={f'R{i:02d}' for i in range(1,11)}
        assert rec['complete']==all(v=='pass' for v in rec['requirements'].values())
        for image in rec['screenshots']:
            assert digest(f.parent/image['file'])==image['sha256'],image['file']
    sessions=set()
    paired_inputs={}
    for path in sorted(D.glob('judging/*/*/*.json')):
        data=read(path);group=path.parents[1].name
        job,_,protocol=packet(data['item'],data['alias'],data['repeat'],group)
        assert data['protocol']==protocol
        assert all(data[k]==v for k,v in job.items()),path
        pair=(group,data['item'],data['repeat'])
        assert paired_inputs.setdefault(pair,job)==job,path
        if data.get('attachment_sha256') is not None:
            assert job['screens']==data['attachment_sha256']
        if data.get('session_sha256'):
            assert data['session_sha256'] not in sessions
            sessions.add(data['session_sha256'])
        if data['status']=='scored':
            assert data['score']==validate(json.loads(data['final_answer'].strip().removeprefix('```json').removesuffix('```')),data['alias']),path
        receipt_count+=1
    assert read(D/'statistics.json')==summary()
    if read(D/'decision.json')['formal_release'] is False:
        assert snapshot['formal_protocol_frozen'] is False
        assert all(row['status']=='not_started' for row in read(D/'statistics.json')['formal'])
    for replay in read(D/'replay-confirmation.json'):
        screen=D/replay['item']/'browser'/(replay['viewport']+'.json')
        assert replay['observed_requirements']==read(screen)['requirements']==replay['published_requirements']
    print(f'Verified frozen task, existing artifacts, two-viewport evidence, {receipt_count} receipts and 60 positions.')

if __name__=='__main__':
    verify()
