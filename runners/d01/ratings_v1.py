"""Read the judge's explicit fields. Extra fields and structured prose stay in the original receipt."""
import json
from ratings import normalize

FACTS = ('month_entry','narrow_layout')
OBS = {'confirmed_defect','no_confirmed_defect','unobserved'}

def validate(raw,alias):
    keys = ('alias','scores','total','evidence','persistence','burden','interaction_evidence','uncertainty')
    core = {}
    for key in keys:
        value = raw.get(key)
        if value is None and key in ('burden','interaction_evidence','uncertainty') and isinstance(raw.get('interaction'),dict):
            value = raw['interaction'].get(key)
        if key in ('interaction_evidence','uncertainty') and isinstance(value,(list,dict)) and value:
            value = json.dumps(value,ensure_ascii=False)
        core[key] = value
    score = normalize(core,alias)
    for key in FACTS:
        if raw.get(key) not in OBS:
            raise ValueError('missing fact observation: '+key)
        score[key] = raw[key]
    return score
