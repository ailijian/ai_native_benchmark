const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=(id,label)=>click('.tab-btn[data-tab="'+id+'"]',label);
  const home=async()=>{if(!await loc('.total-amount').isVisible())await tab('stats','统计');};
  const bills=async()=>{if(!await loc('#f-query').isVisible())await tab('bills','账单');};
  const row=r=>within('#bill-results .bill-item',r.note);
  const find=async r=>{await bills();if(await loc('#f-query').inputValue()!==r.note)await type('#f-query',r.note,'按备注查找');await s.observed(row(r),'匹配账单');};
  const chooseChip=async(kind,v)=>{const t=loc('[data-action=rec-'+kind+'][data-value="'+v+'"]');if(!await t.evaluate(el=>el.classList.contains('selected')))await s.click(t,'选择'+v);};
  const money=s.money.bind(s);
  s.money=async(target,expected,label)=>{
    if(s.task!=='month-bills')return money(target,expected,label);
    const ym=await loc('#f-month').inputValue(),m=Number(ym.slice(-2));
    for(const head of await target.locator('.day-head > span:first-child').all())await s.check((await s.observed(head,'账单日期分组')).startsWith(m+'月'),'账单日期属于 '+ym);
    const amounts=target.locator('.bill-amount');await s.check(await amounts.count()===12,'本月筛出12笔账单');
    let cents=0;
    for(const el of await amounts.all()){
      const val=(await s.observed(el,'单笔支出')).replaceAll(',','').match(/^¥(\d+)\.(\d{2})$/);
      await s.check(Boolean(val),'金额显示至分');cents+=Number(val[1])*100+Number(val[2]);
    }
    await s.check(cents===expected,label+' 可见账单合计 '+(cents/100).toFixed(2));
  };
  return buildRecipe(s,{
    home,total:'.total-amount',add:()=>tab('record','记一笔'),amount:'#ed-amount,#rec-amount',date:'#ed-date,#rec-date',note:'#ed-note,#rec-note',submit:'[data-action=save-record],[data-action=modal-save]',
    close:async()=>{if(await loc('button[data-action=modal-close]').isVisible())await click('button[data-action=modal-close]','关闭修改');else await home();},
    errorFor:{amount:'[data-err=amount]',date:'[data-err=date]'},set:{category:v=>chooseChip('cat',v),member:v=>chooseChip('member',v)},
    read:{category:async()=>(await loc('[data-action=ed-cat].selected').innerText()).trim().split(/\s+/).at(-1),member:()=>loc('[data-action=ed-member].selected').evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim())},
    category:(n,v)=>s.money(within('.rank-row',n).locator('.rank-amount'),v,n),member:(n,v)=>s.money(within('.rank-row',n).locator('.rank-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.total-sub'),'当月笔数')),'仍有12笔');},
    find,edit:async r=>{await find(r);await s.click(row(r).locator('.bill-note'),'修改账单');},month:v=>click('[data-action=month-'+(v==='2026-10'?'prev':'next')+']','统计月份'),
    otherMonthPaths:{bills:{select:async v=>{await bills();await choose('#f-month',v,'筛选账单月份');},total:()=>loc('#bill-results')}}
  });
};
