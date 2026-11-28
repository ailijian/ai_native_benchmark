const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => { if (!await loc('#total-amount').isVisible()) await click('[data-view=overview]','月度总览'); };
  const ledger = async () => { if (!await loc('#search-input').isVisible()) await click('[data-view=ledger]','全部账单'); };
  const exact = async (kind,n,v) => {
    await home();
    const summary=kind==='category' ? within('.category-row',n).locator('.category-value') : within('.member-row',n).locator('strong');
    if(kind==='category' && n==='餐饮') await s.observed(loc('#top-insight'),'查看最高消费类别');
    if(await summary.isVisible()) await s.observed(summary,n+'总览金额（显示到元）');
    await ledger();
    if (await loc('#clear-filters').isVisible()) await click('#clear-filters','清除原有筛选');
    await choose('#'+kind+'-filter',n,'筛选'+n);
    await s.money(loc('#result-total'),v,n+'当月精确合计');
    await click('#clear-filters','清除筛选');
    await home();
  };
  const rowFor = row => within('#ledger-list .expense-item',row.note);
  const find = async row => { await ledger(); await type('#search-input',row.note,'搜索账单备注'); await s.observed(rowFor(row),'匹配账单'); };
  const field = (kind,v) => s.click(within('#'+kind+'-options .choice',v),'选择'+v);
  const selected = kind => loc('#'+kind+'-options .choice:has(:checked)').innerText().then(v=>v.replace(/[^\u4e00-\u9fff]/g,''));
  const picker = async v => {
    await click(s.viewport==='mobile'?'#month-picker':'#month-label','打开月份选择器');
    await type('#month-picker',v,'选择月份');
    await s.page.keyboard.press('Escape'); s.log('key','关闭原生月份选择器');
  };
  return buildRecipe(s,{
    home,total:'#total-amount', category:(n,v)=>exact('category',n,v), member:(n,v)=>exact('member',n,v),
    add:()=>click(s.viewport==='mobile'?'.mobile-add':'.add-button','记一笔'),amount:'#amount-input',date:'#date-input',note:'#note-input',
    set:{category:v=>field('category',v),member:v=>field('member',v)},
    read:{category:()=>selected('category'),member:()=>selected('member')},
    submit:'#expense-form button[type=submit]',errorFor:{amount:'#amount-error',date:'#date-error'},close:()=>click('.secondary-button.close-dialog','取消'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row),'修改账单');},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#expense-count'),'本月笔数')),'仍有12笔账单'),
    month:async v=>{if(s.viewport==='mobile') return picker(v);await click(v==='2026-10'?'#prev-month':'#next-month','切换月份');},
    otherMonthPaths:{native:picker}
  });
};
