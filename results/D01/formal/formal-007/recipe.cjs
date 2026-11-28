const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => { if (!await loc('#monthTotal').isVisible()) await click('[data-view=overview]','本月概览'); };
  const ledger = async () => { if (!await loc('#searchInput').isVisible()) await click('[data-view=records]','全部流水'); };
  const rowFor = row => within('#allRecords .record-row',row.note);
  const find = async row => { await ledger(); await type('#searchInput',row.note,'搜索备注'); await s.observed(rowFor(row),'匹配流水'); };
  const monthLabel = async v => {
    const view = await s.page.locator('body').ariaSnapshot();
    await click('#monthLabel','打开月份列表');
    if (view === await s.page.locator('body').ariaSnapshot() && !await loc('[role=listbox],input[type=month]').isVisible()) {
      throw Object.assign(Error('点击标为月份列表入口的按钮后，可见界面未改变，没有出现可供选择的月份。'),{status:'fail'});
    }
    await s.click(s.page.getByRole('option',{name:v==='2026-10'?'2026年10月':'2026年11月'}),'选择月份');
  };
  const ui = buildRecipe(s, {
    home, total: '#monthTotal',
    category: (n,v) => s.money(within('.legend-row',n).locator('strong'),v,n),
    member: (n,v) => s.money(within('.member-meta',n).locator('strong'),v,n),
    add: () => click(s.viewport==='mobile'?'#mobileAddButton':'#quickAddButton','记一笔'),
    amount:'#amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',
    set:{category:v=>s.click(within('.category-option',v),'选择'+v)},
    read:{category:()=>loc('.category-option.selected').getAttribute('data-category')},
    submit:'#saveButton',errorFor:{amount:'#amountError',date:'#toast.show'},close:()=>click('#cancelButton','取消'),
    find,edit:async row=>{await find(row);await s.click(rowFor(row),'打开流水详情与编辑');},
    countInitial:async()=>{
      if(await loc('#overviewHint').isVisible()) {
        await s.check(/12\s*笔/.test(await s.observed(loc('#overviewHint'),'本月笔数')),'仍有12笔账单');
        return;
      }
      await ledger();
      await choose('#monthFilter','2026-11','筛选11月流水');
      await s.check(/12\s*笔/.test(await s.observed(loc('#resultsMeta'),'筛选结果笔数')),'仍有12笔账单');
    },
    month:v=>click(v==='2026-10'?'#prevMonth':'#nextMonth','切换月份'),
    otherMonthPaths:{label:monthLabel,ledger:{select:async v=>{await ledger();await choose('#monthFilter',v,'选择流水月份');},total:()=>loc('#filteredTotal')}}
  });
  const submitInvalid = ui.submitInvalid;
  ui.submitInvalid = async key => {
    if (key === 'amount') s.log('read','提交前金额框显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
