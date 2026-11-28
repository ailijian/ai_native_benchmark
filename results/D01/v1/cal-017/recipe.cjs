const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const find=async row=>{await type('#searchInput',row.note,'搜索账单');await s.observed(within('#recordList .rec',row.note),'匹配记录');};
  async function panelBlocks(target){
    const box=await target.boundingBox();
    if(!box)return false;
    return target.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return Boolean(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#sheetMask'));
    });
  }
  async function dismiss(){
    if(!await loc('#sheetClose').isVisible())return;
    await click('#sheetClose','关闭记账面板');await s.page.keyboard.press('Escape');s.log('key','尝试 Escape');
    if(await panelBlocks(loc('#prevMonth')))
      s.log('confirmed_block','R10 关闭按钮与 Escape 之后，记账面板仍然遮挡月份按钮');
  }
  async function money(target,value,label){
    await target.scrollIntoViewIfNeeded();
    const covered=await target.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return Boolean(hit?.closest('.sheet'));
    });
    if(covered)throw Object.assign(Error(label+'位于遮挡面板之后，金额未取得可读证据'),{status:'locator_unresolved'});
    await s.money(target,value,label);
  }
  return buildRecipe(s,{
    home:dismiss,total:'#monthTotal',add:async()=>{if(!await loc('#amountInput').isVisible())await click('#addBtn','记一笔');else s.log('read','初始状态已经显示可操作的记账表单');},amount:'#amountInput',date:'#dateInput',note:'#noteInput',
    submit:'#saveBtn',error:'#amountError',close:dismiss,
    category:(n,v)=>money(within('#catLegend li',n).locator('.cat-amt'),v,n),
    member:(n,v)=>money(within('#memberList li',n).locator('.member-amt'),v,n),
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#monthMeta'),'当月笔数')),'仍有12笔账单'),
    set:{category:v=>s.click(within('#catChips .chip',v),'选择'+v),member:v=>s.click(within('#memberChips .chip',v),'选择'+v)},
    read:{category:()=>loc('#catChips .chip.on').getAttribute('data-cat'),member:()=>loc('#memberChips .chip.on').getAttribute('data-mem')},
    find,edit:async row=>{await find(row);await s.click(within('#recordList .rec',row.note),'编辑匹配记录');},
    month:async v=>{
      const target=loc(v==='2026-10'?'#prevMonth':'#nextMonth');
      if(await panelBlocks(target)){
        const r=await target.boundingBox();await s.page.mouse.click(r.x+r.width/2,r.y+r.height/2);s.log('click','点击月份按钮所在位置');
        if(await panelBlocks(target))throw Object.assign(Error('关闭记账面板后月份入口仍被遮挡，点击未切换'),{status:'fail'});
      } else await s.click(target,'切换月份');
    }
  });
};
