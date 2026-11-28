const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const tab=(id,label)=>click('[data-tab="'+id+'"]',label);
  const home=async()=>{if(!await loc('#stat-total').isVisible())await tab('stats','统计');};
  const bills=async()=>{if(!await loc('#search').isVisible())await tab('list','账单');};
  const item=row=>within('#list-container .item',row.note);
  const find=async row=>{await bills();if(await loc('#search').inputValue()!==row.note)await type('#search',row.note,'按备注查找');await s.observed(item(row),'匹配账单');};
  const selected=k=>loc('#'+k+'-chips .on').evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim());
  const arrow=(id,v)=>click('#'+id+(v==='2026-10'?'-prev':'-next'),'切换月份');
  return buildRecipe(s,{
    home,total:'#stat-total',add:()=>tab('record','记一笔'),amount:'#amount',date:'#date',note:'#note',submit:'#save-btn',errorFor:{amount:'#amount-error',date:'#date-error'},
    close:async()=>{if(await loc('#edit-cancel').isVisible())await click('#edit-cancel','取消编辑');else await home();},
    set:{category:v=>click('#category-chips [data-category="'+v+'"]','选择'+v),member:v=>click('#member-chips [data-member="'+v+'"]','选择'+v)},
    read:{category:()=>selected('category'),member:()=>selected('member')},
    category:(n,v)=>s.money(within('#stat-category .bar-row',n).locator('.bar-amount'),v,n),
    member:(n,v)=>s.money(within('#stat-member .bar-row',n).locator('.bar-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/^12\s*笔$/.test(await s.observed(loc('#stat-count'),'本月笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(item(row),'编辑旧账');},month:v=>arrow('stats',v),
    otherMonthPaths:{bills:{select:async v=>{await bills();await arrow('list',v);},total:()=>loc('#list-month-total strong')}}
  });
};
