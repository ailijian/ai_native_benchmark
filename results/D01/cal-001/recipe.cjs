const {buildRecipe,tools}=require('../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{
    if(!await loc('#total').isVisible()) await click('[data-view="overview"]','家庭概览');
  };
  const find=async row=>{
    if(await loc('#all-bills').isVisible()) await click('#all-bills','查看全部账单');
    await type('#search',row.note,'查找账单');
    await s.observed(within('#bills tr',row.note),'匹配账单');
  };
  return buildRecipe(s,{
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#bill-count'),'当月笔数')),'仍有12笔账单'),
    home,total:'#total', add:()=>click('#add','记一笔'),
    amount:'#amount',date:'#date',memberField:'#member',note:'#note',submit:'#expense-form [type=submit]',error:'#form-error',
    set:{category:name=>s.click(within('#category-options button',name),'选择'+name)},
    read:{category:()=>loc('#category-options .selected,#category-options .active,#category-options [aria-pressed=true]').innerText().then(t=>t.replace(/[^\u4e00-\u9fff]/g,''))},
    close:()=>click('#cancel','取消'),
    category:(n,v)=>s.money(within('#categories > *',n),v,n),
    member:(n,v)=>s.money(within('#members > *',n),v,n),
    month:date=>click(date==='2026-10'?'#prev-month':'#next-month','切换月份'),
    find,edit:async row=>{await find(row);await s.click(within('#bills tr',row.note).getByRole('button').first(),'编辑匹配账单');}
  });
};
