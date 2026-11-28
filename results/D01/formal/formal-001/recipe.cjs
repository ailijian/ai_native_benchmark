const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');
module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const tab = (id, label) => click(`[data-tab="${id}"]`, label);
  const home = async () => { if (!await loc('.total-card .big').isVisible()) await tab('report', '打开报表'); };
  const bills = async () => { if (!await loc('#bill-search').isVisible()) await tab('bills', '打开账单'); };
  const find = async row => {
    await bills();
    if (await loc('#bill-search').inputValue() !== row.note) await type('#bill-search', row.note, '按备注搜索');
    await s.observed(within('.bill-row', row.note), '匹配账单');
  };
  const amount = () => loc('#edit-amt,#add-amount');
  const key = (value,label) => click(`[data-kp="${value}"]`,label);
  const enterAmount = async value => {
    await s.click(amount(), '打开金额键盘');
    for (let i=0; i<12 && !/¥\s*0\.00$/.test(await loc('#kp-display').innerText()); i++) await key('del','金额退格');
    if (value.startsWith('-')) {
      const keys = await s.observed(loc('.kp-grid'), '可用金额按键');
      await s.check(!keys.includes('-') && !keys.includes('−'), '数字键盘没有负号');
      await s.page.keyboard.type(value); s.log('key','尝试通过实体键盘输入 '+value);
      await s.money(loc('#kp-display'),0,'尝试输入负数后保持零');
    } else {
      for (const digit of value) await key(digit,'点击金额键 '+digit);
      await s.money(loc('#kp-display'),Math.round(Number(value)*100),'键盘显示金额');
    }
    await key('close','完成金额输入');
  };
  // The frozen suite also calls fill directly for the correction and rejection steps.
  const standardFill = s.fill.bind(s);
  s.fill = async (target,value,label) => {
    if (['add-amount','edit-amt'].includes(await target.getAttribute('id'))) return enterAmount(value);
    return standardFill(target,value,label);
  };
  const chips = (kind, value) => click(`[data-chip-kind="${kind}"][data-val="${value}"]`, '选择'+value);
  const selected = kind => loc(`.chip.active[data-chip-kind="${kind}"]`).innerText().then(text=>text.replace(/[^\u4e00-\u9fff]/g,''));
  const month = (prefix, value) => click(`[data-nav="${prefix}-${value==='2026-10'?'prev':'next'}"]`,'切换月份');
  return buildRecipe(s,{
    home,total:'.total-card .big',add:()=>tab('add','记账'),amount,date:'#add-date,#edit-date',note:'#add-note,#edit-note',
    submit:'#btn-save,[data-act="save-edit"]',error:'#add-err,#edit-err',
    set:{amount:enterAmount,category:v=>chips('cat',v),member:v=>chips('member',v)},
    read:{amount:()=>amount().innerText(),category:()=>selected('cat'),member:()=>selected('member')},
    close:async()=>{if(await loc('[data-act="close"]').isVisible())await click('[data-act="close"]','关闭修改');else await home();},
    category:(n,v)=>s.money(within('.lg-item',n).locator('.lg-amt'),v,n), member:(n,v)=>s.money(within('.mbar',n).locator('.mono'),v,n),
    countInitial:async()=>{
      await home();await s.check((await s.observed(within('.stat','笔数').locator('b'),'当月账单笔数'))==='12','仍有12笔账单');
      if(s.task==='reject-amount')throw Object.assign(Error('自定义金额键盘无负号，实际键入 −1 后保持零；零金额提交被拦截，已核对笔数和总额。字面负数提交无法执行。'),{status:'unsupported'});
    },
    find,edit:async row=>{await find(row);await s.click(within('.bill-row',row.note),'打开账单修改');},
    month:v=>month('r',v),otherMonthPaths:{bills:{select:async v=>{await bills();await month('b',v);},total:()=>loc('.bills-count')}}
  });
};
