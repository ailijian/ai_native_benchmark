const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click}=tools(s);
  const key=async k=>{await s.page.keyboard.press(k);s.log('key',k);};
  const covered=async t=>{await t.scrollIntoViewIfNeeded();return t.evaluate(el=>{const r=el.getBoundingClientRect();return !!document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#modal-root')&&!el.closest('#modal-root');});};
  const reach=async t=>{for(let i=0;i<38;i++){if(await t.evaluate(el=>el===document.activeElement))return true;await key('Tab');}return false;};
  const pointer=s.click.bind(s);
  s.click=async(t,label)=>{
    if(!await covered(t))return pointer(t,label);
    if(!await reach(t))throw Object.assign(Error('Tab 未到达可见目标 '+label),{status:'locator_unresolved'});
    await key('Space');s.log('read','用键盘启用 '+label);
  };
  const fill=s.fill.bind(s);
  s.fill=async(t,v,label)=>{
    if(!await covered(t))return fill(t,v,label);
    if(!await reach(t))throw Object.assign(Error('Tab 未到达可见输入框 '+label),{status:'locator_unresolved'});
    if(await t.getAttribute('type')==='date'){
      await key('ArrowRight');await key('ArrowRight');
      if(v==='')await key('Backspace');else{await s.page.keyboard.type('27');s.log('key','将11月日期改为27日');}await key('Tab');
    }else{if(await t.inputValue())await key('ControlOrMeta+a');if(v){await s.page.keyboard.insertText(v);s.log('key',label+' = '+v);}else await key('Backspace');}
    const shown=await t.inputValue();
    if(v==='-1'){s.log('read','置入 -1 后金额框实际显示 '+shown);}
    else await s.check(shown===v,label+'显示 '+v);
  };
  const nav=(v,label)=>click(`.tab[data-view="${v}"]`,label);
  const home=async()=>{if(!await loc('.total-amount').isVisible())await nav('overview','总览');};
  const bills=async()=>{if(!await loc('#bills-search').isVisible())await nav('bills','账单');};
  const find=async row=>{await bills();const t=within('#bills-list .bill-item',row.note);await s.observed(t,'匹配账单');return t;};
  const amount=()=>loc('#add-amount,#ed-amount');
  const tryClick=async(t,label)=>{await t.scrollIntoViewIfNeeded();const r=await t.boundingBox();await s.page.mouse.click(r.x+r.width/2,r.y+r.height/2);s.log('click',label);};
  const month=(id,v)=>click(`[data-ms="${id}"][data-d="${v==='2026-10'?'-1':'1'}"]`,'切换月份');
  const billsMonth=async v=>{await bills();await month('bills',v);};
  const billTotal=()=>loc('.bills-summary b');
  const ui=buildRecipe(s,{
    async checkObstruction(){
      const t=loc('.tab[data-view=add]');if(await covered(t)){
        await tryClick(t,'点击记一笔');await key('Escape');await tryClick(t,'关闭遮罩后再按记一笔');
        if(await covered(t)&&!await loc('#add-amount').isVisible()){
          s.log('confirmed_block','R10 无内容遮罩持续拦截主要操作的点击');
          s.log('confirmed_defect','R05 前往账单需要键盘导航');s.log('confirmed_defect','R07 切换月份需要键盘导航');
          await s.shot('blocked-pointer');
        }
      }
      return null;
    },
    home,total:'.total-amount',add:async()=>{await nav('add','记一笔');if(s.task==='T03' && await covered(amount())){
      await s.shot('entry-keyboard');try{await amount().click({trial:true});}catch(e){if(e.name!=='TimeoutError')throw e;
      throw Object.assign(Error('键盘可打开新增页，遮罩拦截已定位的金额控件，冻结套件的指针检查无法完成。'),{status:'unsupported'});}
    }},amount,date:'#add-date,#ed-date',note:'#add-note,#ed-note',submit:'#add-save,[data-act=save]',errorFor:{amount:'#add-amount-error',date:'#toast'},
    close:async()=>{if(await loc('[data-act=close]').isVisible())await click('[data-act=close]','关闭编辑');else await home();},
    set:{category:v=>click(`[data-c="${v}"]`,'选择'+v),member:v=>click(`[data-m="${v}"]`,'选择'+v)},
    category:(n,v)=>s.money(within('.legend-row',n).locator('.legend-val'),v,n),member:(n,v)=>s.money(within('.member-row',n).locator('.member-top span'),v,n),
    countInitial:async()=>{await home();await s.check(/共\s*12\s*笔/.test(await s.observed(loc('.total-meta'),'当月笔数')),'仍有12笔账单');},
    find,edit:async row=>{
      const t=await find(row);
      if(await covered(t)){
        await tryClick(t,'点击要修改的旧账');
        if(!await loc('#ed-amount').isVisible() && !await reach(t)){
          throw Object.assign(Error('点击旧账被遮罩拦截。账单行不在 Tab 顺序内，遍历可见键盘入口未能打开此记录。'),{status:'fail'});
        }
      }else await s.click(t,'修改匹配账单');
    },
    month:v=>month('overview',v),otherMonthPaths:{bills:{select:billsMonth,total:billTotal},all:{select:async v=>{await bills();if(v==='2026-10')await month('bills',v);else{await click('#bills-all-months','查看全部');await click('#bills-all-months','返回本月');}},total:billTotal}}
  });
  ui.verifyRow=async row=>{
    const t=await find(row);await s.money(t.locator('.bill-amt'),Math.round(Number(row.amount)*100),'账单金额');
    const tag=await s.observed(t.locator('.bill-sub'),'账单类别、成员');await s.check(tag.includes(row.member)&&tag.includes(row.category),'匹配成员和类别');
    const day=await s.observed(t.locator('..').locator('.day-head b'),'账单日');const monthLabel=await s.observed(loc('#view-bills .month-label'),'账单所属月份');
    await s.check(day.startsWith(Number(row.date.slice(-2))+'日') && /2026\s*年\s*11\s*月/.test(monthLabel),'账单日期 '+row.date);
  };
  const save=ui.save;ui.save=async()=>{await save();if(s.task.startsWith('recover-')&&await loc('#add-amount-error').isVisible()){
    const err=await s.observed(loc('#add-amount-error'),'纠正后的保存反馈');await s.check(!err,'改正后保存应成功；实际提示 '+err);
  }};
  return ui;
};
