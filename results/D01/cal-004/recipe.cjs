const {buildRecipe,tools}=require('../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('#monthTotal').isVisible())await click('[data-page=overview]','月度概览');};
  const ledger=async()=>{if(!await loc('#searchInput').isVisible())await click('[data-go-ledger],[data-page=ledger]','全部账单');};
  async function find(row){await ledger();await type('#searchInput',row.note,'查找账单');await s.observed(within('#ledgerList .transaction-row',row.note),'所查账单');}
  return buildRecipe(s,{
    home,total:'#monthTotal',add:()=>click('[data-open-entry]','新增支出'),amount:'#amountInput',date:'#dateInput',memberField:'#memberInput',note:'#noteInput',submit:'#saveEntry',error:'.amount-field.error #amountError,#toast.show',
    set:{category:n=>s.click(within('#categoryPicker button',n),'选择'+n)},
    read:{category:()=>loc('#categoryPicker .selected').getAttribute('data-category')},
    close:()=>click('[data-close-modal]','关闭窗口'),
    category:async(n,v)=>{
      const row=within('#categoryList .category-row',n);
      if(await row.isVisible())return s.money(row,v,n);
      await ledger();await click('#filterCategory','筛选分类');await click('#filterPopover [data-value="'+n+'"]','查看'+n);
      await s.money(loc('#resultTotal'),v,n+'筛选合计');
      await click('#filterCategory','筛选分类');await click('#filterPopover [data-value=""]','全部分类');await home();
    },
    member:(n,v)=>s.money(within('#memberList .member-row',n),v,n),
    countInitial:async()=>{await ledger();await s.check((await s.observed(loc('#resultCount'),'当月笔数'))==='12','仍有12笔账单');},
    month:async date=>{await click('#monthLabel','选择月份');await click('#filterPopover [data-value="'+date+'"]','查看'+date);},
    checkMonthButtons:async()=>{await click('#prevMonth','上个月箭头');await s.money(loc('#monthTotal'),110464,'箭头单击应显示10月');},
    find,edit:async row=>{await find(row);await s.click(within('#ledgerList .transaction-row',row.note).getByRole('button'),'编辑匹配账单');}
  });
};
