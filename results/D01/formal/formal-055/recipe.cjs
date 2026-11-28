const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click}=tools(s);
  const title=()=>s.observed(loc('#viewTitle'),'当前页面标题');
  const receipt=async(label,control)=>{
    await control.scrollIntoViewIfNeeded();
    await s.shot(label);
  };
  const add=async()=>{
    const trigger=loc('#quickAdd');
    await s.click(trigger,'点击记一笔');
    if(await loc('#amountInput').isVisible())return;
    if(await trigger.evaluate(el=>el===document.activeElement)){await s.page.keyboard.press('Enter');s.log('key','在记一笔按钮上按 Enter 再试');}
    const text=await title();
    if(text==='月度概览'&&!await loc('#amountInput').isVisible()){
      await receipt('add-unavailable-'+s.task,trigger);
      s.log('confirmed_block','R10 新增按钮点击及键盘激活后仍停留在空概览，无法进入录入页');
      const precondition=/^(reject|recover)-/.test(s.task);
      throw Object.assign(Error(precondition?'可见入口无法打开新增表单，无法提交或纠正无效输入':'点击和键盘激活记一笔后仍显示月度概览，未出现录入控件'),{status:precondition?'not_run':'fail'});
    }
  };
  const find=async()=>{
    const navCount=await s.page.locator('#sideNav :is(a,button):visible,#tabBar :is(a,button):visible').count();
    const search=await loc('#searchInput').isVisible();
    s.log('read','主导航可见入口 '+navCount+'，账单搜索可见 '+search);
    if(!navCount&&!search){
      await receipt('ledger-unavailable-'+s.task,loc('#viewTitle'));
      throw Object.assign(Error('主导航没有账单入口，无法查找或打开指定旧账'),{status:s.task==='T04'?'not_run':'fail'});
    }
  };
  const month=async v=>{
    await click(v==='2026-10'?'#prevMonth':'#nextMonth','尝试切换月份');
    if(!(await loc('#monthLabel').count())&&!await s.page.locator('#heroAmount:visible').count()){
      await click('#nextMonth','尝试向后一个月');await click('#thisMonth','尝试回到本月');await click('#prevMonth','再次尝试上个月');
      s.log('read','点击月份箭头与本月按钮后没有显示月份或合计');await receipt('month-unavailable-'+s.task,loc('#thisMonth'));
    }
  };
  const card=name=>within('#view-overview article',name);
  return buildRecipe(s,{
    home:async()=>{await title();if(s.task==='T01')await receipt('overview',loc('#viewTitle'));},total:'#view-overview .hero',
    add,amount:'#amountInput',date:'#dateInput',note:'#noteInput',submit:'#saveBtn',errorFor:{amount:'#amountError',date:'#dateError'},close:async()=>{await title();},
    category:(name,v)=>s.money(card('花在哪些方面'),v,'分类总额 '+name),member:(name,v)=>s.money(card('谁花的'),v,'成员总额 '+name),
    countInitial:()=>s.observed(loc('#view-overview .hero'),'月度笔数与总额'),find,edit:find,month,
    otherMonthPaths:{current:async v=>{if(v==='2026-10')await click('#prevMonth','上一月');else await click('#thisMonth','回到本月');await s.observed(loc('#view-overview .hero'),'点击月份按钮后的金额区域');}}
  });
};
