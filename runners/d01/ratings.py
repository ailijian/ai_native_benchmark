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
