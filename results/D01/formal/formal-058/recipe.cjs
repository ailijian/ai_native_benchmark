const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('#total-amount').isVisible())await click('[data-view=home]','总览');};
  const bills=async()=>{if(!await loc('#search-input').isVisible())await click('[data-view=ledger]','账单');};
  const rowByNote=row=>within('#ledger-lists .entry',row.note);
  const find=async row=>{await bills();if(await loc('#search-input').inputValue()!==row.note)await type('#search-input',row.note,'筛选备注');await s.observed(rowByNote(row),'匹配账单');};
  const amount=()=>loc('#amount-text');
  const key=v=>click('#keypad [data-key="'+v+'"]','金额键 '+v);
  const enterAmount=async v=>{
    for(let i=0;i<12&&await amount().innerText()!=='0';i++)await key('del');
    await s.check(await amount().innerText()==='0','金额已清空');
    if(v.startsWith('-')){
      const keys=await s.observed(loc('#keypad'),'可见金额键盘');
      await s.check(!/[-−]/.test(keys),'没有负号键');
      await s.click(amount(),'点击金额区域');await s.page.keyboard.type(v);s.log('key','实体键盘输入 '+v);
      await s.observed(amount(),'输入负数后的显示金额');
    }else{
      for(const digit of v)await key(digit);
      await s.money(amount(),Math.round(Number(v)*100),'录入金额');
    }
  };
  const fill=s.fill.bind(s);
  s.fill=async(target,v,label)=>await target.getAttribute('id')==='amount-text'?enterAmount(v):fill(target,v,label);
  const chip=(id,v)=>s.click(within('#'+id+'-chips .chip',v),'选择'+v);
  const selected=id=>loc('#'+id+'-chips .active span:last-child').innerText();
  const ui=buildRecipe(s,{
    home,total:'#total-amount',add:()=>click('#fab','记一笔'),amount,date:'#entry-date',note:'#entry-note',submit:'#save-btn',error:'#sheet-error',
    close:()=>click('#sheet-close','关闭表单'),set:{amount:enterAmount,category:v=>chip('cat',v),member:v=>chip('member',v)},
    read:{amount:()=>amount().innerText(),category:()=>selected('cat'),member:()=>selected('member')},
    category:(n,v)=>s.money(within('#cat-legend .legend-item',n).locator('.legend-val'),v,n),
    member:(n,v)=>s.money(within('#member-bars .mb-item',n).locator('.legend-val'),v,n),
    countInitial:async()=>{await home();await s.check((await s.observed(loc('#fig-count'),'本月笔数'))==='12','仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(rowByNote(row),'打开修改账单');},
    month:v=>click(v==='2026-10'?'#month-prev':'#month-next','切换月份'),
    otherMonthPaths:{ledgerSearch:{select:async v=>{await bills();await type('#search-input',v,'按年月搜索账单');await s.check(await loc('.month-head span').innerText()===v.slice(0,4)+'年'+Number(v.slice(-2))+'月','展示所选账单月份');},total:()=>loc('.mh-total')}}
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async k=>{
    const feedback=await submitInvalid(k);
    if(k==='amount'&&!await amount().isVisible()){
      await home();await s.observed(loc('#fig-count'),'提交后本月笔数');await s.observed(loc('#total-amount'),'提交后本月总额');
      const posted=within('#recent-list .entry','校准晚餐');
      if(await posted.count())await s.observed(posted,'实际新增账单');
    }
    return feedback;
  };
  return ui;
};
