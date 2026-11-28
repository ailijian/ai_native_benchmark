const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const tab=v=>click('.tab[data-tab='+v+']','进入'+({summary:'总览',ledger:'账单',add:'记一笔'})[v]);
  const home=async()=>{if(!await loc('#monthTotal').isVisible())await tab('summary');};
  const find=async row=>{
    if(!await loc('#fSearch').isVisible())await tab('ledger');
    await type('#fSearch',row.note,'搜索账单');await s.observed(within('#ledgerList .expense-item',row.note),'匹配记录');
  };
  const choice=(k,v)=>s.click(within('#view-add:not([hidden]) #a'+k+'Chips .chip,#editDialog[open] #e'+k+'Chips .chip',v),'选择'+v);
  const selected=k=>loc('#view-add:not([hidden]) #a'+k+'Chips .active,#editDialog[open] #e'+k+'Chips .active').innerText();
  const ui=buildRecipe(s,{
    home,total:'#monthTotal',add:()=>tab('add'),amount:'#aAmount,#eAmount',date:'#aDate,#eDate',note:'#aNote,#eNote',
    submit:'#addForm button[type=submit],#editForm button[type=submit]',error:'#aAmountErr:not([hidden]),#aDateErr:not([hidden]),#eAmountErr:not([hidden]),#eDateErr:not([hidden])',
    close:async()=>{if(await loc('#eCancel').isVisible())await click('#eCancel','取消修改');else await home();},
    category:(n,v)=>s.money(within('#catBreakdown .cat-row',n).locator('.cat-amount'),v,n),
    member:(n,v)=>s.money(within('#memberBreakdown .member-row',n).locator('.member-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/12\s*笔/.test(await s.observed(loc('#monthSub'),'当月笔数')),'仍有12笔账单');},
    set:{category:v=>choice('Category',v),member:v=>choice('Member',v)},read:{category:()=>selected('Category'),member:()=>selected('Member')},
    find,edit:async row=>{await find(row);await s.click(within('#ledgerList .expense-item',row.note),'编辑记录');},
    month:v=>click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份')
  });
  const enter=ui.enter;
  ui.enter=async row=>{
    await enter(row);
    const date=loc('#aDate,#eDate');
    if(await date.inputValue()!==row.date){
      s.log('confirmed_defect','R04 选择成员或类别之后已输入的日期发生变化，需要重填');
      await s.fill(date,row.date,'恢复先前选择的账单日期');
    }
  };
  return ui;
};
