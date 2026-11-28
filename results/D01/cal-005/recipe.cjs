const {buildRecipe,tools}=require('../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('.summary-card.featured').isVisible())await click('[data-page=overview]','概览');};
  const find=async row=>{await type('#search',row.note,'查找已记账单');await s.observed(within('#bill-table tbody tr',row.note),'匹配账单');};
  return buildRecipe(s,{
    home,total:'.summary-card.featured .summary-value',add:()=>click('#add-button','记一笔'),
    amount:'#amount',date:'#date',memberField:'#member',note:'#note',submit:'#save-button',error:'#form-error',close:()=>click('#cancel-dialog','取消'),
    set:{category:n=>s.click(within('label.category-choice',n),'选择'+n)},
    read:{category:()=>s.page.locator('input[name=category]:checked').inputValue()},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#filter-summary'),'当月笔数')),'仍有12笔账单'),
    category:(n,v)=>s.money(within('.legend-row',n),v,n),member:(n,v)=>s.money(within('.member-row',n),v,n),
    month:date=>click(date==='2026-10'?'#prev-month':'#next-month','切换月份'),find,
    edit:async row=>{await find(row);await s.click(within('#bill-table tbody tr',row.note).getByRole('button'),'编辑匹配账单');}
  });
};
