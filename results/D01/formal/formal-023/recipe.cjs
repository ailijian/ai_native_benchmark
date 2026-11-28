const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=(id,label)=>click('[data-view="'+id+'"]',label);
  const home=async()=>{if(!await loc('.total-value').isVisible())await tab('stats','统计');};
  const bills=async()=>{if(!await loc('#searchInput').isVisible())await tab('list','账单');};
  const item=r=>within('#listContainer .expense-item',r.note);
  const find=async row=>{await bills();if(await loc('#searchInput').inputValue()!==row.note)await type('#searchInput',row.note,'按备注查找');await s.observed(item(row),'匹配账单');};
  return buildRecipe(s,{
    home,total:'.total-value',add:()=>tab('form','记一笔'),amount:'#amountInput',date:'#dateInput',note:'#noteInput',submit:'#saveBtn',errorFor:{amount:'#amountError',date:'#dateError'},
    close:async()=>{if(await loc('#cancelEditBtn').isVisible())await click('#cancelEditBtn','取消修改');else await home();},
    set:{category:v=>click('#categoryChips [data-cat="'+v+'"]','选择'+v),member:v=>click('#memberChips [data-member="'+v+'"]','选择'+v)},
    read:{category:async()=>(await loc('#categoryChips .active').innerText()).trim().split(/\s+/).at(-1),member:()=>loc('#memberChips .active').innerText()},
    category:(n,v)=>s.money(within('#categoryStats .stat-row',n).locator('.val b'),v,n),
    member:(n,v)=>s.money(within('#memberStats .stat-row',n).locator('.val b'),v,n),
    countInitial:async()=>{await home();await s.check((await s.observed(loc('.total-sub span:first-child b'),'月度笔数'))==='12','仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(item(row),'修改账单');},month:v=>click(v==='2026-10'?'#prevMonthBtn':'#nextMonthBtn','切换统计月份'),
    otherMonthPaths:{ledger:{select:async v=>{await bills();await choose('#listMonthSelect',v,'选择账单月份');},total:()=>loc('#listSummary')}}
  });
};
