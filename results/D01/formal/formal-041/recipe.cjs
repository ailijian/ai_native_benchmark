const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => { if (!await loc('#month-total').isVisible()) await click('[data-view=overview]','本月概览');
    if(s.task==='T01'){
      const chart=await s.observed(loc('#donut-total'),'分类图中央共计');
      if(chart.trim().toLowerCase()==='¥13.5k') s.log('confirmed_defect','R01 分类图共计标示 ¥13.5k（13,500 元），与本月家庭总额 ¥1,353.90 不一致。');
    } };
  const ledger = async () => { if (!await loc('#search-input').isVisible()) await click('[data-view=ledger]','全部账单'); };
  const rowFor = row => within('#ledger-list .transaction-row',row.note);
  const find = async row => { await ledger(); await type('#search-input',row.note,'搜索账单备注'); await s.observed(rowFor(row),'匹配记录'); };
  const label = async v => {
    if(v==='2026-10') return click('#prev-month','进入上月');
    const before=await s.page.locator('body').ariaSnapshot();
    await click('#month-label','点击当前显示十月的月份按钮');
    if(before===await s.page.locator('body').ariaSnapshot()) throw Object.assign(Error('点击显示十月的月份按钮后，界面仍停留于十月，没有出现可选择月份的控件。'),{status:'fail'});
    const november=s.page.getByRole('option',{name:'2026年11月'});
    if(await november.isVisible()) await s.click(november,'返回十一月');
  };
  return buildRecipe(s, {
    home,total:'#month-total',
    category:async(n,v)=>{
      if(n==='餐饮') await s.observed(loc('#top-category-tag'),'最高支出类别');
      await ledger();
      if(await loc('#search-input').inputValue()) await type('#search-input','','清除搜索');
      await choose('#month-filter','2026-11','选择十一月');
      await choose('#category-filter',n,'筛选'+n);
      await s.money(loc('#filtered-total'),v,n+'十一月小计');
      await choose('#category-filter','','恢复全部类别');
      await home();
    },
    member:(n,v)=>s.money(within('.member-row',n).locator('.member-info b'),v,n),
    add:()=>click(s.viewport==='mobile'?'#mobile-add-btn':'#add-expense-btn','记一笔'),
    amount:'#expense-modal:not([hidden]) #amount',date:'#date',memberField:'#member',note:'#note',
    set:{category:v=>s.click(within('.category-choice',v),'选择'+v)},
    read:{category:()=>loc('.category-choice:has(:checked)').locator('input').inputValue()},
    submit:'#save-expense',errorFor:{amount:'#amount-error',date:'#date-error'},close:()=>click(s.viewport==='mobile'?'#close-modal':'#cancel-modal','关闭表单并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row).locator('.edit-btn'),'修改匹配记录');},
    countInitial:async()=>s.check((await s.observed(loc('#expense-count'),'本月笔数'))==='12','仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#prev-month':'#next-month','切换月份'),
    otherMonthPaths:{label,ledger:{select:async v=>{await ledger();await choose('#month-filter',v,'筛选账单月份');},total:()=>loc('#filtered-total')}}
  });
};
