const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const home=async()=>{if(!await loc('#stats-total').isVisible())await click('[data-tab=stats]','统计');};
  const bills=async()=>{if(!await loc('#search-input').isVisible())await click('[data-tab=list]','账单');};
  const find=async row=>{await bills();if(await loc('#search-input').inputValue()!==row.note)await type('#search-input',row.note,'搜索备注');await s.observed(within('.exp-item',row.note),'匹配账单');};
  const keypad=async v=>{
    const display=loc('#amount-display');if(!/0\.00$/.test(await display.innerText()))await click('[data-key=clear]','清空金额');
    if(v.startsWith('-')){
      const keys=await s.observed(loc('#keypad'),'可见金额按键');await s.check(!keys.includes('-')&&!keys.includes('−'),'屏幕金额键盘没有负号');
      await s.page.keyboard.type(v);s.log('key','实体键盘尝试输入 '+v);await s.money(display,0,'尝试输入负数后保持零');
    }else{for(const d of v)await click(`[data-key="${d}"]`,'金额键 '+d);await s.money(display,Math.round(Number(v)*100),'输入后的金额');}
  };
  const fill=s.fill.bind(s);s.fill=async(t,v,label)=>await t.getAttribute('id')==='amount-display'?keypad(v):fill(t,v,label);
  return buildRecipe(s,{
    home,total:'#stats-total',add:()=>click('[data-tab=add]','记一笔'),amount:'#amount-display,#edit-amount',date:'#input-date,#edit-date',note:'#input-note,#edit-note',submit:'#btn-save,#btn-edit-save',errorFor:{amount:'#amount-error',date:'#form-error'},
    close:async()=>{if(await loc('#btn-edit-cancel').isVisible())await click('#btn-edit-cancel','关闭编辑');else await home();},
    set:{amount:keypad,category:v=>click(`.c-chip[data-category="${v}"]`,'选择'+v),member:v=>click(`.m-chip[data-member="${v}"]`,'选择'+v)},
    read:{category:()=>loc('#edit-category').evaluate(el=>el.selectedOptions[0].textContent.trim()),member:()=>loc('#edit-member').evaluate(el=>el.selectedOptions[0].textContent.trim())},
    category:(n,v)=>s.money(within('#cat-legend .legend-row',n).locator('.amt'),v,n),member:(n,v)=>s.money(within('#member-bars .bar-row',n).locator('.num'),v,n),
    countInitial:async()=>{await home();await s.check(/12\s*笔/.test(await s.observed(loc('#stats-total-label'),'当月笔数')),'仍有12笔账单');
      if(s.task==='reject-amount')throw Object.assign(Error('金额键盘无负号，实体键盘输入 -1 后仍为零；零金额提交已拒，已核对笔数和总额。字面负数提交无法执行。'),{status:'unsupported'});
    },
    find,edit:async row=>{await find(row);await s.click(within('.exp-item',row.note),'修改匹配账单');},month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
    otherMonthPaths:{bills:{select:async v=>{await bills();await choose('#filter-month',v,'查看账单月份');},total:()=>loc('#list-summary b:nth-of-type(2)')}}
  });
};
