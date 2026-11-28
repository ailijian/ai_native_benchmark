const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const nav=(id,label)=>click('[data-route="#/'+id+'"]',label);
  const home=async()=>{if(!await loc('.hero-total').isVisible())await nav('stats','统计');};
  const bills=async()=>{if(!await loc('.search-input').isVisible())await nav('list','账单');};
  const item=r=>within('.list-item',r.note);
  const find=async row=>{await bills();if(await loc('.search-input').inputValue()!==row.note)await type('.search-input',row.note,'按备注查找');await s.observed(item(row),'匹配账单');};
  const amount=()=>loc('.amount-input');
  const add=async()=>{
    await nav('add','记一笔');await s.page.getByRole('heading',{name:'记一笔',exact:true}).waitFor();
    if(await amount().isVisible())return;
    await home();await nav('add','再次打开记一笔');
    await s.page.getByRole('heading',{name:'记一笔',exact:true}).waitFor();
    const shown=await s.observed(loc('#view'),'新增页全部可见内容');
    if(shown.trim()!=='记一笔'||await s.page.locator('#view input:visible,#view button:visible').count())return;
    await s.shot('empty-add-'+s.task);s.log('confirmed_block','R10 新增页只显示标题，缺少录入和保存控件');
    const validation=/^(reject|recover)-/.test(s.task);
    throw Object.assign(Error(validation?'新增页重复打开仍无表单，无法开始无效输入测试':'重复打开新增页仅显示标题，没有输入或保存控件'),{status:validation?'not_run':'fail'});
  };
  const edit=async row=>{
    await find(row);const t=item(row);await s.click(t,'修改账单');
    if(await amount().isVisible())return;
    await s.observed(t,'点击后仍显示同一笔账单');
    if(!await t.evaluate(el=>el===document.activeElement))return;
    await s.page.keyboard.press('Enter');s.log('key','从已聚焦的账单按钮按 Enter 再试');
    if(await amount().isVisible())return;
    const old=await s.observed(t,'再次尝试后仍显示的账单');
    if(old.includes(row.note)&&!await s.page.locator('[role=dialog]:visible').count()){
      await s.shot('edit-unavailable');s.log('confirmed_block','R10 点击和按 Enter 均无法打开旧账编辑控件');
      throw Object.assign(Error('点击已定位的旧账和按 Enter 后均停留在同一笔明细，没有打开编辑界面'),{status:'fail'});
    }
  };
  return buildRecipe(s,{
    home,total:'.hero-total',add,amount,date:'input[type=date]',note:'input.text-input[type=text]',submit:'.btn-primary',
    close:async()=>{if(await loc('.sheet-close').isVisible())await click('.sheet-close','关闭修改');else await home();},
    errorFor:{amount:'.field:has(.amount-input) .field-error',date:'.field:has(input[type=date]) .field-error'},
    set:{category:v=>s.click(within('.cat-btn',v),'选择'+v),member:v=>s.click(within('.chip-row .chip',v),'选择'+v)},
    read:{category:()=>loc('.sheet .cat-btn.active').innerText(),member:()=>loc('.sheet .chip.active').innerText()},
    category:(n,v)=>s.money(within('.bar-row',n).locator('.bar-amount'),v,n),member:(n,v)=>s.money(within('.bar-row',n).locator('.bar-amount'),v,n),
    countInitial:async()=>{await home();await s.check((await s.observed(within('.mini-card','本月笔数').locator('.mini-value'),'月度笔数'))==='12','仍有12笔');},
    find,edit,month:v=>click('.stepper-btn[aria-label="'+(v==='2026-10'?'上个月':'下个月')+'"]','统计月份'),
    otherMonthPaths:{ledger:{select:async v=>{await bills();await choose('.filter-select:has(option[value="2026-11"])',v,'筛选账单月份');},total:()=>loc('.result-summary')}}
  });
};
