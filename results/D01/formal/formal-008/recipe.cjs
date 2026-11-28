const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const match=r=>within('#txList .tx',r.note);
  const find=async row=>{if(await loc('#search').inputValue()!==row.note)await type('#search',row.note,'按备注搜索账单');await s.observed(match(row),'匹配账单');};
  const select=(kind,v)=>click('[data-action="pick-'+kind+'"][data-name="'+v+'"]','选择'+v);
  return buildRecipe(s,{
    home:async()=>{await loc('.hero-total').waitFor({state:'visible'});},total:'.hero-total',
    add:()=>click('#fab','记一笔'),amount:'#fAmount',date:'#fDate',note:'#fNote',submit:'#btnSave',errorFor:{amount:'#eAmount',date:'#eDate'},
    close:()=>click('#btnCancel','取消并返回'),set:{category:v=>select('cat',v),member:v=>select('member',v)},
    read:{category:async()=>(await loc('#fCats .active').innerText()).trim().split(/\s+/).at(-1),member:()=>loc('#fMembers .active').innerText()},
    category:(n,v)=>s.money(within('#catStats .stat-row',n).locator('.stat-amt'),v,n),
    member:(n,v)=>s.money(within('#memberStats .stat-row',n).locator('.stat-amt'),v,n),
    countInitial:async()=>{await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.hero-sub'),'本月笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(match(row),'编辑匹配的账单');},
    month:v=>click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份')
  });
};
