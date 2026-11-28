const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=(id,label)=>click('.tab[data-tab="'+id+'"]',label);
  const home=async()=>{if(!await loc('.summary-total').isVisible())await tab('overview','总览');};
  const bills=async()=>{if(!await loc('#f-search').isVisible())await tab('list','账单');};
  const item=r=>within('#list-results .entry-row',r.note);
  const find=async r=>{await bills();if(await loc('#f-search').inputValue()!==r.note)await type('#f-search',r.note,'搜索备注');await s.observed(item(r),'匹配账单');};
  const chip=(k,v)=>click('#'+k+'-chips [data-'+k+'="'+v+'"]','选择'+v);
  return buildRecipe(s,{
    home,total:'.summary-total',add:()=>tab('add','记一笔'),amount:'#f-amount',date:'#f-date',note:'#f-note',submit:'#entry-form button[type=submit]',
    close:async()=>{if(await loc('#cancel-edit').isVisible())await click('#cancel-edit','取消修改');else await home();},
    errorFor:{amount:'#err-amount',date:'#err-date'},set:{category:v=>chip('category',v),member:v=>chip('member',v)},read:{category:()=>loc('#category-chips .selected').innerText(),member:()=>loc('#member-chips .selected').innerText()},
    category:(n,v)=>s.money(within('.stat-row',n).locator('.stat-amount'),v,n),member:(n,v)=>s.money(within('.stat-row',n).locator('.stat-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.summary-sub'),'当月笔数')),'仍有12笔');},
    find,edit:async r=>{await find(r);await s.click(item(r).locator('.entry-note'),'修改账单');},month:v=>click(v==='2026-10'?'#prev-month':'#next-month','总览月份'),
    otherMonthPaths:{ledger:{select:async v=>{await bills();await choose('#sel-month',v,'筛选账单月份');},total:()=>loc('.list-summary span:last-child strong')}}
  });
};
