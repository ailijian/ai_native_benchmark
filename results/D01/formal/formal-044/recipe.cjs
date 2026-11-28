const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const home=async()=>{if(!await loc('.hero-total').isVisible())await click('[data-tab=overview]','概览');};
  const bills=async()=>{if(!await loc('#flt-kw').isVisible())await click('[data-tab=list]','明细');};
  const find=async row=>{await bills();if(await loc('#flt-kw').inputValue()!==row.note)await type('#flt-kw',row.note,'按备注查找');await s.observed(within('.exp-item',row.note),'匹配账单');};
  const chip=(kind,v)=>click(`[data-group="${kind}"][data-val="${v}"]`,'选择'+v);
  const selected=kind=>loc(`[data-group="${kind}"].on`).innerText();
  // The month filter shows individual bills and dated groups. Sum the visible currency amounts in integer fen.
  const money=s.money.bind(s);
  s.money=async(target,expected,label)=>{
    if(s.task!=='month-bills')return money(target,expected,label);
    const ym=await loc('#flt-month').inputValue();const month=Number(ym.slice(-2));
    const groups=target.locator('.day-head span:first-child');
    for(const header of await groups.all())await s.check((await s.observed(header,'账单日期')).startsWith(month+'月'),'账单日期属于 '+ym);
    const entries=target.locator('.exp-item .li-amt');await s.check(await entries.count()===12,'本月显示12笔明细');
    let cents=0;for(const amount of await entries.all()){
      const shown=await s.observed(amount,'单笔支出');const matched=shown.replaceAll(',','').match(/^(?:¥|￥)?\s*(\d+)\.(\d{2})$/);
      await s.check(!!matched,'单笔金额显示至分');cents+=Number(matched[1])*100+Number(matched[2]);
    }
    await s.check(cents===expected,label+' 可见明细合计 '+(cents/100).toFixed(2));
  };
  return buildRecipe(s,{
    home,total:'.hero-total',add:()=>click('#btn-add','记一笔'),amount:'#f-amount',date:'#f-date',note:'#f-note',submit:'#f-save',
    errorFor:{amount:'[data-err=amount]',date:'[data-err=date]'},close:()=>click('#sheet-close','关闭表单'),
    set:{category:v=>chip('category',v),member:v=>chip('member',v)},read:{category:()=>selected('category'),member:()=>selected('member')},
    category:(n,v)=>s.money(within('.stat-row',n).locator('.stat-amt'),v,n),member:(n,v)=>s.money(within('.stat-row',n).locator('.stat-amt'),v,n),
    countInitial:async()=>{await home();await s.check(/12\s*笔/.test(await s.observed(loc('.hero-top'),'月度笔数')),'仍有12笔账单');},
    find,edit:async row=>{await find(row);await s.click(within('.exp-item',row.note),'打开账单修改');},month:v=>click(v==='2026-10'?'#month-prev':'#month-next','切换月份'),
    otherMonthPaths:{bills:{select:async v=>{await bills();await choose('#flt-month',v,'明细月份');},total:()=>loc('#detail-list')}}
  });
};
