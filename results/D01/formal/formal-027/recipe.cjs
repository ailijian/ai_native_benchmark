const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('.stat-hero-value').isVisible())await click('[data-tab=stats]','统计');};
  const bills=async()=>{if(!await loc('#searchInput').isVisible())await click('[data-tab=list]','明细');};
  const find=async row=>{await bills();if(await loc('#searchInput').inputValue()!==row.note)await type('#searchInput',row.note,'按备注搜索');await s.observed(within('.expense',row.note),'匹配账单');};
  const amount=()=>loc('.amount-display');
  const key=v=>click(`[data-key="${v}"]`,'金额键 '+v);
  const enterAmount=async v=>{
    for(let i=0;i<12&&!await amount().evaluate(el=>el.classList.contains('placeholder'));i++)await key('del');
    if(v.startsWith('-')){
      const keys=await s.observed(loc('.keypad'),'可见金额键盘');await s.check(!keys.includes('-')&&!keys.includes('−'),'没有负号键');
      await s.page.keyboard.type(v);s.log('key','实体键盘尝试输入 '+v);await s.money(amount(),0,'输入负数后保持零');
    }else{for(const d of v)await key(d);await s.money(amount(),Math.round(Number(v)*100),'录入金额');}
  };
  const fill=s.fill.bind(s);s.fill=async(t,v,label)=>await t.evaluate(el=>el.matches('.amount-display'))?enterAmount(v):fill(t,v,label);
  const chip=(k,v)=>click(`[data-kind="${k}"][data-name="${v}"]`,'选择'+v);
  const selected=k=>loc(`[data-kind="${k}"].selected`).evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim());
  const month=(id,v,back='next')=>click(`[data-mnav="${id}-${v==='2026-10'?'prev':back}"]`,'切换月份');
  const listMonth=async(v,back)=>{await bills();await month('l',v,back);};
  const listTotal=()=>loc('.month-subtotal b');
  return buildRecipe(s,{
    home,total:'.stat-hero-value',add:()=>click('[data-tab=add]','记账'),amount,date:'#dateInput',note:'#noteInput',submit:'[data-action=save]',errorFor:{amount:'.field-error',date:'#toast.show'},
    close:async()=>{if(await loc('[data-action=cancel-edit]').isVisible())await click('[data-action=cancel-edit]','取消修改');else await home();},
    set:{amount:enterAmount,category:v=>chip('cat',v),member:v=>chip('member',v)},read:{amount:()=>amount().innerText().then(t=>t.replace('¥','').trim()),category:()=>selected('cat'),member:()=>selected('member')},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.legend-amount'),v,n),member:(n,v)=>s.money(within('.member-row',n).locator('.member-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/^12\s*笔/.test(await s.observed(loc('.stat-hero-sub'),'当月笔数')),'仍有12笔账单');
      if(s.task==='reject-amount')throw Object.assign(Error('数字键盘无负号且实体键盘输入 -1 后金额保持零。零金额提交被拒，已核对总额和笔数；字面负数提交无法执行。'),{status:'unsupported'});
    },
    find,edit:async row=>{await find(row);await s.click(within('.expense',row.note),'修改匹配账单');},month:v=>month('s',v),
    otherMonthPaths:{today:v=>month('s',v,'today'),bills:{select:v=>listMonth(v,'next'),total:listTotal},billsToday:{select:v=>listMonth(v,'today'),total:listTotal}}
  });
};
