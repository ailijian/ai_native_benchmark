const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const total = () => within('.summary-card','本月总支出').locator('.summary-value');
  const home = async () => { if (!await total().isVisible()) await click('[data-view=overview]','月度总览'); };
  const rowFor = row => within('#bill-rows tr',row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('[data-view=bills]','账单明细');
    await type('#search',row.note,'搜索备注');
    await s.observed(rowFor(row),'匹配账单');
  };
  return buildRecipe(s,{
    home,total,category:(n,v)=>s.money(within('.category-row',n).locator('b'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-label b'),v,n),
    add:()=>click('#add','记一笔'),amount:'#amount',date:'#edit-date',memberField:'#edit-member',categoryField:'#edit-category',note:'#edit-note',
    submit:'#expense-form button[type=submit]',error:'#form-error',close:()=>click('#cancel-editor','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-button'),'编辑账单');},
    countInitial:async()=>s.check(/^12\s*笔$/.test(await s.observed(within('.summary-card','记下的生活点滴').locator('.summary-value'),'本月笔数')),'仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
    otherMonthPaths:{today:v=>click(v==='2026-10'?'#prev-month':'#this-month','查看上月或回到本月')}
  });
};
