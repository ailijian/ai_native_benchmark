const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=v=>click('.tab[data-view='+v+']','进入'+({report:'报表',list:'账单',add:'记一笔'})[v]);
  const home=async()=>{if(!await loc('.report-total .value').isVisible())await tab('report');};
  const ledger=async()=>{if(!await loc('#q-keyword').isVisible())await tab('list');};
  const find=async row=>{await ledger();await type('#q-keyword',row.note,'按备注查找');await s.observed(within('.bill-item',row.note),'匹配账单');};
  const chip=(k,v)=>s.click(within('#f-'+k+' .chip',v),'选择'+v);
  const selected=k=>loc('#f-'+k+' [aria-checked=true]').innerText();
  return buildRecipe(s,{
    home,total:'.report-total .value',add:()=>tab('add'),amount:'#f-amount',date:'#f-date',note:'#f-note',
    submit:'#btn-save',errorFor:{amount:'#err-amount',date:'#err-date'},close:()=>tab('list'),
    category:(n,v)=>s.money(within('.bar-row',n).locator('.bar-value'),v,n),
    member:(n,v)=>s.money(within('.bar-row',n).locator('.bar-value'),v,n),
    countInitial:async()=>{await ledger();await choose('#q-month','2026-11','筛选11月');
      await s.check(/12\s*笔/.test(await s.observed(loc('#list-summary'),'11月账单数')),'仍有12笔账单');},
    set:{category:v=>chip('categories',v),member:v=>chip('members',v)},
    read:{category:()=>selected('categories'),member:()=>selected('members')},
    find,edit:async row=>{await find(row);await s.click(within('.bill-item',row.note),'修改账单');},
    month:v=>choose('#r-month',v,'报表月份'),
    otherMonthPaths:{ledger:{select:async v=>{await ledger();await choose('#q-month',v,'账单月份');},total:()=>loc('#list-summary strong:last-child')}}
  });
};
