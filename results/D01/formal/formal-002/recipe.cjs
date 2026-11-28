const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('#summaryAmount').isVisible())await click('[data-tab=overview]','概览');};
  const bills=async()=>{if(!await loc('#searchInput').isVisible())await click('[data-tab=bills]','账单');};
  const rowByNote=r=>within('#billList .bill-item',r.note);
  const find=async row=>{await bills();if(await loc('#searchInput').inputValue()!==row.note)await type('#searchInput',row.note,'按备注搜索');await s.observed(rowByNote(row),'匹配账单');};
  const money=s.money.bind(s);
  s.money=async(target,expected,label)=>{
    if(s.task!=='month-bills')return money(target,expected,label);
    const ym=await loc('#searchInput').inputValue(),m=Number(ym.slice(-2));
    for(const head of await target.locator('.bill-date-head > span:first-child').all()){
      await s.check((await s.observed(head,'日期分组')).startsWith(m+'月'),'筛出的账单日期属于 '+ym);
    }
    const rows=target.locator('.bill-item .b-amt');
    await s.check(await rows.count()===12,'本月筛出12笔账单');
    let sum=0;
    for(const row of await rows.all()){
      const value=(await s.observed(row,'各笔金额')).replaceAll(',','').match(/^¥(\d+)\.(\d{2})$/);
      await s.check(Boolean(value),'账单金额显示至分');sum+=Number(value[1])*100+Number(value[2]);
    }
    await s.check(sum===expected,label+' 可见明细合计 '+(sum/100).toFixed(2));
  };
  return buildRecipe(s,{
    home,total:'#summaryAmount',add:()=>click('#addBtn','记一笔'),amount:'#fAmount',date:'#fDate',note:'#fNote',submit:'#saveBtn',
    close:async()=>{await s.page.keyboard.press('Escape');s.log('key','关闭当前账单表单');await s.page.locator('#sheet').waitFor({state:'hidden'});},
    errorFor:{amount:'#amountError',date:'#dateError'},
    set:{category:v=>click('#fCategory [data-cat="'+v+'"]','选择'+v),member:v=>click('#fMember [data-member="'+v+'"]','选择'+v)},
    read:{category:()=>loc('#fCategory .active').innerText(),member:()=>loc('#fMember .active').innerText()},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.legend-amt'),v,n),member:(n,v)=>s.money(within('.member-row',n).locator('.m-amt'),v,n),
    countInitial:async()=>{await home();await s.check((await s.observed(loc('#subCount'),'本月笔数'))==='12','仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(rowByNote(row),'修改账单');},month:v=>click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份'),
    otherMonthPaths:{bills:{select:async v=>{await bills();await type('#searchInput',v,'按年月筛选明细');},total:()=>loc('#billList')}}
  });
};
