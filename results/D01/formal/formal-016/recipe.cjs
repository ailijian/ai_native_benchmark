const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => { if (!await loc('#monthTotal').isVisible()) await click('[data-view=overview]','本月概览'); };
  const ledger = async () => { if (!await loc('#searchInput').isVisible()) await click('[data-view=ledger]','全部账单'); };
  const rowFor = row => within('#ledgerList .expense-item',row.note);
  const find = async row => { await ledger(); await type('#searchInput',row.note,'搜索账单备注'); await s.observed(rowFor(row),'匹配记录'); };
  const label = async v => {
    if(v==='2026-10') return click('#prevMonth','进入上月');
    const before=await s.page.locator('body').ariaSnapshot();
    await click('#monthLabel','点击当前显示十月的月份按钮');
    if(before===await s.page.locator('body').ariaSnapshot()) throw Object.assign(Error('点击显示十月的月份按钮后，界面仍停留于十月，没有出现可选择月份的控件。'),{status:'fail'});
    const november=s.page.getByRole('option',{name:'2026年11月'});
    if(await november.isVisible()) await s.click(november,'返回十一月');
  };
  return buildRecipe(s, {
    home,total:'#monthTotal',
    category:(n,v)=>s.money(within('.cat-row',n).locator('strong'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-amount strong'),v,n),
    add:()=>click(s.viewport==='mobile'?'#mobileAdd':'#addExpense','记一笔'),
    amount:'#expenseModal.open #amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',
    set:{category:v=>s.click(within('.category-option',v),'选择'+v)},
    read:{category:()=>loc('.category-option.selected').getAttribute('data-category')},
    submit:'#saveExpense',errorFor:{amount:'#amountError',date:'#dateError'},close:()=>click('#cancelModal','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-btn'),'修改匹配记录');},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#recordCount'),'本月笔数')),'仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份'),
    otherMonthPaths:{label,ledger:{select:async v=>{await ledger();await choose('#filterMonth',v,'筛选账单月份');},total:()=>loc('#resultTotal')}}
  });
};
