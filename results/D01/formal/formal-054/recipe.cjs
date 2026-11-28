const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');

module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const home=async()=>{if(!await loc('#monthTotal').isVisible()) await click('[data-view=overview]','月度总览');};
  const ledger=async()=>{if(!await loc('#searchInput').isVisible()) await click('[data-view=records]','全部账单');};
  const rowFor=row=>within('#recordsList .transaction-item',row.note);
  const find=async row=>{await ledger();await type('#searchInput',row.note,'搜索备注');await s.observed(rowFor(row),'匹配账单');};
  const choice=(kind,v)=>s.click(within('#'+kind+'Choices .choice-option',v),'选择'+v);
  const selected=kind=>loc('#'+kind+'Choices .choice-option:has(:checked)').locator('input').inputValue();
  const popup=async v=>{
    await click('#monthLabel','打开月份选择器');
    const open=s.page.locator('#monthPicker:open');
    if(!await open.count()) throw Object.assign(Error('无法核实原生月份弹窗打开状态'),{status:'unsupported'});
    s.log('read','原生月份选择器已打开');
    await open.fill(v);s.log('fill','已打开的原生选择器选择月份 = '+v);
    await s.page.keyboard.press('Escape');s.log('key','关闭月份选择器');
  };
  const ui=buildRecipe(s,{
    home,total:'#monthTotal',
    category:(n,v)=>s.money(within('.category-line',n).locator('.category-value'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-amount'),v,n),
    add:()=>click(s.viewport==='mobile'?'.bottom-add':'.primary-btn.add-expense-trigger','记一笔'),amount:'#amountInput',date:'#dateInput',note:'#noteInput',
    set:{category:v=>choice('category',v),member:v=>choice('member',v)},read:{category:()=>selected('category'),member:()=>selected('member')},
    submit:'#saveExpense',errorFor:{amount:'#amountError',date:'#dateError'},close:()=>click('#closeModal','关闭表单'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row),'编辑账单');},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#expenseCount'),'本月账单笔数')),'仍有12笔账单'),
    month:async v=>{if(!await loc('#prevMonth').isVisible())return popup(v);await click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份');},
    otherMonthPaths:{native:popup,ledger:{select:async v=>{await ledger();if(!await loc('#recordMonthFilter').isVisible())await click('#filterToggle','展开筛选');await choose('#recordMonthFilter',v,'账单月份');},total:()=>loc('#filteredTotal')}}
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
