const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const total = () => within('.stat','本月总支出').locator('.stat-value');
  const home = async () => { if (!await total().isVisible()) await click('[data-page=overview]','月度总览'); };
  const rowFor = row => within('#bill-list tr',row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('[data-page=bills]','账单明细');
    await type('#search',row.note,'搜索备注');
    await s.observed(rowFor(row),'匹配账单');
  };
  return buildRecipe(s,{
    home,total,category:(n,v)=>s.money(within('.legend-row',n).locator('b'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-top b'),v,n),
    add:()=>click('#add','记一笔'),amount:'#amount',date:'#date',memberField:'#member',categoryField:'#category',note:'#note',
    submit:'#expense-form button[type=submit]',error:'#form-error',close:()=>click('#cancel','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit'),'编辑账单');},
    countInitial:async()=>s.check(/^12\s*笔$/.test(await s.observed(within('.stat','本月记账').locator('.stat-value'),'本月笔数')),'仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#previous':'#next','切换月份')
  });
};
