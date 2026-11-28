const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const tab=(id,label)=>click('.tab[data-tab="'+id+'"]',label);
  const home=async()=>{if(!await loc('.summary-cell.hero .value').isVisible())await tab('stats','统计');};
  const bills=async()=>{if(!await loc('#list-search').isVisible())await tab('list','账单');};
  const item=r=>within('#list-days .expense-row',r.note);
  const find=async r=>{await bills();if(await loc('#list-search').inputValue()!==r.note)await type('#list-search',r.note,'按备注查找');await s.observed(item(r),'匹配账单');};
  const chip=async(k,v)=>{const t=within('#add-'+k+' .chip',v);if(!await t.evaluate(el=>el.classList.contains('selected')))await s.click(t,'选择'+v);};
  const selected=label=>within('.modal .field',label).locator('.chip.selected').innerText();
  const arrow=(prefix,v)=>click('#'+prefix+(v==='2026-10'?'-prev':'-next'),'切换月份');
  return buildRecipe(s,{
    home,total:'.summary-cell.hero .value',add:()=>tab('add','记一笔'),amount:'#add-amount,.modal .amount-field input',date:'#add-date,.modal input[type=date]',note:'#add-note,.modal .field input[type=text]',
    submit:'#add-save,.modal-actions .btn-primary',errorFor:{amount:'#err-amount',date:'#err-date'},
    close:async()=>{if(await loc('.modal-close').isVisible())await click('.modal-close','关闭修改');else await home();},
    set:{category:v=>chip('categories',v),member:v=>chip('members',v)},read:{category:async()=>(await selected('花在哪')).trim().split(/\s+/).at(-1),member:()=>selected('谁花的')},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.amt'),v,n),member:(n,v)=>s.money(within('.member-row',n).locator('.amt'),v,n),
    countInitial:async()=>{await home();await s.check((await s.observed(within('.summary-cell','记账笔数').locator('.value'),'当月笔数'))==='12','仍有12笔');},
    find,edit:async r=>{await find(r);await s.click(item(r),'修改账单');},month:v=>arrow('stats',v),
    otherMonthPaths:{ledger:{select:async v=>{await bills();await arrow('list',v);},total:()=>loc('#list-month-total')}}
  });
};
