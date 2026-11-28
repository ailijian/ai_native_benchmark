const {buildRecipe,tools}=require('../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('#overviewView.active').isVisible())await click('[data-view=overview]','本月概览');};
  const find=async row=>{
    if(!await loc('#searchInput').isVisible())await click('#viewAll','查看全部账单');
    await type('#searchInput',row.note,'查找账单');
    await s.observed(within('#allTransactions .transaction-row',row.note),'匹配账单');
  };
  return buildRecipe(s,{
    home,total:'#totalAmount',add:()=>click('.add-expense','记一笔'),amount:'#amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',
    submit:'#saveExpense',errorFor:{amount:'#amountError',date:'#formError'},close:()=>click('#cancelDialog','取消'),
    set:{category:n=>s.click(within('.category-choice',n),'选择'+n)},read:{category:()=>loc('.category-choice.selected').getAttribute('data-category')},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#recordCount'),'当月笔数')),'仍有12笔账单'),
    category:(n,v)=>s.money(within('#categoryList > *',n),v,n),member:(n,v)=>s.money(within('#memberList .member-row',n),v,n),
    month:async date=>{
      if(s.viewport==='mobile'){
        await click('#monthLabel','打开原生月份选择器');
        await type('#monthPicker',date,'原生月份控件');
        await s.page.keyboard.press('Escape');
      } else await click(date==='2026-10'?'#prevMonth':'#nextMonth','切换月份');
    },find,
    edit:async row=>{await find(row);await s.click(within('#allTransactions .transaction-row',row.note),'打开账单进行修改');}
  });
};
