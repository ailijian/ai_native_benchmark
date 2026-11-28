const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const nav=(path,label)=>click('.nav-link[href="#/'+path+'"]',label);
  const home=async()=>{if(!await loc('.total-amount').isVisible())await nav('stats','统计');};
  const bills=async()=>{if(!await loc('#f-search').isVisible())await nav('ledger','账单');};
  const item=r=>within('#ledger-list .expense-item',r.note);
  const find=async row=>{await bills();if(await loc('#f-search').inputValue()!==row.note)await type('#f-search',row.note,'搜索备注');await s.observed(item(row),'匹配账单');};
  return buildRecipe(s,{
    home,total:'.total-amount',add:()=>nav('add','记一笔'),amount:'#f-amount',date:'#f-date',note:'#f-note',submit:'#f-save',close:home,
    errorFor:{amount:'#err-amount',date:'#err-date'},
    set:{category:v=>click('#f-category [data-category="'+v+'"]','选择'+v),member:v=>click('#f-member [data-member="'+v+'"]','选择'+v)},
    read:{category:()=>loc('#f-category .selected').innerText(),member:()=>loc('#f-member .selected').innerText()},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.legend-amt'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-line span:last-child'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.total-count'),'月度笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(item(row),'修改账单');},month:v=>click(v==='2026-10'?'#m-prev':'#m-next','统计月份'),
    otherMonthPaths:{ledger:{select:async v=>{await bills();await choose('#f-lmonth',v,'筛选账单月份');},total:()=>loc('.list-summary')}}
  });
};
