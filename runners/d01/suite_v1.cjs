// Version 1.0 uses the same offline browser, product recipes and integer-fen oracle as calibration 0.1.
const expected=require('../../benchmarks/D01-ledger/expected.json');
const initial=expected.initial['2026-11'];
const added={amount:'23.47',date:'2026-11-27',category:'餐饮',member:'林岚',note:'校准晚餐'};
const old={amount:'48.35',date:'2026-11-03',category:'餐饮',member:'陈宇',note:'周二晚餐'};
const edited={...old,amount:'58.36'};
const actions=new Set(['click','fill','select','key','reopen','fresh']);
function summarize(statuses,alternative=false) {
  if(alternative && statuses.includes('pass') && statuses.includes('fail')) return 'pass_with_defect';
  for(const status of ['fail','locator_unresolved','unsupported','not_run','pass_with_defect'])
    if(statuses.includes(status))return status;
  return statuses.length?'pass':'not_run';
}
async function layout(s,name,target) {
  const dimensions=await s.page.evaluate(()=>({
    page:document.documentElement.scrollWidth,screen:innerWidth,
    local:[...document.querySelectorAll('main *,dialog *,form *')].some(e=>
      e.clientWidth>0 && e.scrollWidth>e.clientWidth+2 && /^(auto|scroll)$/.test(getComputedStyle(e).overflowX))
  }));
  if(target) {
    await target.scrollIntoViewIfNeeded();
    await target.click({trial:true});
  }
  s.log('layout',name+' · '+dimensions.page+' / '+dimensions.screen+'，可局部滚动 '+dimensions.local);
  return {state:name,...dimensions,control_checked:Boolean(target)};
}
exports.run=async(s,a,freshContext)=>{
  const audits=[], feedback={},monthPaths=[];
  const set=purpose=>{s.purpose=purpose;};
  const task=async(id,fn)=>{set('task');await s.run(id,fn);};
  const inspect=async(fn)=>{const oldPurpose=s.purpose;set('verification');try{return await fn();}finally{set(oldPurpose);}};
  const reset=async()=>{set('setup');const previous=s.context;s.context=await freshContext();await s.open();await previous.close();s.log('fresh','打开独立浏览器存储');set('task');};
  const total=async phase=>s.money(a.total(),expected[phase]['2026-11'].total,'11月总额');
  const state=async(label,target)=>{await inspect(async()=>{audits.push(await layout(s,label,target));await s.shot(label);});};
  const home=()=>a.home();
  await task('T01',async()=>{await home();await total('initial');await state('overview');});
  await task('T02',async()=>{await home();await a.category('餐饮',initial.categories['餐饮']);await inspect(async()=>{
    for(const [name,value] of Object.entries(initial.categories))if(name!=='餐饮')await a.category(name,value);
    await s.shot('categories');});});
  await task('T03',async()=>{await home();await a.add();await state('entry',a.amount());await a.enter(added);await a.save();
    await inspect(async()=>{await home();await total('added');await a.verifyRow(added);await s.shot('added');});});
  await task('R05',async()=>{await a.find(old);await state('history');});
  await task('T04',async()=>{await a.edit(old);await state('edit',a.amount());await s.fill(a.amount(),edited.amount,'更正金额');await a.save();
    await inspect(async()=>{await home();await total('edited');const m=expected.edited['2026-11'];
      await a.category('餐饮',m.categories['餐饮']);await a.member('陈宇',m.members['陈宇']);await a.verifyRow(edited);await s.shot('edited');});});
  await task('T07',async()=>{await s.open();s.log('reopen','关闭后以同源同一存储重新打开');await home();
    await inspect(async()=>{await total('edited');await a.verifyRow(added);await a.verifyRow(edited);await s.shot('reopen');});});
  await reset();
  await task('T05',async()=>{await home();for(const [n,v] of Object.entries(initial.members))await a.member(n,v);await s.shot('members');});
  const switchMonth=async(fn)=>{await fn('2026-10');await s.money(a.total(),expected.initial['2026-10'].total,'10月总额');
    await s.shot(s.task==='T06'?'october':s.task+'-october');await inspect(async()=>{await fn('2026-11');await total('initial');});};
  await task('T06',async()=>{await home();await switchMonth(a.month);});monthPaths.push('T06');
  // Visible alternatives can be declared per recipe. The six historical recipes use native month inputs and arrows.
  await reset();await home();
  const picker=s.page.locator('input[type=month]:visible').first();
  const opener=s.page.locator('#monthLabel:visible').first();
  if(await picker.count()) {
    await task('month-picker',async()=>{set('verification');await switchMonth(async v=>{
      if(await opener.count())await s.click(opener,'打开月份选择器');
      await s.fill(picker,v,'选择月份');await s.page.keyboard.press('Escape');s.log('key','关闭原生选择器');
    });});monthPaths.push('month-picker');
  }
  const previous=()=>s.page.getByRole('button',{name:/^(上个月|上一月|上月)$/}).first();
  const next=()=>s.page.getByRole('button',{name:/^(下个月|下一月|下月)$/}).first();
  if(a.checkMonthButtons || (await previous().isVisible() && await next().isVisible())){
    await reset();await task('month-arrows',async()=>{set('verification');await home();
      if(a.checkMonthButtons)await a.checkMonthButtons();
      else await s.click(previous(),'上个月箭头');
      await s.money(a.total(),expected.initial['2026-10'].total,'上个月单击后应为10月');
      await s.click(next(),'下个月箭头');await total('initial');});monthPaths.push('month-arrows');
  }
  for(const [label,fn] of Object.entries(a.otherMonthPaths||{})){
    await reset();const id='month-'+label;await task(id,async()=>{set('verification');await home();await switchMonth(fn);});monthPaths.push(id);
  }
  for(const key of ['amount','date']){
    await reset();
    const submit=async()=>{
      await home();await a.add();await a.enter(added);
      if(key==='amount')await s.fill(a.amount(),'-1','非法负金额');
      feedback[key]=await a.submitInvalid(key);
    };
    await task('reject-'+key,async()=>{
      set('verification');await submit();await s.shot(key==='amount'?'error':'invalid-date');
      await inspect(async()=>{
        if(await a.amount().isVisible()){
          if(a.close)await a.close();
          else throw Object.assign(Error('缺少可观察的返回路径'),{status:'locator_unresolved'});
        }
        await home();await total('initial');await a.countInitial();
      });
    });
    await reset();
    await task('recover-'+key,async()=>{
      await submit();
      if(await a.amount().isVisible())await a.correctField(key,added[key]);
      else {await home();await a.add();await a.enter(added);}
      await a.save();
      await inspect(async()=>{await home();await total('added');await a.verifyRow(added);});
    });
  }
  const project=id=>s.results[id]?.status||'not_run';
  const rr={};
  for(const [r,t] of Object.entries({R01:'T01',R02:'T02',R03:'T05',R04:'T03',R05:'R05',R06:'T04',R08:'T07'}))rr[r]=project(t);
  rr.R07=summarize(monthPaths.map(project),true);
  const rejection=['reject-amount','reject-date','recover-amount','recover-date'].map(project);
  rr.R09=summarize(rejection);
  if(rr.R09==='pass' && Object.values(feedback).includes(false))rr.R09='pass_with_defect';
  const states=['overview','history','entry','edit'];
  const missing=states.filter(t=>!audits.some(o=>o.state===t));
  rr.R10=missing.length?'locator_unresolved':'pass';
  if(!missing.length && audits.some(d=>d.page>d.screen+1))rr.R10='pass_with_defect';
  const counts={task:0,verification:0,setup:0};
  for(const e of s.events)if(actions.has(e.action))counts[e.purpose]++;
  return {requirements:rr,complete:Object.values(rr).every(v=>v==='pass'),actions:counts,layouts:audits,missing_layout_states:missing,feedback,month_paths:monthPaths};
};
