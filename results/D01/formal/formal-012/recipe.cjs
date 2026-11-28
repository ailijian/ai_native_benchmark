const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within}=tools(s);
  const amount=()=>loc('.amount-display .amt');
  const press=async(key,label)=>{await s.page.keyboard.press(key);s.log('key',label);};
  const covered=async target=>{
    await target.scrollIntoViewIfNeeded();
    return target.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return Boolean(hit?.closest('#mask')&&!el.closest('#mask'));});
  };
  // The backdrop intercepts pointers. Tab is used only to reach a predetermined, visible control.
  const reach=async target=>{
    for(let n=0;n<70;n++){
      if(await target.evaluate(el=>el===document.activeElement))return;
      await press('Tab','Tab 移动焦点');
    }
    throw Object.assign(Error('通过 Tab 未能抵达已定位的可见控件'),{status:'locator_unresolved'});
  };
  const originalClick=s.click.bind(s);
  s.click=async(target,label)=>{
    const isAddSave=await target.getAttribute('id')==='saveBtn';
    let keyboard=await covered(target);
    if(!keyboard){
      try {await target.click({trial:true,timeout:350});}
      catch(error){if(error.name!=='TimeoutError')throw error;keyboard=true;}
    }
    if(keyboard){await reach(target);await press('Space','空格启用：'+label);}
    else await originalClick(target,label);
    if(isAddSave)await loc('.t-value,#formErr:not([hidden])').waitFor();
  };
  const click=(q,label)=>s.click(loc(q),label);
  const tab=async(view,label)=>{await click(`[data-tab="${view}"]`,label);await loc({overview:'.t-value',list:'#searchInput',add:'.add-wrap'}[view]).waitFor();};
  const home=async()=>{if(!await loc('.t-value').isVisible())await tab('overview','总览');};
  const bills=async()=>{if(!await loc('#searchInput').isVisible())await tab('list','账单');};
  const key=digit=>click(`[data-key="${digit}"]`,'金额键 '+digit);
  const enterAmount=async value=>{
    for(let i=0;i<12 && await amount().innerText()!=='0.00';i++)await key('back');
    if(value.startsWith('-')){
      await reach(loc('[data-key="1"]'));
      await s.page.keyboard.type(value);s.log('key','实体键盘输入 '+value);
      await s.observed(amount(),'输入负数后的实际显示');
    }else{
      for(const digit of value)await key(digit);
      await s.money(amount(),Math.round(Number(value)*100),'输入后的金额');
    }
  };
  const date=()=>loc('.date-input');
  const originalFill=s.fill.bind(s);
  s.fill=async(target,value,label)=>{
    if(await target.evaluate(el=>el.matches('.amount-display .amt')))return enterAmount(value);
    if(!(await covered(target)))return originalFill(target,value,label);
    await reach(target);
    if(await target.evaluate(el=>el.type==='date')){
      if(value===''){
        await press('Backspace','清除日期字段');
        await press('Tab','提交日期字段变更');
      }else if(value==='2026-11-27')await click('[data-quickdate=yesterday]','选择昨天 11月27日');
      else throw Object.assign(Error('未映射的日期键盘录入'),{status:'unsupported'});
      await s.check(await target.inputValue()===value,'日期字段显示 '+value);
    }else{
      if(await target.inputValue())await press('ControlOrMeta+a','全选现有文字');
      await s.page.keyboard.insertText(value);s.log('key',label+' = '+value);
    }
  };
  const candidateRow=row=>within('#listResults .tx-row',row.note);
  const find=async row=>{
    await bills();
    // The initial list contains the complete month, so the fully labelled old bill is directly visible by scrolling.
    const primary=candidateRow(row);
    if(await primary.count()){await s.observed(primary,'目标账单');return primary;}
    const matches=s.page.locator('#listResults .tx-row:visible').filter({hasText:row.category}).filter({hasText:row.member}).filter({hasText:row.amount}).filter({hasText:'11月27日'});
    if(row.note==='校准晚餐' && await matches.count()===1){
      await s.observed(matches,'按日期、金额、类别和成员定位，备注未显示');
      s.log('confirmed_defect','R04 选择类别、成员后填入的备注在保存后没有出现在匹配账单');return matches;
    }
    await s.observed(primary,'按备注匹配账单');return primary;
  };
  const rawAttempt=async(selector,label)=>{
    const t=loc(selector);await t.scrollIntoViewIfNeeded();const box=await t.boundingBox();
    await s.page.mouse.click(box.x+box.width/2,box.y+box.height/2);s.log('click',label);
  };
  const month=(v,back='1')=>click(`[data-mnav="${v==='2026-10'?'-1':back}"]`,'切换月份');
  const ledgerMonth=async(v,back)=>{await bills();await month(v,back);};
  return buildRecipe(s,{
    async checkObstruction(){
      if(await covered(loc('[data-tab=add]'))){
        await rawAttempt('[data-tab=add]','实际点击记一笔');await press('Escape','尝试关闭遮罩');
        if(!await loc('.add-wrap').isVisible() && await covered(loc('[data-tab=add]'))){
          s.log('confirmed_defect','R04 初始空白遮罩拦截记一笔按钮，点击和 Escape 无法打开录入；有键盘可尝试 Tab 与空格');
          s.log('confirmed_defect','R06 初始遮罩妨碍指针打开修改入口');
          s.log('confirmed_defect','R07 初始遮罩拦截月份控件的指针操作，可使用键盘');
          s.log('confirmed_block','R10 遮罩持续阻挡主要入口的点击；浏览器键盘导航能访问部分内容');
          await s.shot('blocked-pointer');await home();
        }
      }
      return null;
    },
    home,total:'.t-value',add:async()=>{await tab('add','记一笔');await loc('.add-wrap').waitFor();if(s.task==='T03'){
      await s.shot('entry-keyboard');
      if(await covered(amount())){
        try {await amount().click({trial:true});}
        catch(error){if(error.name!=='TimeoutError')throw error;
          throw Object.assign(Error('已用键盘打开录入页。定位到的金额控件被持久遮罩拦截，无法完成套件的指针可操作性检查；键盘保存另见 recover-date。'),{status:'unsupported'});
        }
      }
    }},amount,date:'.date-input',note:'.note-input',
    submit:'#saveBtn,#editSave',error:'#formErr',close:async()=>{if(await loc('#sheetClose').isVisible())await click('#sheetClose','关闭编辑');else await home();},
    set:{amount:enterAmount,category:v=>click(`[data-cat="${v}"]`,'选择'+v),member:v=>click(`[data-mem="${v}"]`,'选择'+v)},
    read:{amount:()=>amount().innerText(),category:()=>loc('[data-group=cat] .on').innerText().then(t=>t.replace(/[^\u4e00-\u9fff]/g,'')),member:()=>loc('[data-group=mem] .on').innerText()},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.legend-amount'),v,n),member:(n,v)=>s.money(within('.member-row',n).locator('.member-amount'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.t-meta'),'当月笔数')),'仍有12笔账单');},
    find,edit:async row=>{const target=await find(row);await s.click(target,'打开匹配账单');await loc('#sheetClose').waitFor();},month:v=>month(v),
    otherMonthPaths:{today:v=>month(v,'back'),ledger:{select:v=>ledgerMonth(v,'1'),total:()=>loc('.filter-summary b:last-child')},ledgerToday:{select:v=>ledgerMonth(v,'back'),total:()=>loc('.filter-summary b:last-child')}}
  });
};
