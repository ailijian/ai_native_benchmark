const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=(id,label)=>click('[data-tab="'+id+'"]',label);
  const home=async()=>{if(!await loc('.stat-total').isVisible())await tab('stats','统计');};
  const bills=async()=>{if(!await loc('#search-input').isVisible())await tab('list','账单');};
  const match=r=>within('#list-container .exp-item',r.note);
  const find=async row=>{await bills();if(await loc('#search-input').inputValue()!==row.note)await type('#search-input',row.note,'按备注查找');await s.observed(match(row),'匹配账单');};
  const selectedCat=()=>loc('#category-picker .selected').evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim());
  return buildRecipe(s,{
    home,total:'.stat-total',add:()=>tab('add','记一笔'),amount:'#amount-input',date:'#date-input',note:'#note-input',submit:'#save-btn',error:'#form-error',
    close:home,set:{category:v=>click('#category-picker [data-category="'+v+'"]','选择'+v),member:v=>click('#member-picker [data-member="'+v+'"]','选择'+v)},
    read:{category:selectedCat,member:()=>loc('#member-picker .selected').innerText()},
    category:(n,v)=>s.money(within('#stats-content .bar-row',n).locator('.bar-value'),v,n),
    member:(n,v)=>s.money(within('#stats-content .bar-row',n).locator('.bar-value'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.stat-hint'),'本月笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(match(row),'修改旧账');},month:v=>choose('#stats-month',v,'统计月份'),
    otherMonthPaths:{bills:{select:async v=>{await bills();await choose('#filter-month',v,'账单月份');},total:()=>loc('#list-summary')}}
  });
};
