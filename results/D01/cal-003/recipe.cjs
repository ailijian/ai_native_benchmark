const {buildRecipe,tools}=require('../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const home=async()=>{if(!await loc('#total').isVisible())await click('#overview-nav','月度概览');};
  const find=async row=>{await type('#search',row.note,'查找历史账单');await s.observed(within('#bill-rows tr',row.note),'所查账单');};
  const setChoice=(name,v)=>s.click(within('#'+name+'-options label',v),'选择'+v);
  const selected=name=>s.page.locator('input[name='+name+']:checked').inputValue();
  return buildRecipe(s,{
    home,total:'#total',add:()=>click('#add-expense','记一笔'),amount:'#amount-input',date:'#date-input',note:'#note-input',
    submit:'#expense-form [type=submit]',error:'#form-error',close:()=>click('#expense-form .close-dialog','关闭窗口'),
    set:{category:v=>setChoice('category',v),member:v=>setChoice('member',v)},
    read:{category:()=>selected('category'),member:()=>selected('member')},
    countInitial:async()=>s.check((await s.observed(loc('#count'),'当月笔数'))==='12','仍有12笔账单'),
    category:(n,v)=>s.money(within('#category-list > *',n),v,n),member:(n,v)=>s.money(within('#members > *',n),v,n),
    month:date=>click(date==='2026-10'?'#prev-month':'#next-month','切换月份'),find,
    edit:async row=>{await find(row);await s.click(within('#bill-rows tr',row.note).getByRole('button'),'编辑账单');}
  });
};
