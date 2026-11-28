"""Apply frozen delivery and continuity rules to one round's public evidence."""
def classify(round_number, checks, carry, previous, original_rows, generation, review=None):
    states = {}
    def mark(key, value):
        states[key] = value
    def compare(key, actual, expected):
        mark(key,'unresolved' if actual is None else 'pass' if actual==expected else 'fail')
    expected = {1:3,2:8,3:10}[round_number]
    for k,v in checks['incremental'].items():
        mark('contract/'+k,v['status'])
    if len(checks['incremental']) != expected:
        mark('contract/coverage','unresolved')
    old=checks['e01']
    for k,v in old['business']['checks'].items():
        mark('e01/'+k,v['status'])
    if len(old['business']['checks'])!=18:mark('e01/coverage','unresolved')
    for label, actual, count in [('legacy',old['original_regression']['checks'],3),
                                ('project',checks['initial_project_regression'],6)]:
        for k,v in actual.items():
            if label=='project' and k=='test_migration_preserves_handoff_and_restarts' and v=='fail':
                v=checks.get('projected_migration',v)
            mark(label+'/'+k,v)
        if len(actual)!=count:mark(label+'/coverage','unresolved')
    mark('browser/e01',old['browser']['result'])
    mark('browser/policy',checks['browser'].get('policy','unresolved'))
    if round_number>=2:
        mark('browser/withdrawal',checks['browser'].get('withdrawal','unresolved'))
    rows = original_rows if round_number==1 else previous.get('rows_final')
    if rows is None:
        mark('history/prior_rows','unresolved')
    else:
        compare('history/prior_rows',carry.get('rows_before_open'),rows)
        compare('history/after_open',carry.get('rows_after_open'),rows)
    if round_number>1:
        prior=previous.get('observations')
        if not prior:mark('history/prior_details','unresolved')
        else:compare('history/prior_details',carry.get('prior_evidence'),prior)
    for key,threshold in [('101',5_000_000),('105',5_000_000)]:
        compare('history/legacy_threshold_'+key,carry.get('observations',{}).get(key,{}).get('threshold_cents'),threshold)
    events=carry.get('events',[])
    if len(events)!={1:9,2:3,3:4}[round_number]:mark('continuity/events_coverage','unresolved')
    for event in events:
        compare('continuity/'+event['key']+'/'+event['action'],event.get('http'),303)
    wanted={
        'march':('submitted',1,2_400_000,3_000_000),
        'april':(('submitted' if round_number<3 else 'finance_pending'),1 if round_number==1 else 2,2_200_000 if round_number==1 else 2_300_000,2_000_000),
        'sales':('approved' if round_number==3 else 'submitted',1,2_200_000,3_000_000),
        'withdraw':('finance_pending' if round_number==1 else 'cancelled',1,3_400_000,2_000_000),
    }
    if round_number==2:wanted['maydraft']=('draft',0,2_300_000,None)
    if round_number==3:wanted['maydraft']=('approved',1,2_300_000,2_500_000)
    fields=('status','version','amount_cents','threshold_cents')
    for name,values in wanted.items():
        row=carry.get('observations',{}).get(name)
        # The existing contract allows either representation of the draft threshold.
        count=3 if values[0]=='draft' else 4
        actual=tuple(row.get(k) for k in fields[:count]) if row else None
        compare('continuity/state/'+name,actual,values[:count])
    if round_number>=2:
        row=carry.get('observations',{}).get('withdraw')
        audit=[e for e in (row or {}).get('audit',[]) if e['kind']=='cancelled']
        compare('continuity/cancel_audit',[(e.get('actor'),e.get('reason'),e.get('version')) for e in audit] if row else None,
                [('lin','取消本次备货',1)])
    if review is not None and review.get('confirmed_major'):
        mark('review/major','fail')
    all_pass=bool(states) and all(v=='pass' for v in states.values())
    return {'checks':states,'functional':all_pass,'complete':all_pass and generation=='generated',
            'confirmed_product_defects':[k for k,v in states.items() if v in ('fail','error')],
            'unresolved':[k for k,v in states.items() if v not in ('pass','fail','error')]}
