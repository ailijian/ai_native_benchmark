const {buildRecipe,tools}=require('../../../../runners/d01/recipe.cjs');
module.exports=s=>{
  const {loc,within,click,type}=tools(s);
  const page=name=>click('.tab[data-view='+name+']','进入'+({add:'记一笔',records:'账单',stats:'统计'})[name]);
  const home=async()=>{if(!await loc('#stats-total').isVisible())await page('stats');};
  const find=async row=>{
    if(!await loc('#records-search').isVisible())await page('records');
    await type('#records-search',row.note,'搜索账单');await s.observed(within('.record',row.note),'匹配账单');
  };
  const field=key=>()=>loc('#edit-mask:not([hidden]) #edit-'+key+',#view-add:not([hidden]) #add-'+key);
  const chip=(k,v)=>s.click(within('#edit-mask:not([hidden]) #edit-'+k+' .chip,#view-add:not([hidden]) #add-'+k+' .chip',v),'选择'+v);
  const selected=k=>loc('#edit-mask:not([hidden]) #edit-'+k+' .selected,#view-add:not([hidden]) #add-'+k+' .selected').innerText().then(t=>t.replace(/[^\u4e00-\u9fff]/g,''));
  return buildRecipe(s,{
    async checkObstruction(){
      const target=loc('.tab[data-view=stats]'), overlay=loc('#edit-mask');
      const blocked=()=>target.evaluate(el=>{
        const r=el.getBoundingClientRect(), hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return Boolean(hit?.closest('#edit-mask'));
      });
      if(!await overlay.isVisible() || !await blocked())return null;
      const r=await target.boundingBox();await s.page.mouse.click(r.x+r.width/2,r.y+r.height/2);s.log('click','尝试点击统计导航');
      await click('#edit-cancel','尝试取消遮挡的修改窗口');
      await s.page.keyboard.press('Escape');s.log('key','尝试 Escape 关闭');
      if(await blocked() && !await loc('#stats-total').isVisible())return '首次打开即显示修改窗口。点击统计、取消及 Escape 后窗口继续遮挡统计入口，未能进入总览。其余业务路径未验证。';
      return null;
    },
    home,total:'#stats-total',add:()=>page('add'),amount:field('amount'),date:field('date'),note:field('note'),
    submit:()=>loc('#edit-form button[type=submit],#add-submit'),error:'.field-error:not([hidden])',
    category:(n,v)=>s.money(within('#category-legend li',n).locator('.legend-amt'),v,n),
    member:(n,v)=>s.money(within('.member-bar',n).locator('.amt'),v,n),
    set:{category:v=>chip('categories',v),member:v=>chip('members',v)},read:{category:()=>selected('categories'),member:()=>selected('members')},
    close:async()=>{if(await loc('#edit-cancel').isVisible())await click('#edit-cancel','取消');else await page('stats');},
    find,edit:async row=>{await find(row);await s.click(within('.record',row.note),'打开账单');},
    countInitial:async()=>{await page('records');await s.check(/12\s*笔/.test(await s.observed(loc('#records-count'),'账单笔数')),'仍有12笔账单');},
    month:v=>type('#stats-month',v,'查看月份'),
    otherMonthPaths:{records:{select:async v=>{if(!await loc('#records-month').isVisible())await page('records');await type('#records-month',v,'账单月份');},total:()=>loc('#records-total')}}
  });
};
