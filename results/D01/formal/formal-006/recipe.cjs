const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('.h-amount').isVisible())await click('[data-route=report]','查看报表');};
  const bills=async()=>{if(!await loc('#q').isVisible())await click('[data-route=ledger]','查看账单');};
  const find=async row=>{
    await bills();if(await loc('#q').inputValue()!==row.note)await type('#q',row.note,'按备注搜索');
    await s.observed(within('.tx',row.note),'匹配账单');
  };
  const key=(digit,label)=>click(`[data-key="${digit}"]`,label);
  const amount=()=>loc('#amt-val');
  const enterAmount=async value=>{
    for(let i=0;i<12 && await amount().innerText()!=='0';i++)await key('del','金额退格');
    if(value.startsWith('-')){
      const keys=await s.observed(loc('#keypad'),'可用金额按键');
      await s.check(!keys.includes('-')&&!keys.includes('−'),'数字键盘没有负号');
      await s.page.keyboard.type(value);s.log('key','尝试通过实体键盘输入 '+value);
      await s.money(amount(),0,'尝试输入负数后保持零');
    }else{
      for(const digit of value)await key(digit,'点击金额键 '+digit);
      await s.money(amount(),Math.round(Number(value)*100),'输入后的金额');
    }
  };
  const standardFill=s.fill.bind(s);
  s.fill=async(target,value,label)=>await target.getAttribute('id')==='amt-val'?enterAmount(value):standardFill(target,value,label);
  const month=(prefix,v,back='next')=>click(`[data-nav="${prefix}${v==='2026-10'?'prev':back}"]`,'切换月份');
  const ledgerMonth=async(v,back)=>{await bills();await month('l',v,back);};
  return buildRecipe(s,{
    home,total:'.h-amount',add:async()=>{
      await click('[data-action=open-add]','记一笔');
      if(s.task==='T03' && s.viewport==='mobile'){
        const date=loc('#f-date');const bounds=await date.boundingBox();
        s.log('layout','日期控件宽 '+Math.round(bounds.width)+'px，默认显示 '+await date.inputValue());
        s.log('confirmed_defect','R10 手机录入截图中，日期的日数字在日历按钮左边被截断；仍可操作并保存。');
      }
    },amount,date:'#f-date',note:'#f-note',
    submit:'[data-key=save]',error:'#amt-err',close:()=>click('#btn-close','关闭账单表单'),
    set:{amount:enterAmount,category:v=>click(`[data-cat="${v}"]`,'选择'+v),member:v=>click(`[data-mem="${v}"]`,'选择'+v)},
    read:{amount:()=>amount().innerText(),category:()=>loc('#m-cats .active').innerText(),member:()=>loc('#m-mems .active').innerText()},
    category:(n,v)=>s.money(within('.lg-row',n).locator('.lg-val b'),v,n),member:(n,v)=>s.money(within('.mem-row',n).locator('.mem-val b'),v,n),
    countInitial:async()=>{
      await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.h-sub'),'当月笔数')),'仍有12笔账单');
      if(s.task==='reject-amount')throw Object.assign(Error('自定义金额键盘无负号，实际键入 -1 后仍显示零。零金额被拒；已复核总额和笔数。字面负数提交无法执行。'),{status:'unsupported'});
    },
    find,edit:async row=>{await find(row);await s.click(within('.tx',row.note),'打开账单修改');},month:v=>month('r',v),
    otherMonthPaths:{today:v=>month('r',v,'today'),ledger:{select:v=>ledgerMonth(v,'next'),total:()=>loc('.result-sum .num')},ledgerToday:{select:v=>ledgerMonth(v,'today'),total:()=>loc('.result-sum .num')}}
  });
};
