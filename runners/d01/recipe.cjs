// Recipe functions return visible controls on the product currently under test.
exports.buildRecipe = function(s, ui) {
  const get = q => typeof q==='function' ? q() : s.page.locator(q).filter({visible:true}).first();
  const input = key => get(ui[key+'Field'] || ui[key]);
  const close = async()=>{if(ui.close) await ui.close();};
  async function field(key, value) {
    if(ui.set && ui.set[key]) return ui.set[key](value);
    const control=input(key);
    const tag=await control.evaluate(e=>e.tagName);
    return tag==='SELECT' ? s.select(control,{label:value},key) : s.fill(control,value,key);
  }
  async function checkField(key,v) {
    if(ui.read && ui.read[key])return s.check((await ui.read[key]())===v,key+' = '+v);
    const loc=input(key);
    const value=await loc.evaluate(e=>e.tagName==='SELECT'?e.selectedOptions[0]?.textContent.trim():e.value);
    await s.check(key==='amount'?Number(value)===Number(v):value===v,key+' = '+v+'；实际 '+value);
  }
  return {
    ...ui,
    total:()=>get(ui.total),
    amount:()=>input('amount'),
    async enter(row) {
      for(const k of ['amount','date','category','member',...(ui.note?['note']:[])]) await field(k,row[k]);
    },
    async verifyRow(row) {
      await ui.edit(row);
      for(const k of ['amount','date','category','member']) await checkField(k,row[k]);
      await close();
    },
    async invalid(key) {
      if(key==='date')await s.fill(input('date'),'','缺少日期');
      const submit=get(ui.submit);
      if(await submit.isEnabled()) await s.click(submit,'提交无效账单');
      else s.log('read','无效提交按钮已禁用');
      const formCtrl=input(key);
      if(!(await formCtrl.isVisible())) throw Object.assign(Error('提交后表单已关闭，未保留待修正输入'),{status:'fail'});
      const native=await formCtrl.evaluate(e=>e.validationMessage || '');
      const selector=ui.errorFor?.[key] || ui.error;
      const inline=selector && await get(selector).isVisible() ? (await get(selector).innerText()).trim() : '';
      const disabled=await submit.isDisabled();
      await s.check(Boolean(native||inline||disabled),'无效反馈：'+(inline||native||(disabled?'保存已禁用':'未观察到反馈')));
    },
    correctField:field,
    submitControl:()=>get(ui.submit),
    async submitInvalid(key) {
      const control=input(key), submit=get(ui.submit);
      if(key==='date') await s.fill(control,'','清除日期');
      const disabled=await submit.isDisabled();
      if(!disabled) await s.click(submit,'尝试保存无效输入');
      const native=await control.isVisible() ? await control.evaluate(el=>el.validationMessage||'') : '';
      const selector=ui.errorFor?.[key] || ui.error;
      const inline=selector && await get(selector).isVisible() ? await get(selector).innerText() : '';
      s.log('feedback',native||inline||(disabled?'保存已禁用':'未定位到明确提示'));
      return Boolean(native||inline.trim()||disabled);
    },
    save:()=>s.click(get(ui.submit),'保存账单'),
  };
};
exports.tools = function(s) {
  const loc=q=>s.page.locator(q).filter({visible:true}).first();
  const within=(q,t)=>s.page.locator(q).filter({hasText:t,visible:true}).first();
  const click=(q,label)=>s.click(loc(q),label);
  const choose=(q,value,label)=>s.select(loc(q),value,label);
  const type=(q,value,label)=>s.fill(loc(q),value,label);
  const button=(t)=>s.page.getByRole('button',{name:t,exact:true}).filter({visible:true}).first();
  const text=(t)=>s.page.getByText(t,{exact:true}).filter({visible:true}).first();
  return {loc,within,click,choose,type,button,text};
};
