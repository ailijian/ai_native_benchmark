const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const press=async key=>{await s.page.keyboard.press(key);s.log('key',key);};
  const covered=async target=>{await target.scrollIntoViewIfNeeded();return target.evaluate(el=>{
    const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return !!hit?.closest('#sheet-root')&&!el.closest('#sheet-root');
  });};
  const reach=async target=>{
    const direction=await target.evaluate(el=>{
      const a=document.activeElement;
      return a!==document.body&&!!(a.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_PRECEDING)?'Shift+Tab':'Tab';
    });
    for(let i=0;i<90;i++){
      if(await target.evaluate(el=>el===document.activeElement))return;
      await press(direction);
    }
    throw Object.assign(Error('通过键盘未能到达已知控件'),{status:'locator_unresolved'});
  };
  const pointer=s.click.bind(s);
  s.click=async(target,label)=>{
    if(!await covered(target))return pointer(target,label);
    await reach(target);await press('Space');s.log('read','使用键盘启用 '+label);
  };
  const home=async()=>{
    if(await loc('[data-guide-close]').isVisible())await click('[data-guide-close]','关闭首次使用指南');
    if(!await loc('.hero-total').isVisible())await click('#tab-overview','概览');
  };
  const bills=async()=>{if(!await loc('#l-search').isVisible())await click('#tab-ledger','账单');};
  const rowByNote=r=>within('#ledger-list .bill-item',r.note);
  const find=async row=>{await bills();if(await loc('#l-search').inputValue()!==row.note)await type('#l-search',row.note,'搜索备注');await s.observed(rowByNote(row),'匹配账单');};
  const field=(add,edit)=>()=>s.page.locator(add+':visible, '+edit+':visible').last();
  const amount=field('#amount-display','#e-amount');
  const key=v=>click('#keypad [data-key="'+v+'"]','金额键 '+v);
  const enterAmount=async v=>{
    for(let i=0;i<12&&await loc('#amount-display').innerText()!=='0.00';i++)await key('del');
    await s.check(await loc('#amount-display').innerText()==='0.00','金额显示为零');
    if(v.startsWith('-')){
      await s.observed(loc('#keypad'),'实际提供的金额键盘');
      if(await covered(amount()))await reach(loc('#keypad [data-key="1"]'));
      else await s.click(amount(),'点击金额显示区');
      await s.page.keyboard.type(v);s.log('key','实体键盘输入 '+v);
      await s.observed(amount(),'键入负数后的显示');
    }else{
      for(const digit of v)await key(digit);
      await s.money(amount(),Math.round(Number(v)*100),'键盘输入金额');
    }
  };
  const fill=s.fill.bind(s);
  s.fill=async(target,v,label)=>{
    if(await target.getAttribute('id')==='amount-display')return enterAmount(v);
    if(!await covered(target))return fill(target,v,label);
    if(await target.getAttribute('type')==='date' && v==='2026-11-27'){
      const yesterday=loc('[data-date="2026-11-27"]');
      await s.click(yesterday,'选择昨天 11月27日');
    }else{
      await reach(target);
      if(await target.getAttribute('type')==='date'){
        if(v!=='')throw Object.assign(Error('未映射其他日期的键盘路线'),{status:'unsupported'});
        await reach(loc('#date-chips button:last-child'));await press('Tab');
        if(!await target.evaluate(el=>document.activeElement===el))await reach(target);
        await press('ArrowRight');await press('ArrowRight');await press('Backspace');await press('Tab');
        s.log('read','键盘清除后的日期值 '+await target.inputValue());
      }else{
        if(await target.inputValue())await press('ControlOrMeta+a');
        if(v){await s.page.keyboard.insertText(v);s.log('key',label+' '+v);}else await press('Backspace');
      }
    }
    if(await target.inputValue()!==v)throw Object.assign(Error('键盘未能设置可见输入框 '+label),{status:'locator_unresolved'});
    s.log('read',label+' 的可见输入值为 '+v);
  };
  const select=s.select.bind(s);s.select=async(target,v,label)=>{
    if(!await covered(target))return select(target,v,label);
    const order=['','2026-11','2026-10'];
    await reach(target);await press('Space');
    const old=await target.inputValue();s.log('read','月份菜单打开 '+await target.evaluate(el=>el.matches(':open'))+'，起始值 '+old);
    const delta=order.indexOf(v)-order.indexOf(old);
    for(let i=0;i<Math.abs(delta);i++)await press(delta>0?'ArrowDown':'ArrowUp');
    await press('Enter');
    for(let i=0;i<3&&await target.inputValue()!==v;i++){await reach(target);await press('2');s.log('read','年份首字切换后 '+await target.inputValue());}
    if(await target.inputValue()!==v)throw Object.assign(Error('未能通过可见账单月份菜单选中 '+v),{status:'locator_unresolved'});
    s.log('read',label+' '+v);
  };
  const chip=(k,v)=>click('[data-chip-kind="'+k+'"][data-chip="'+v+'"]','选择'+v);
  const selected=k=>loc('#sheet-root [data-chip-kind="'+k+'"][aria-pressed=true]').evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim());
  const arrow=v=>click('[data-month-nav="'+(v==='2026-10'?'-1':'1')+'"]','概览月份');
  const ledgerTotal=()=>loc('#l-summary > span:last-child b');
  const ui=buildRecipe(s,{
    async checkObstruction(){
      await home();const target=loc('#tab-add');
      if(await covered(target)){
        const box=await target.boundingBox();
        await s.page.mouse.click(box.x+box.width/2,box.y+box.height/2);s.log('click','点击记一笔');
        await press('Escape');await s.page.mouse.click(box.x+box.width/2,box.y+box.height/2);s.log('click','按 Escape 后再次点击');
        if(await covered(target)&&!await loc('#amount-display').isVisible()){
          s.log('confirmed_block','R10 首次引导关闭后，空遮罩一直拦截点击并模糊背景');
          for(const id of ['R01','R02','R03'])s.log('confirmed_defect',id+' 已可读取渲染的金额，固定遮罩使屏幕持续模糊');
          for(const id of ['R05','R06','R07'])s.log('confirmed_defect',id+' 账单或月份入口的点击被拦截，使用真实键盘导航');
          await s.shot('blocked-pointer');
        }
      }
      return null;
    },
    home,total:'.hero-total',add:async()=>{
      await click('#tab-add','记一笔');
      if(s.task==='T03' && await covered(amount())){
        await s.shot('entry-keyboard');
        try{await amount().click({trial:true});}catch(e){if(e.name!=='TimeoutError')throw e;
          throw Object.assign(Error('通过键盘打开了录入页，金额控件被固定遮罩拦截，无法完成冻结套件的指针检查。'),{status:'unsupported'});}
      }
    },amount,date:field('#input-date','#e-date'),note:field('#input-note','#e-note'),
    submit:field('#btn-save','[data-save-bill]'),errorFor:{amount:'#error-amount',date:'#error-form'},
    close:async()=>{if(await loc('#e-amount').isVisible())await click('button[data-close-sheet]','关闭编辑');else await home();},
    set:{amount:enterAmount,category:v=>chip('cat',v),member:v=>chip('mem',v)},read:{category:()=>selected('cat'),member:()=>selected('mem')},
    category:(n,v)=>s.money(within('[data-breakdown=category] .bd-row',n).locator('.bd-amt'),v,n),
    member:(n,v)=>s.money(within('[data-breakdown=member] .bd-row',n).locator('.bd-amt'),v,n),
    countInitial:async()=>{await home();await s.check(/^12\s*笔$/.test(await s.observed(loc('.hero-top span:last-child'),'本月笔数')),'仍有12笔');},
    find,edit:async row=>{await find(row);await s.click(rowByNote(row),'打开账单修改');},
    month:arrow,otherMonthPaths:{
      current:v=>v==='2026-10'?arrow(v):click('[data-goto-current]','回到本月'),
      ledger:{select:async v=>{await bills();await choose('#l-month',v,'筛选账单月份');},total:ledgerTotal},
      monthBills:{select:async v=>{await home();await arrow(v);await click('[data-open-ledger]','查看所选月的全部账单');},total:ledgerTotal}
    }
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async k=>{
    const feedback=await submitInvalid(k);
    if(s.task==='reject-'+k){
      await s.observed(loc('#today-sum'),'提交后当天摘要');
      await s.shot('submission-'+k);
      await home();await s.observed(loc('.hero-top span:last-child'),'提交后本月笔数');await s.observed(loc('.hero-total'),'提交后本月总额');
      const added=within('#view-overview .bill-item','校准晚餐');if(await added.count())await s.observed(added,'提交后实际新增的账单');
    }
    return feedback;
  };
  return ui;
};
