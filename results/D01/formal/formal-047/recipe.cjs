const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const home = async () => { if (!await loc('#total').isVisible()) await click('[data-page=overview]', '账本概览'); };
  const rowFor = row => within('#bill-list tr', row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('#all-bills','查看全部账单');
    await type('#search',row.note,'搜索备注');
    await s.observed(rowFor(row),'匹配账单');
  };
  const ui=buildRecipe(s, {
    home, total:'#total',
    category:(n,v)=>s.money(within('.legend-row',n).locator('strong'),v,n),
    member:(n,v)=>s.money(within('.member-line',n).locator('.member-amount'),v,n),
    add:()=>click('.add-button','记一笔'), amount:'#amount',date:'#date',memberField:'#member',note:'#note',
    set:{category:v=>s.click(within('.category-choice',v),'选择'+v)},
    read:{category:()=>loc('.category-choice:has(:checked) span').innerText()},
    submit:'#expense-form button[type=submit]', error:'#form-error',close:()=>click('.icon-button.close-dialog','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-button'),'修改账单');},
    countInitial:async()=>s.check((await s.observed(loc('#count'),'本月账单笔数'))==='12','仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
