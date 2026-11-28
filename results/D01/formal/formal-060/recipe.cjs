const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');

module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('#monthTotal').isVisible())await click('[data-view=overview]','本月总览');};
  const ledger=async()=>{if(!await loc('#searchInput').isVisible())await click('[data-view=bills]','全部账单');};
  const rowFor=row=>within('#allBills .bill-item',row.note);
  const find=async row=>{await ledger();await type('#searchInput',row.note,'搜索备注');await s.observed(rowFor(row),'匹配账单');};
  const ui=buildRecipe(s,{
    home,total:'#monthTotal',
    category:(n,v)=>s.money(within('.category-row',n).locator('.category-amount'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-money strong'),v,n),
    add:()=>click(s.viewport==='mobile'?'#mobileAddBtn':'#quickAddBtn','记一笔'),
    amount:'#amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',
    set:{category:v=>s.click(within('.category-option',v),'选择'+v)},
    read:{category:()=>loc('.category-option.selected').getAttribute('data-category')},
    submit:'#submitBtn',errorFor:{amount:'#amountError',date:'#dateError'},close:()=>click('#closeModal','关闭表单'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row),'编辑匹配账单');},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#recordCount'),'本月账单笔数')),'仍有12笔账单'),
    month:async v=>{
      await click('#monthPickerBtn','打开月份菜单');
      await click('#monthPopover button[data-month="'+v+'"]','选择月份 '+v);
    }
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
