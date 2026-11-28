const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const nav=(id,label)=>click('.tab[data-view="'+id+'"]',label);
  const home=async()=>{if(!await loc('.total-value').isVisible())await nav('stats','月报');};
  const bills=async()=>{if(!await loc('#search-input').isVisible())await nav('list','账单');};
  const item=r=>within('#list-body .entry',r.note);
  const find=async row=>{await bills();if(await loc('#search-input').inputValue()!==row.note)await type('#search-input',row.note,'按备注查找');await s.observed(item(row),'匹配账单');};
  const chip=(kind,v)=>click('[data-f="'+kind+'"] [data-v="'+v+'"]','选择'+v);
  const selected=kind=>loc('#sheet [data-f="'+kind+'"] .selected').evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim());
  const month=(id,v)=>click('#view-'+id+' [data-d="'+(v==='2026-10'?'-1':'1')+'"]','切换月份');
  return buildRecipe(s,{
    home,total:'.total-value',add:()=>nav('add','记一笔'),amount:'input[data-f=amount]',date:'input[data-f=date]',note:'input[data-f=note]',submit:'#add-save, #sheet-save',
    close:async()=>{if(await loc('#sheet-close').isVisible())await click('#sheet-close','关闭编辑');else await home();},
    errorFor:{amount:'[data-e=amount]',date:'[data-e=date]'},set:{category:v=>chip('category',v),member:v=>chip('member',v)},read:{category:()=>selected('category'),member:()=>selected('member')},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.legend-val'),v,n),member:(n,v)=>s.money(within('.bar-row',n).locator('.bar-val'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.total-sub'),'当月笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(item(row),'打开账单修改');},month:v=>month('stats',v),
    otherMonthPaths:{ledger:{select:async v=>{await bills();await month('list',v);},total:()=>loc('.ms-value')}}
  });
};
