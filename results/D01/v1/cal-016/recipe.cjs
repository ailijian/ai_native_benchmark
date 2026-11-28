const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('.hero-amount').isVisible())await click('button[data-view=stats]','本月');};
  const find=async row=>{
    if(!await loc('#kw').isVisible())await click('button[data-view=ledger]','账单');
    await type('#kw',row.note,'搜索账单');await s.observed(within('.entry',row.note),'匹配账单');
  };
  const chip=(k,v)=>s.click(within('.chip[data-kind='+k+']',v),'选择'+v);
  const value=k=>loc('.chip.is-on[data-kind='+k+']').getAttribute('data-name');
  return buildRecipe(s,{
    home,total:'.hero-amount',add:async()=>{
      await click('#fabAdd','首页记一笔');
      if(await loc('#f-amount').isVisible())return;
      await s.observed(loc('.hero-amount'),'点击后仍为总览，未打开录入');
      s.log('confirmed_defect','R04 总览记一笔无响应，账单空搜索结果提供可用替代入口');
      s.log('confirmed_defect','R10 总览主要记账入口点击后未进入表单');
      await click('button[data-view=ledger]','到账单找记账入口');await type('#kw','无匹配的测试搜索','查看空搜索结果');
      await click('[data-act=add]','从空状态记一笔');
    },amount:'#f-amount',date:'#f-date',note:'#f-note',
    submit:'[data-act=save]',errorFor:{amount:'#e-amount',date:'#e-date'},close:()=>click('button.sheet-x','关闭'),
    category:(n,v)=>s.money(loc('.legend-row[data-name="'+n+'"] .amt'),v,n),
    member:(n,v)=>s.money(loc('.bar-row[data-name="'+n+'"] .amt'),v,n),
    countInitial:async()=>{await home();await s.check(/12\s*笔/.test(await s.observed(within('.hero-grid li','记录笔数'),'笔数')),'仍有12笔账单');},
    set:{category:v=>chip('category',v),member:v=>chip('member',v)},read:{category:()=>value('category'),member:()=>value('member')},
    find,edit:async row=>{await find(row);await s.click(within('.entry',row.note),'编辑匹配账单');},
    month:v=>click(v==='2026-10'?'[data-act=month-prev]':'[data-act=month-next]','切换月份'),
    otherMonthPaths:{today:v=>click(v==='2026-10'?'[data-act=month-prev]':'[data-act=month-today]','查看上月或返回本月')}
  });
};
