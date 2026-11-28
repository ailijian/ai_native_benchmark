const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=(name,label)=>click('.tab[data-tab="'+name+'"]',label);
  const home=async()=>{if(!await loc('#report-total').isVisible())await tab('report','月报');};
  const bills=async()=>{if(!await loc('#inp-search').isVisible())await tab('bills','账单');};
  const find=async row=>{await bills();if(await loc('#inp-search').inputValue()!==row.note)await type('#inp-search',row.note,'按备注查找');await s.observed(within('#bills-list .bill-item',row.note),'匹配账单');};
  const editing=()=>loc('#edit-modal').isVisible();
  const close=async()=>{if(await editing())await click('#edit-modal button[data-close]','关闭编辑');else await home();};
  const money=s.money.bind(s);
  s.money=async(target,expected,label)=>{
    if(s.task!=='month-bills')return money(target,expected,label);
    const ym=await loc('#sel-month').inputValue(),month=Number(ym.slice(-2));
    for(const header of await target.locator('.day-head > span:first-child').all()){
      const display=await s.observed(header,'日期分组');
      await s.check(display.startsWith(month+'月')||(month===11&&['今天','昨天','前天'].includes(display)),'显示日期属于 '+ym);
    }
    const entries=target.locator('.bill-amt');await s.check(await entries.count()===12,'筛出本月12笔明细');
    let sum=0;
    for(const entry of await entries.all()){
      const value=(await s.observed(entry,'账单金额')).replaceAll(',','').match(/^￥(\d+)\.(\d{2})$/);
      await s.check(Boolean(value),'账单金额显示至分');sum+=Number(value[1])*100+Number(value[2]);
    }
    await s.check(sum===expected,label+' 可见明细合计 '+(sum/100).toFixed(2));
  };
  const both=k=>()=>s.page.locator('#edit-'+k+':visible, #inp-'+k+':visible').last();
  return buildRecipe(s,{
    home,add:()=>tab('record','记一笔'),total:'#report-total',amount:both('amount'),date:both('date'),note:both('note'),
    submit:()=>s.page.locator('#record-form:visible button[type=submit], #edit-form:visible button[type=submit]').last(),
    close,errorFor:{amount:'#err-amount',date:'#err-date'},
    set:{category:async v=>s.click(within((await editing()?'#edit-cat-chips':'#cat-chips')+' .chip',v),'选择类别 '+v)},
    read:{category:()=>loc('#edit-cat-chips .chip.active span:last-child').innerText()},
    category:(n,v)=>s.money(within('#cat-legend .legend-item',n).locator('.legend-val b'),v,n),
    member:(n,v)=>s.money(within('#member-stats .mstat',n).locator('.mstat-head > span:last-child'),v,n),
    memberField:both('member'),
    countInitial:async()=>{await home();await s.check(/12\s*笔/.test(await s.observed(loc('#report-meta'),'月报笔数')),'仍有12笔账单');},
    find,edit:async row=>{await find(row);await s.click(within('#bills-list .bill-item',row.note),'编辑匹配账单');},
    month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月报月份'),
    otherMonthPaths:{bills:{select:async v=>{await bills();await choose('#sel-month',v,'账单月份');},total:()=>loc('#bills-list')}}
  });
};
