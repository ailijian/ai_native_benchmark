const {buildRecipe,tools}=require('../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  async function home(){if(!await loc('#monthTotal').isVisible()) await click('[data-view=overview]','月度概览');}
  async function find(row){
    if(!await loc('#searchInput').isVisible()) await click('#viewAllBtn','查看全部');
    await type('#searchInput',row.note,'查找账单');
    await s.observed(within('#allRecords .record-row',row.note),'匹配账单');
  }
  return buildRecipe(s,{
    home,total:'#monthTotal', add:()=>click('#addExpenseBtn','记一笔'),
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#recordCount'),'当月笔数')),'仍有12笔账单'),
    amount:'#amount',date:'#expenseDate',memberField:'#expenseMember',note:'#expenseNote',submit:'#saveExpense',error:'.error:not(:empty),#toast.show',
    set:{category:n=>s.click(within('.category-option',n),'选择'+n)},
    read:{category:()=>s.page.locator('input[name=category]:checked').inputValue()},
    close:()=>click('#cancelModal','取消'),category:(n,v)=>s.money(within('.category-row',n),v,n),
    member:(n,v)=>s.money(within('.member-row',n),v,n),
    month:date=>click(date==='2026-10'?'#prevMonth':'#nextMonth','切换月份'), find,
    edit:async row=>{await find(row);await s.click(within('#allRecords .record-row',row.note).getByRole('button'),'编辑匹配账单');}
  });
};
