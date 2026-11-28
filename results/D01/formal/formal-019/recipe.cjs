const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => { if (!await loc('#monthTotal').isVisible()) await click('[data-view=overview]','本月概览'); };
  const ledger = async () => { if (!await loc('#searchInput').isVisible()) await click('[data-view=bills]','全部账单'); };
  const rowFor = row => within('#allExpenses .expense-item',row.note);
  const find = async row => { await ledger(); await type('#searchInput',row.note,'搜索账单备注'); await s.observed(rowFor(row),'匹配记录'); };
  const picker=async v=>{
    const control=loc('#monthPicker');
    const hit=await control.evaluate(el=>{const b=el.getBoundingClientRect();return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===el;});
    if(hit) s.log('read','月份标签中心实际接收点击的是覆盖在其上的原生月份输入框。');
    await s.click(control,'打开可见月份区域的原生选择器');
    await s.fill(control,v,'选择月份');
    await s.page.keyboard.press('Escape'); s.log('key','关闭选择器');
  };
  const ui=buildRecipe(s, {
    home,total:'#monthTotal',
    category:async(n,v)=>{
      const row=within('.category-row',n);
      if(await row.isVisible()) return s.money(row.locator('strong'),v,n);
      await ledger();
      await choose('#categoryFilter',n,'筛选'+n+'类别');
      const november=within('.date-group-title',/2026\s*年\s*11\s*月/);
      await s.money(november.locator('span'),v,n+'十一月分组小计');
      await choose('#categoryFilter','','恢复全部类别'); await home();
    },
    member:(n,v)=>s.money(within('.member-card',n).locator('.member-total'),v,n),
    add:()=>click(s.viewport==='mobile'?'#mobileAddBtn':'#addExpenseBtn','记一笔'),
    amount:'#expenseModal.open #amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',
    set:{category:v=>s.click(within('.category-option label',v),'选择'+v)},
    read:{category:()=>loc('.category-option:has(:checked) label').innerText().then(v=>v.replace(/[^\u4e00-\u9fff]/g,''))},
    submit:'#expenseForm button[type=submit]',errorFor:{amount:'#amountError',date:'#dateError'},close:()=>click('#cancelModal','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-expense'),'修改匹配记录');},
    countInitial:async()=>s.check((await s.observed(loc('#expenseCount'),'本月笔数'))==='12','仍有12笔账单'),
    month:async v=>{if(s.viewport==='mobile') return picker(v); await click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份');},
    otherMonthPaths:{native:picker},
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
