const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const item=r=>within('#billList .bill',r.note);
  const find=async row=>{if(await loc('#searchInput').inputValue()!==row.note)await type('#searchInput',row.note,'按备注搜索');await s.observed(item(row),'匹配账单');};
  const money=s.money.bind(s);
  s.money=async(target,expected,label)=>{
    if(s.task!=='month-history')return money(target,expected,label);
    const query=await loc('#searchInput').inputValue();const [year,month]=query.split('-');
    await s.check(await target.locator('.bill').count()===12,'所查月份显示12笔账单');
    let sum=0;
    for(const head of await target.locator('.day-head').all()){
      const date=await s.observed(head.locator('span:first-child'),'日期分组');
      await s.check(date.startsWith(year+'年'+Number(month)+'月'),'分组属于 '+query);
      const subtotal=(await s.observed(head.locator('.day-total'),'当日合计')).replaceAll(',','').match(/^¥(\d+)\.(\d{2})$/);
      await s.check(Boolean(subtotal),'每日合计显示至分');sum+=Number(subtotal[1])*100+Number(subtotal[2]);
    }
    await s.check(sum===expected,label+' 各日合计 '+(sum/100).toFixed(2));
  };
  const pick=(kind,v)=>s.click(within('#'+kind+'Chips .chip',v),'选择'+v);
  return buildRecipe(s,{
    home:async()=>{await loc('#monthTotal').waitFor({state:'visible'});},total:'#monthTotal',
    add:()=>click('#addBtn','记一笔'),amount:'#amountInput',date:'#dateInput',note:'#noteInput',submit:'#saveBtn',error:'#formError',
    close:async()=>{await click('#cancelBtn','取消并返回');await s.page.locator('#sheet').waitFor({state:'hidden'});},
    set:{category:v=>pick('category',v),member:v=>pick('member',v)},read:{category:()=>loc('#categoryChips .selected').innerText(),member:()=>loc('#memberChips .selected').innerText()},
    category:(n,v)=>s.money(within('#catLegend li',n).locator('.legend-amt'),v,n),member:(n,v)=>s.money(within('.member-row',n).locator('.member-amt'),v,n),
    countInitial:async()=>{await s.check(/^12\s*笔/.test(await s.observed(loc('#monthMeta'),'当月笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(item(row),'修改账单');},month:v=>click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份'),
    otherMonthPaths:{history:{select:v=>type('#searchInput',v,'按年月查找历史账单'),total:()=>loc('#billList')}}
  });
};
