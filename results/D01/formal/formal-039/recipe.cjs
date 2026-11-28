const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const nav=(id,label)=>click('button[data-view="'+id+'"]',label);
  const home=async()=>{if(!await loc('#statHero .total').isVisible())await nav('stats','统计');};
  const bills=async()=>{if(!await loc('#searchInput').isVisible())await nav('records','账单');};
  const item=r=>within('#recordsList .rec',r.note);
  const find=async row=>{await bills();if(await loc('#searchInput').inputValue()!==row.note)await type('#searchInput',row.note,'按备注查找');await s.observed(item(row),'匹配账单');};
  const field=k=>()=>s.page.locator('#add'+k+':visible,#edit'+k+':visible').last();
  const picker=async v=>{await bills();await click('#monthPick','打开账单月份');await click('#monthMenu [data-month="'+v+'"]',v?'选择 '+v:'选择全部月份');};
  const ledgerTotal=()=>loc('#recordsSummary > span:last-child strong');
  return buildRecipe(s,{
    home,total:'#statHero .total',add:()=>nav('add','记一笔'),amount:field('Amount'),date:field('Date'),note:field('Note'),
    submit:'#addSubmit,#saveEdit',errorFor:{amount:'#addAmountErr',date:'#addDateErr'},
    close:async()=>{if(await loc('#sheetClose').isVisible())await click('#sheetClose','关闭修改');else await home();},
    set:{category:v=>click('[data-cat="'+v+'"]','选择'+v),member:v=>click('[data-member="'+v+'"]','选择'+v)},
    read:{category:()=>loc('#editCats .on span:last-child').innerText(),member:()=>loc('#editMembers .on').evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim())},
    category:(n,v)=>s.money(within('#catChart .bar-row',n).locator('.bar-amt'),v,n),member:(n,v)=>s.money(within('#memberChart .legend-item',n).locator('.vl'),v,n),
    countInitial:async()=>{await home();await s.check(/^12\s*笔$/.test(await s.observed(within('.hero-stat','记账笔数').locator('b'),'当月笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(item(row),'打开账单修改');},month:v=>click(v==='2026-10'?'#statPrev':'#statNext','统计月份'),
    otherMonthPaths:{
      bills:{select:async v=>{await bills();await click(v==='2026-10'?'#prevMonth':'#nextMonth','账单月份');},total:ledgerTotal},
      picker:{select:picker,total:ledgerTotal},
      all:{select:async v=>{
        if(v==='2026-11'){
          await picker('');await s.observed(loc('#monthLabel'),'选择全部月份后的月份标题');await s.observed(loc('#recordsSummary'),'全部月份的笔数和总额');await s.shot('all-months');
          await s.money(ledgerTotal(),245854,'全部24笔的合计');
        }
        await picker(v);
      },total:ledgerTotal}
    }
  });
};
