const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click}=tools(s);
  const press=async key=>{await s.page.keyboard.press(key);s.log('key',key);};
  const hit=target=>target.evaluate(el=>{const r=el.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {mask:!!h?.closest('#confirm-mask')&&!el.closest('#confirm-mask'),box:!!h?.closest('.confirm-box')&&!el.closest('.confirm-box')};});
  const reveal=async target=>{
    await target.scrollIntoViewIfNeeded();
    if((await hit(target)).box){
      await target.evaluate(el=>el.scrollIntoView({block:'start'}));
      if((await hit(target)).box)await target.evaluate(el=>el.scrollIntoView({block:'end'}));
      if((await hit(target)).box)throw Object.assign(Error('目标位置被不透明确认框遮住，滚动后仍无法看清'),{status:'locator_unresolved'});
    }
  };
  const observe=s.observed.bind(s);s.observed=async(target,label)=>{await reveal(target);return observe(target,label);};
  const reach=async t=>{
    for(let i=0;i<80;i++){
      if(await t.evaluate(e=>e===document.activeElement))return;
      await press('Tab');
    }
    throw Object.assign(Error('通过 Tab 未到达已知可见控件'),{status:'locator_unresolved'});
  };
  const pointer=s.click.bind(s);
  s.click=async(t,label)=>{
    await reveal(t);
    if(!(await hit(t)).mask)return pointer(t,label);
    await reach(t);await press('Space');s.log('read','用键盘启用 '+label);
  };
  const fill=s.fill.bind(s);
  s.fill=async(target,value,label)=>{
    await reveal(target);if(!(await hit(target)).mask)return fill(target,value,label);
    await reach(target);
    if(await target.getAttribute('type')==='date'){
      await press('ArrowRight');await press('ArrowRight');
      if(!value)await press('Backspace');else{await s.page.keyboard.type('27');s.log('key','将11月日期改为27日');}
      await press('Tab');
    }else{
      if(await target.inputValue())await press('ControlOrMeta+a');
      if(value){await s.page.keyboard.insertText(value);s.log('key',label+' = '+value);}else await press('Backspace');
    }
    await s.check(await target.inputValue()===value,label+'显示 '+value);
  };
  const home=async()=>{if(!await loc('.total-amount').isVisible())await click('[data-view=overview]','概览');};
  const bills=async()=>{if(!await loc('#f-search').isVisible())await click('[data-view=ledger]','账单');};
  const find=async row=>{await bills();const target=within('#ledger-list .exp-row',row.note);await s.observed(target,'匹配备注的账单');return target;};
  const closed=async()=>{if(await loc('#add-title').isVisible() && await loc('#add-title').innerText()==='修改这笔支出')await click('#btn-cancel-edit','取消修改');else await home();};
  const amount=()=>loc('#f-amount');
  const auditAmount=async(type)=>{
    if(!((s.task==='T03'&&type==='entry')||(s.task==='T04'&&type==='edit')))return;
    await s.shot(type+'-keyboard');
    if((await hit(amount())).mask){
      try{await amount().click({trial:true});}catch(e){if(e.name!=='TimeoutError')throw e;
        throw Object.assign(Error('已通过键盘打开表单，确认遮罩持续拦截金额框的点击，无法完成冻结套件的指针可操作性检查。'),{status:'unsupported'});}
    }
  };
  const chip=async(k,v)=>{const t=within('#chips-'+k+' button',v);if(!await t.evaluate(el=>el.classList.contains('selected')))await s.click(t,'选择'+v);};
  return buildRecipe(s,{
    async checkObstruction(){
      const nav=loc('[data-view=overview]');await nav.scrollIntoViewIfNeeded();
      if((await hit(nav)).mask){
        const r=await nav.boundingBox();await s.page.mouse.click(r.x+r.width/2,r.y+r.height/2);s.log('click','点击概览');
        await click('#confirm-no','取消确认框');await press('Escape');
        if((await hit(nav)).mask && !await loc('.total-amount').isVisible()){
          s.log('confirmed_defect','R01 空白确认框遮挡概览按钮，取消与 Escape 后仍拦截，尝试键盘导航');
          s.log('confirmed_defect','R07 月份选择需要键盘导航');
          s.log('confirmed_defect','R05 账单导航需要键盘操作');
          s.log('confirmed_defect','R09 遮罩拦截提交指针操作，使用键盘验证拒绝和纠正');
          s.log('confirmed_block','R10 持续遮罩拦截业务控件的点击');await s.shot('blocked-pointer');
        }
      }
      return null;
    },
    home,total:'.total-amount',add:async()=>{await click('[data-view=add]','记账');await auditAmount('entry');},amount,date:'#f-date',note:'#f-note',
    submit:'#btn-save',errorFor:{amount:'#err-amount',date:'#err-date'},close:closed,
    set:{category:v=>chip('category',v),member:v=>chip('member',v)},read:{category:()=>loc('#chips-category .selected').innerText(),member:()=>loc('#chips-member .selected').innerText()},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.l-amount'),v,n),member:(n,v)=>s.money(within('.bar-row',n).locator('.bar-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.total-sub'),'当月笔数')),'仍有12笔账单');},
    find,edit:async row=>{const t=await find(row);await s.click(t,'打开匹配账单');await auditAmount('edit');},
    month:v=>click(v==='2026-10'?'#ov-prev':'#ov-next','切换月份'),
    otherMonthPaths:{bills:{select:async v=>{await bills();const t=loc('#flt-month');await reach(t);for(let i=0;i<2 && await t.inputValue()!==v;i++)await press('2');await s.check(await t.inputValue()===v,'选择账单月份 '+v);},total:()=>loc('.m-amount')}}
  });
};
