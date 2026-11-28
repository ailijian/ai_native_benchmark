const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type,choose}=tools(s);
  const tab=(v,label)=>click(`.tab[data-tab="${v}"]`,label);
  const home=async()=>{if(!await loc('#month-total').isVisible())await tab('report','月报');};
  const bills=async()=>{if(!await loc('#input-search').isVisible())await tab('list','账单');};
  const find=async row=>{await bills();if(await loc('#input-search').inputValue()!==row.note)await type('#input-search',row.note,'搜索备注');await s.observed(within('.exp-item',row.note),'匹配账单');};
  const chip=(kind,value)=>click(`#${kind}-chips [data-val="${value}"]`,'选择'+value);
  const fill=s.fill.bind(s);s.fill=async(t,v,label)=>{await fill(t,v,label);if(v==='-1')s.log('read','输入负数后的可见金额 '+await t.inputValue());};
  const selectMonth=async v=>{await bills();await choose('#filter-month',v,'账单月份');};
  const billTotal=()=>loc('#list-summary');
  return buildRecipe(s,{
    home,total:'#month-total',add:()=>tab('add','记一笔'),amount:'#amount-input,#edit-amount',date:'#input-date,#edit-date',note:'#input-note,#edit-note',submit:'#btn-save,#btn-edit-save',
    errorFor:{amount:'#amount-hint.error',date:'#toast'},close:async()=>{if(await loc('#edit-dialog[open]').isVisible()){await s.page.keyboard.press('Escape');s.log('key','关闭编辑账单');await s.page.locator('#edit-dialog').waitFor({state:'hidden'});}else await home();},
    set:{category:v=>chip('category',v),member:v=>chip('member',v)},read:{category:()=>loc('#edit-category-chips .sel').innerText(),member:()=>loc('#edit-member-chips .sel').innerText()},
    category:(n,v)=>s.money(within('#cat-bars li',n).locator('.cb-amt'),v,n),member:(n,v)=>s.money(within('#member-stats li',n).locator('.m-amt'),v,n),
    countInitial:async()=>{await home();await s.check(/^12\s*笔/.test(await s.observed(loc('#month-meta'),'当月笔数')),'仍有12笔账单');},
    find,edit:async row=>{await find(row);await s.click(within('.exp-item',row.note),'修改匹配账单');},month:v=>click(v==='2026-10'?'#btn-prev-month':'#btn-next-month','切换月份'),
    otherMonthPaths:{bills:{select:selectMonth,total:billTotal},reportBills:{select:async v=>{if(v==='2026-10'){await click('#btn-prev-month','切换上月');await click('#btn-view-month','查看本月全部账单');}else await selectMonth(v);},total:billTotal}}
  });
};
