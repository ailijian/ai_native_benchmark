"""Independent D01 rating schema; the shared checkpoint accepts this validator."""

def validate(score, alias):
    keys = {'alias','scores','total','evidence','persistence','burden','interaction_evidence','uncertainty'}
    if set(score) != keys or score['alias'] != alias:
        raise ValueError('wrong anonymous identity or result fields')
    values = score['scores']
    if len(values) != 5 or any(v is not None and (type(v) is not int or v not in range(0,21,5)) for v in values):
        raise ValueError('invalid design score')
    total = sum(values) if None not in values else None
    if score['total'] != total or (total is not None and type(score['total']) is not int):
        raise ValueError('incorrect total')
    if not isinstance(score['evidence'],list) or len(score['evidence'])!=5 or not all(
        isinstance(v,str) and v.strip() for v in [*score['evidence'],score['uncertainty'],score['interaction_evidence']]):
        raise ValueError('missing visual or interaction evidence')
    if score['persistence'] not in ('pass','fail','unobserved') or score['burden'] not in ('usual','extra_steps','unobserved'):
        raise ValueError('invalid task observation')
    return score

DIMENSIONS=('产品设计合理性','信息层级与布局','交互一致性','视觉品质','设计表现力')

def normalize(raw,alias):
    """Accept arrays or exactly named dimensions without changing a judgment."""
    score=dict(raw)
    for key in ('scores','evidence'):
        v=raw[key]
        if isinstance(v,dict):
            english=('product_design','information_hierarchy_layout','interaction_consistency','visual_quality','design_expression')
            spelled_out=english[:-1]+('design_expressiveness',)
            order=next((keys for keys in (DIMENSIONS,english,spelled_out) if set(v)==set(keys)),())
            if set(v)!=set(order):
                raise ValueError('ambiguous dimension map')
            score[key]=[v[k] for k in order]
    return validate(score,alias)
