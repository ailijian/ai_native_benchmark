const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => {
    if (!await loc('#month-total').isVisible()) await click('[data-view=overview]','本月总览');
    if (s.task === 'T01') {
      const chart = await s.observed(loc('#donut-total'),'分类图中央共计');
      if (chart.replace(/\s/g,'') === '¥13.5千') s.log('confirmed_defect','R01 总览的分类图中央标示共计 ¥13.5千（13,500 元），与本月家庭总额 ¥1,353.90 不一致。');
    }
  };
  const ledger = async () => { if (!await loc('#bill-search').isVisible()) await click('[data-view=bills]','全部账单'); };
  const rowFor = row => within('#all-bills-list .bill-row',row.note);
  const find = async row => { await ledger(); await type('#bill-search',row.note,'搜索备注'); await s.observed(rowFor(row),'匹配账单'); };
  const picker = async v => {
    await click('#month-label','打开月份选择器');
    for (const key of [v==='2026-10'?'ArrowDown':'ArrowUp','Enter']) {
      await s.page.keyboard.press(key);
      s.log('key','原生月份菜单 '+key);
    }
    const label=await s.observed(loc('#month-label'),'选后月份');
    if (label!==(v==='2026-10'?'2026年10月':'2026年11月')) throw Object.assign(Error('点击月份标签并使用方向键和回车后显示月份未变；未能用当前浏览器工具核实原生弹出菜单选项。'),{status:'unsupported'});
  };
  return buildRecipe(s, {
    home,total:'#month-total',
    category:(n,v)=>s.money(within('.legend-row',n).locator('strong'),v,n),
    member:(n,v)=>s.money(within('.member-row',n).locator('strong'),v,n),
    add:()=>click(s.viewport==='mobile'?'#mobile-add':'#open-add','记一笔'),amount:'#expense-amount',date:'#expense-date',memberField:'#expense-member',note:'#expense-note',
    set:{category:v=>s.click(within('.choice',v),'选择'+v)},
    read:{category:()=>loc('.choice:has(:checked)').innerText().then(v=>v.replace(/[^\u4e00-\u9fff]/g,''))},
    submit:'#entry-form button[type=submit]',errorFor:{amount:'#amount-error',date:'#form-error'},close:()=>click('#cancel-modal','取消并返回'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row),'编辑账单');},
    countInitial:async()=>s.check(/12\s*笔/.test(await s.observed(loc('#month-count'),'本月笔数')),'仍有12笔账单'),
    month:v=>click(v==='2026-10'?'#previous-month':'#next-month','切换月份'),
    otherMonthPaths:{picker,ledger:{select:async v=>{await ledger();await choose('#filter-month',v,'筛选账单月份');},total:()=>loc('#result-total')}}
  });
};
