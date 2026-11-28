const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');

module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('#monthTotal').isVisible())await click('[data-view=overview]','本月总览');};
  const ledger=async()=>{if(!await loc('#searchInput').isVisible())await click('[data-view=ledger]','全部账单');};
  const rowFor=row=>within('#ledgerList .ledger-item',row.note);
  const find=async row=>{await ledger();await type('#searchInput',row.note,'搜索备注');await s.observed(rowFor(row),'匹配账单');};
  const ui=buildRecipe(s,{
    home,total:'#monthTotal',
    category:(n,v)=>s.money(within('.category-row',n).locator('strong'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-amount'),v,n),
    add:()=>click(s.viewport==='mobile'?'#mobileAddBtn':'#addExpenseBtn','记一笔'),
    amount:'#amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',
    set:{category:v=>s.click(within('.category-pill',v),'选择'+v)},
    read:{category:()=>loc('.category-pill.active').getAttribute('data-category')},
    submit:'#saveExpenseBtn',errorFor:{amount:'#amountError',date:'#dateError'},close:()=>click('#closeModalBtn','关闭表单'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-btn'),'编辑匹配账单');},
    countInitial:async()=>{
      await ledger();await s.observed(loc('#currentMonthLabel'),'当前月份');
      const rows=await s.page.locator('#ledgerList .ledger-item').filter({visible:true}).all();
      for(const row of rows)await s.observed(row,'核对本月明细');
      await s.check(rows.length===12,'本月列表可逐笔查看的记录数为 '+rows.length+'，应为12');
    },
    month:async v=>{
      await click('#monthPickerBtn','打开月份菜单');
      await click('#monthMenu button[data-month="'+v+'"]','选择月份 '+v);
    }
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
