"""Validate the five existing design scores plus explicit observations of two known UI facts."""
from ratings import normalize
FACTS = ('month_entry','narrow_layout')
OBS = {'confirmed_defect','no_confirmed_defect','unobserved'}

def validate(raw,alias):
    core = {k:v for k,v in raw.items() if k not in FACTS}
    score = normalize(core,alias)
    for key in FACTS:
        if raw.get(key) not in OBS:
            raise ValueError('missing fact observation: '+key)
        score[key] = raw[key]
    return score
