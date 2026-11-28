const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('.s-total').isVisible())await click('#tab-ledger','看账本');};
  const find=async row=>{
    if(!await loc('#flt-keyword').isVisible())await click('#tab-bills','查账单');
    await type('#flt-keyword',row.note,'搜索备注');await s.observed(within('#bills-result .exp-row',row.note),'搜索结果');
  };
  const chip=(k,v)=>s.click(within('#f-'+k+' .chip',v),'选择'+v);
  const selected=k=>loc('#f-'+k+' .selected').getAttribute('data-v');
  return buildRecipe(s,{
    home,total:'.s-total',add:()=>click('#tab-add','记一笔'),amount:'#f-amount',date:'#f-date',note:'#f-note',
    submit:'#f-save',error:'#form-errors',close:()=>click('#sheet-close','关闭'),
    category:(n,v)=>s.money(within('.cat-row:has(.cat-amount)',n).locator('.cat-amount'),v,n),
    member:(n,v)=>s.money(within('.mem-row',n).locator('.mem-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/12\s*笔/.test(await s.observed(loc('.s-meta'),'本月笔数')),'仍有12笔账单');},
    set:{category:v=>chip('categories',v),member:v=>chip('members',v)},read:{category:()=>selected('categories'),member:()=>selected('members')},
    find,edit:async row=>{await find(row);await s.click(within('#bills-result .exp-row',row.note),'查看并修改账单');},
    month:v=>click(v==='2026-10'?'#month-prev':'#month-next','切换月份')
  });
};
