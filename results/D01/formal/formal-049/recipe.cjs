const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const total = () => within('.summary-card','本月总支出').locator('.summary-number');
  const home = async () => { if (!await total().isVisible()) await click('[data-page=overview]','月度总览'); };
  const rowFor = row => within('#bill-rows tr',row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('[data-page=bills]','账单明细');
    await type('#search',row.note,'搜索备注');
    await s.observed(rowFor(row),'匹配账单');
  };
  const ui=buildRecipe(s,{
    home,total,category:(n,v)=>s.money(within('.legend-row',n).locator('.value'),v,n),
    member:(n,v)=>s.money(within('.member-label',n).locator('.member-amount'),v,n),
    add:()=>click('#add-button','记一笔'),amount:'#amount',date:'#date',memberField:'#member',categoryField:'#category',note:'#note',
    submit:'#expense-form button[type=submit]',error:'#form-error',close:()=>click('#cancel-dialog','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-button'),'编辑账单');},
    countInitial:async()=>s.check(/^12\s*笔$/.test(await s.observed(within('.summary-card','本月记账笔数').locator('.summary-number'),'本月笔数')),'仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
    otherMonthPaths:{today:v=>click(v==='2026-10'?'#prev-month':'#current-month','查看上月或回到本月')}
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
