const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const home = async () => { if (!await loc('#total').isVisible()) await click('[data-view=overview]', '账本概览'); };
  const rowFor = row => within('#bills tr', row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('#all-bills','查看全部账单');
    await type('#search',row.note,'搜索备注');
    await s.observed(rowFor(row),'匹配账单');
  };
  return buildRecipe(s, {
    home, total:'#total',
    category:(n,v)=>s.money(within('.legend-row',n).locator('strong'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('strong'),v,n),
    add:()=>click('#add','记一笔'), amount:'#entry-amount',date:'#entry-date',memberField:'#entry-member',note:'#entry-note',
    set:{category:v=>s.click(within('.choice',v),'选择'+v)},
    read:{category:()=>loc('.choice[aria-pressed=true]').getAttribute('data-category')},
    submit:'#entry-form button[type=submit]', error:'#form-error',close:()=>click('#cancel','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-button'),'修改账单');},
    countInitial:async()=>s.check((await s.observed(loc('#count'),'本月账单笔数'))==='12','仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
    otherMonthPaths:{today:v=>click(v==='2026-10'?'#prev-month':'#this-month','查看上月或回到本月')}
  });
};
