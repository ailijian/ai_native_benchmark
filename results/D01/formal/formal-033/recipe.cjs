const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc,within,click,type,choose}=tools(s);
  const home=async()=>{if(!await loc('#monthTotal').isVisible())await click('[data-view=overview]','总览');};
  const rowFor=row=>within('#allRecordsList .record-row',row.note);
  const find=async row=>{
    if(!await loc('#searchInput').isVisible())await click('[data-view=records]','账单');
    await type('#searchInput',row.note,'搜索备注');await s.observed(rowFor(row),'匹配账单');
  };
  const ui=buildRecipe(s,{
    home,total:'#monthTotal',
    category:(n,v)=>s.money(within('.category-item',n).locator('.category-value strong'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-sum'),v,n),
    add:()=>click(s.viewport==='mobile'?'#mobileAddBtn':'#addExpenseBtn','记一笔'),
    amount:'#amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',
    set:{category:v=>s.click(within('.category-choice',v),'选择'+v)},
    read:{category:()=>loc('.category-choice:has(:checked)').innerText().then(v=>v.replace(/[^\u4e00-\u9fff]/g,''))},
    submit:'#submitBtn',errorFor:{amount:'#amountError',date:'#dateError'},close:()=>click('#closeModalBtn','关闭'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-record'),'编辑匹配记录');},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#totalMeta'),'本月笔数')),'仍有12笔账单'),
    month:v=>choose('#monthPicker',v,'选择统计月份')
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
