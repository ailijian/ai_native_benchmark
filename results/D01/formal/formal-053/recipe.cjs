const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const item=r=>within('#expense-list .expense-row',r.note);
  const find=async r=>{if(await loc('#search').inputValue()!==r.note)await type('#search',r.note,'搜索备注');await s.observed(item(r),'匹配账单');};
  const chip=(k,v)=>click('#f-'+k+' [data-value="'+v+'"]','选择'+v);
  const selected=k=>loc('#f-'+k+' .active').evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim());
  return buildRecipe(s,{
    home:async()=>{await loc('#total-amount').waitFor({state:'visible'});},total:'#total-amount',add:()=>click('#add-top,#fab','记一笔'),amount:'#f-amount',date:'#f-date',note:'#f-note',submit:'#save-btn',
    close:()=>click('#modal-close','关闭表单'),errorFor:{amount:'#err-amount',date:'#err-date'},
    set:{category:v=>chip('category',v),member:v=>chip('member',v)},read:{category:()=>selected('category'),member:()=>selected('member')},
    category:(n,v)=>s.money(within('.cat-row',n).locator('.cat-amount'),v,n),member:(n,v)=>s.money(within('.legend-row',n).locator('.legend-amount'),v,n),
    countInitial:async()=>{await s.check(/共\s*12\s*笔/.test(await s.observed(loc('#month-meta'),'本月笔数')),'仍有12笔');},
    find,edit:async r=>{await find(r);await s.click(item(r),'修改账单');},month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
    otherMonthPaths:{bills:{select:v=>choose('#month-filter',v,'筛选账单月份'),total:()=>loc('#list-count')}}
  });
};
