const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=(view,label)=>click(`button.nav-btn[data-view="${view}"],button.tab[data-view="${view}"]`,label);
  const home=async()=>{if(!await loc('.hero .big').isVisible())await tab('report','月度总览');};
  const bills=async()=>{if(!await loc('#search').isVisible())await tab('bills','账单');};
  const find=async row=>{await bills();if(await loc('#search').inputValue()!==row.note)await type('#search',row.note,'按备注搜索');await s.observed(within('#bills-list .bill',row.note),'匹配账单');};
  const chip=(kind,v)=>click(`[data-kind="${kind}"][data-val="${v}"]`,'选择'+v);
  const selected=kind=>loc(`[data-kind="${kind}"].is-on`).evaluate(el=>[...el.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent).join('').trim());
  const billMonth=async v=>{await bills();await choose('#f-month',v,'账单月份');};
  const billTotal=()=>loc('#bills-summary b');
  return buildRecipe(s,{
    home,total:'.hero .big',add:()=>tab('record','记一笔'),amount:'#amount',date:'#date',note:'#note',
    submit:'#save-btn',errorFor:{amount:'#err-amount',date:'#err-date'},close:async()=>{if(await loc('#cancel-edit').isVisible())await click('#cancel-edit','取消修改');else await home();},
    set:{category:v=>chip('cat',v),member:v=>chip('mem',v)},read:{category:()=>selected('cat'),member:()=>selected('mem')},
    category:(n,v)=>s.money(within('.legend .row',n).locator('.amt'),v,n),member:(n,v)=>s.money(within('.mrow',n).locator('.t b:last-child'),v,n),
    countInitial:async()=>{await home();await s.check((await s.observed(within('.hero .cell','笔支出').locator('b'),'当月笔数'))==='12','仍有12笔账单');},
    find,edit:async row=>{await find(row);await s.click(within('#bills-list .bill',row.note).locator('.mid'),'修改账单');},
    month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
    otherMonthPaths:{trend:{select:async v=>{if(v==='2026-10')await click('[data-jump-month="2026-10"]','点十月柱查看账单');else await billMonth(v);},total:billTotal},bills:{select:billMonth,total:billTotal}}
  });
};
