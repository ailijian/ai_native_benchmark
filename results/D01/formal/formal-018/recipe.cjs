const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const home=async()=>{if(!await loc('.tc-num').isVisible())await click('[data-tab=overview]','本月总览');};
  const bills=async()=>{if(!await loc('#bill-q').isVisible())await click('[data-tab=bills]','到账单');};
  const find=async row=>{await bills();if(await loc('#bill-q').inputValue()!==row.note)await type('#bill-q',row.note,'按备注搜索');await s.observed(within('.bill-row',row.note),'匹配账单');};
  const keypad=async value=>{
    if(await loc('#ro-num').innerText()!=='0.00')await click('[data-key=clear]','清空金额');
    if(value.startsWith('-')){await s.page.keyboard.type(value);s.log('key','实体键盘输入 '+value);await s.observed(loc('#ro-num'),'实际显示金额');}
    else {for(const digit of value)await click(`[data-key="${digit==='.'?'dot':digit}"]`,'金额键 '+digit);
      const shown=await s.observed(loc('#ro-num'),'屏幕键盘输入后的金额');
      if(Number(shown.replaceAll(',',''))!==Number(value)){
        s.log('confirmed_defect','R04 点击屏幕小数点后金额显示 '+shown+'，需要用实体键盘输入小数点');
        s.log('confirmed_defect','R10 屏幕键盘小数点无法完成含分的金额录入');
        await click('[data-key=clear]','清空错误金额');await s.page.keyboard.type(value);s.log('key','实体键盘输入 '+value);
      }
      await s.money(loc('#ro-num'),Math.round(Number(value)*100),'输入后的金额');}
  };
  const originalFill=s.fill.bind(s);
  s.fill=async(target,value,label)=>await target.getAttribute('id')==='ro-num'?keypad(value):originalFill(target,value,label);
  const month=(v,back='next')=>click(`[data-action="month-${v==='2026-10'?'prev':back}"]`,'切换月份');
  const ui=buildRecipe(s,{
    home,total:'.tc-num',add:()=>click('[data-tab=add]','记一笔'),amount:'#ro-num,#ed-amount',date:'input[data-action=set-date]',note:'#note-input',
    submit:'[data-key=save],#ed-save',error:'#err-amount,#err-member,#ed-err',close:async()=>{if(await loc('button[data-action=close-sheet]').isVisible())await click('button[data-action=close-sheet]','关闭账单编辑');else await home();},
    set:{amount:keypad,category:v=>click(`[data-action=pick-category][data-value="${v}"]`,'选择'+v),member:v=>click(`[data-action=pick-member][data-value="${v}"]`,'选择'+v)},
    read:{category:()=>loc('[data-action=pick-category].is-on').innerText(),member:()=>loc('[data-action=pick-member].is-on').evaluate(button=>[...button.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim())},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.lg-num'),v,n),member:(n,v)=>s.money(within('.bar-row',n).locator('.br-num'),v,n),
    countInitial:async()=>{await home();await s.check(/12\s*笔/.test(await s.observed(loc('.tc-meta'),'当月笔数')),'仍有12笔账单');},
    find,edit:async row=>{await find(row);await s.click(within('.bill-row',row.note),'修改匹配账单');},month:v=>month(v),
    otherMonthPaths:{today:v=>month(v,'today'),bars:async v=>{if(v==='2026-10')await click('[data-action=set-month][data-value="2026-10"]','近半年走势选择10月');else await month(v);},bills:{select:async v=>{await bills();await choose('#f-month',v,'筛选月份');},total:()=>loc('.bills-sum b:last-child')}}
  });
  const invalid=ui.submitInvalid;
  ui.submitInvalid=async k=>{const feedback=await invalid(k);await s.observed(loc('.strip'),'尝试保存后当前月笔数和总额');return feedback;};
  const save=ui.save;
  ui.save=async()=>{
    await save();
    if(s.task.startsWith('recover-') && await loc('#err-amount').isVisible()){
      const err=await s.observed(loc('#err-amount'),'改正后的提交反馈');
      await s.check(!err,'改正后保存应成功；实际提示 '+err);
    }
  };
  return ui;
};
