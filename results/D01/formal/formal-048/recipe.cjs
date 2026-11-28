const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('.stat-hero .val').isVisible())await click('[data-view=stats]','统计');};
  const bills=async()=>{if(!await loc('#ledger-search').isVisible())await click('[data-view=ledger]','账单');};
  const match=row=>within('#ledger-list .item',row.note);
  const find=async row=>{
    await bills();if(await loc('#ledger-search').inputValue()!==row.note)await type('#ledger-search',row.note,'搜索备注');
    await s.observed(match(row),'匹配账单');
    if(s.task==='R05'){
      await s.click(match(row),'查看账单详情');await s.observed(loc('#modal-root .sheet'),'目标旧账详情');await s.shot('bill-detail');
      await s.page.keyboard.press('Escape');s.log('key','关闭详情返回账单');
    }
  };
  const arrow=(id,v)=>click(`#${id}-month [data-d="${v==='2026-10'?'-1':'1'}"]`,'切换月份');
  const sheet=async(id,v)=>{await click(`#${id}-month .mtitle`,'打开月份选择');await click(`.month-row[data-m="${v}"]`,'选择月份 '+v);};
  const totalBills=()=>loc('#ledger-total b:last-child');
  const chip=(k,v)=>click(`#${k} [data-v="${v}"]`,'选择'+v);
  return buildRecipe(s,{
    home,total:'.stat-hero .val',add:()=>click('[data-view=add]','记一笔'),amount:'.f-amount',date:'.f-date',note:'.f-note',submit:'#f-save',errorFor:{amount:'#e-amount',date:'#e-date'},
    close:async()=>{if(await loc('#f-cancel').isVisible())await click('#f-cancel','取消修改');else await home();},
    set:{category:v=>chip('f-cats',v),member:v=>chip('f-members',v)},read:{category:()=>loc('#f-cats .on .cat-name').innerText(),member:()=>loc('#f-members .on').innerText()},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.legend-val'),v,n),member:(n,v)=>s.money(within('.mrow',n).locator('.mname span'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.stat-hero .sub'),'当月笔数')),'仍有12笔账单');},
    find,edit:async row=>{await find(row);await s.click(match(row),'查看账单详情');await click('#d-edit','修改账单');},month:v=>arrow('stats',v),
    otherMonthPaths:{statsPicker:v=>sheet('stats',v),ledgerArrows:{select:async v=>{await bills();await arrow('ledger',v);},total:totalBills},ledgerPicker:{select:async v=>{await bills();await sheet('ledger',v);},total:totalBills}}
  });
};
