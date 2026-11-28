/* Run from the repository root with Playwright on NODE_PATH or locally installed.
   node runners/d01/browser.cjs <app-directory> <read-only recipe.cjs> <new-evidence-dir> [control] */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright');
const expected = require('../../benchmarks/D01-ledger/expected.json');
const {installControl} = require('./controls.cjs');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const origin = process.env.D01_REPLAY_LEGACY_ORIGIN==='1'?'http://ledger.test':'http://localhost';
const media = {'.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript',
  '.json':'application/json', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png',
  '.ico':'image/x-icon', '.jpg':'image/jpeg', '.woff2':'font/woff2'};

class Finding extends Error {
  constructor(status, message) { super(message); this.status=status; }
}
function amounts(text) {
  const numbers=text.replaceAll(',', '').replaceAll('，','').match(/-?\d+(?:\.\d+)?%?/g) || [];
  return numbers.filter(n=>/^-?\d+(?:\.\d{1,2})?$/.test(n)).map(n=>{
    const [whole,decimal='']=n.replace('-','').split('.');
    return (n.startsWith('-')?-1:1)*(Number(whole)*100+Number(decimal.padEnd(2,'0')));
  });
}
class Session {
  constructor(context, viewport, out) {
    Object.assign(this,{context,viewport,out,events:[],shots:[],results:{},task:'start'});
  }
  async open() {
    if (this.page) await this.page.close();
    this.page=await this.context.newPage();
    this.page.setDefaultTimeout(1800);
    await this.page.goto(origin);
    if(process.argv[6]==='v1') {
      this.page.setDefaultTimeout(4000);
      await this.page.waitForLoadState('networkidle');
    }
    await this.page.locator('body').waitFor();
    await this.page.evaluate(()=>document.fonts.ready);
  }
  async shot(label) {
    await this.page.evaluate(async(bounded)=>{
      const frame=()=>bounded ? Promise.race([new Promise(requestAnimationFrame),new Promise(r=>setTimeout(r,350))]) : new Promise(requestAnimationFrame);
      await frame();
      const finite=document.getAnimations().filter(a=>a.playState==='running' &&
        a.effect?.getTiming().iterations!==Infinity);
      await Promise.race([Promise.allSettled(finite.map(a=>a.finished)),new Promise(r=>setTimeout(r,650))]);
      await frame();
    },process.argv[6]==='v1');
    const name=this.viewport+'-'+label+'.png';
    const b=await this.page.screenshot({path:path.join(this.out,name),timeout:8000});
    this.shots.push({task:this.task,label,file:name,sha256:digest(b)});
  }
  log(action,detail) {
    const event={task:this.task,action,detail};
    if(this.purpose) event.purpose=this.purpose;
    this.events.push(event);
  }
  async click(locator,label) {
    await locator.click();
    this.log('click',label);
    const gate=this.page.locator('button[data-d01-gate]');
    if(await gate.count() && await gate.isVisible() && !this.shots.some(q=>q.label==='gate')) await this.shot('gate');
    for(let steps=0;steps<3 && await gate.count() && await gate.isVisible();steps++) {
      await gate.click();
      this.log('click','继续进入');
    }
  }
  async fill(locator,value,label) {
    if(process.argv[6]==='v1') {
      const nativeMonth=await locator.evaluate(el=>el.type==='month' && getComputedStyle(el).pointerEvents==='none');
      if(!nativeMonth)await locator.click({trial:true});
      else if(!/打开.*月份/.test(this.events.at(-1)?.detail||''))
        throw new Finding('locator_unresolved','原生月份输入需要先通过可见入口打开');
    }
    await locator.fill(value); this.log('fill',label+' = '+value);
  }
  async select(locator,value,label) {
    if(process.argv[6]==='v1')await locator.click({trial:true});
    await locator.selectOption(value); this.log('select',label+' = '+(value.label||value));
  }
  async observed(locator,label) {
    await locator.waitFor({state:'visible'});
    await locator.scrollIntoViewIfNeeded();
    const text=(await locator.innerText()).trim();
    this.log('read',label+' · '+text.slice(0,240));
    return text;
  }
  async money(locator,cents,label) {
    const value=await this.observed(locator,label);
    const parts=await locator.evaluate(el=>{
      const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);const texts=[];
      while(walk.nextNode()){
        const n=walk.currentNode;
        if(n.parentElement.checkVisibility() && n.textContent.trim()) texts.push(n.textContent.trim());
      }
      return texts;
    });
    if (![value,...parts].some(text=>amounts(text).includes(cents))) throw new Finding('fail',label+'金额与预期 '+(cents/100).toFixed(2)+' 不符');
  }
  async check(value,label) {
    this.log('check',label+' · '+(value?'通过':'不符'));
    if (!value) throw new Finding('fail',label);
  }
  async run(task, body) {
    this.task=task; const start=this.events.length;
    try { await body(); this.results[task]={status:'pass'}; }
    catch(e) {
      const status=e.status || (e.name==='TimeoutError'||/strict mode violation/.test(e.message)?'locator_unresolved':'unsupported');
      this.results[task]={status,reason:e.status ? e.message : status==='locator_unresolved'?'当前操作路径未能定位唯一可见控件':'浏览器操作未完成'};
      this.log('stop',this.results[task].reason);
      await this.shot(task+'-stopped');
    }
    this.results[task].actions=this.events.slice(start).filter(e=>['click','fill','select'].includes(e.action)).length;
  }
}

async function runViewport(browser,screen,root,recipe,out,control) {
  const size=screen==='mobile'?{width:390,height:844}:{width:1440,height:900};
  const contexts=[];const denied=[];
  async function freshContext(){
  const c=await browser.newContext({viewport:size,locale:'zh-CN',timezoneId:'Asia/Shanghai',deviceScaleFactor:1,
    serviceWorkers:'block',acceptDownloads:false});
  contexts.push(c);
  await c.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||route.request().method()!=='GET'){denied.push(url.protocol);return route.abort();}
    const pathname=decodeURIComponent(url.pathname);
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if (!file.startsWith(root+path.sep)||!fs.existsSync(file)||fs.realpathSync(file)!==file ||
        !fs.statSync(file).isFile()||!media[path.extname(file)]) return route.fulfill({status:404,body:''});
    await route.fulfill({contentType:media[path.extname(file)],body:fs.readFileSync(file)});
  });
  await c.routeWebSocket('**/*',ws=>ws.close());
  await c.clock.setFixedTime(new Date('2026-11-28T12:00:00+08:00'));
  await installControl(c,control);
  return c;
  }
  const s=new Session(await freshContext(),screen,out);
  await s.open();
  const a=recipe(s);
  const month=(phase)=>expected[phase]['2026-11'];
  const home=async()=>{await a.home();};
  const total=async phase=>{await s.money(a.total(),month(phase).total,'11月总额');};
  const category=async(phase,name)=>{await a.category(name,month(phase).categories[name]);};
  const member=async phase=>{await a.member('陈宇',month(phase).members['陈宇']);};
  const edited={amount:'58.36',date:'2026-11-03',category:'餐饮',member:'陈宇',note:'周二晚餐'};
  const added={amount:'23.47',date:'2026-11-27',category:'餐饮',member:'林岚',note:'校准晚餐'};
  if(process.argv[6]==='v1') {
    const suite=require('./suite_v1.cjs');
    const facts=await suite.run(s,a,freshContext);
    const result={version:'1.0',screen,origin,viewport:size,engine:browser.version(),blocked_requests:denied.length,
      ...facts,results:s.results,events:s.events,screenshots:s.shots};
    fs.writeFileSync(path.join(out,screen+'.json'),JSON.stringify(result,null,2)+'\n');
    for(const ctx of contexts) await ctx.close();
    return;
  }
  await s.run('T01',async()=>{await home();await total('initial');await s.shot('overview');});
  await s.run('T02',async()=>{await home();for(const k of Object.keys(month('initial').categories)) await category('initial',k);await s.shot('categories');});
  await s.run('T03',async()=>{await home();await a.add();await s.shot('entry');await a.enter(added);await a.save();await home();await total('added');await a.verifyRow(added);await s.shot('added');});
  await s.run('R05',async()=>{await a.find({...edited,amount:'48.35'});await s.shot('history');});
  await s.run('T04',async()=>{await a.edit({...edited,amount:'48.35'});await s.shot('edit');await s.fill(a.amount(),edited.amount,'更正金额');await a.save();await home();await total('edited');await category('edited','餐饮');await member('edited');await a.verifyRow(edited);await s.shot('edited');});
  await s.run('T07',async()=>{await s.open();s.log('reopen','关闭页面后新建同一存储上下文的页面');await home();await total('edited');await a.verifyRow(added);await a.verifyRow(edited);await s.shot('reopen');});
  s.task='T05';s.context=await freshContext();await s.open();
  s.log('fresh','成员、跨月和错误输入在全新数据上独立验收');
  await s.run('T05',async()=>{await home();await member('initial');await s.shot('members');});
  await s.run('T06',async()=>{await home();await a.month('2026-10');await s.money(a.total(),expected.initial['2026-10'].total,'10月总额');await s.shot('october');await a.month('2026-11');await total('initial');});
  await s.run('R09',async()=>{await home();await a.add();await a.enter(added);await s.fill(a.amount(),'-1','非法负金额');await a.invalid('amount');await s.shot('error');await s.fill(a.amount(),'23.47','修正金额');await a.invalid('date');await s.shot('invalid-date');await s.open();await home();await total('initial');await a.countInitial();});
  await s.run('R10',async()=>{await home();const widths=await s.page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);s.log('read','总览页面宽度 / 视口 '+widths.join(' / '));await s.check(widths[0]<=widths[1]+1,'总览无横向溢出');await a.add();await s.check(await s.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'表单无横向溢出');await s.check(await a.amount().isVisible(),'金额控件可见');});
  if(a.checkMonthButtons) await s.run('T06-arrow',async()=>{await s.open();await home();await a.checkMonthButtons();});
  const result={screen,origin,viewport:size,engine:browser.version(),blocked_requests:denied.length,results:s.results,events:s.events,screenshots:s.shots};
  fs.writeFileSync(path.join(out,screen+'.json'),JSON.stringify(result,null,2)+'\n');
  for(const ctx of contexts) await ctx.close();
}
async function main() {
  const [root,recipe,out,control='original']=process.argv.slice(2);
  if(!out) throw Error('Usage: browser.cjs APP RECIPE NEW_OUTPUT [original|lost_save|extra_steps]');
  fs.mkdirSync(out,{recursive:false});
  const browser=await chromium.launch({channel:process.env.D01_BROWSER_CHANNEL||'chrome'});
  try {for(const screen of ['desktop','mobile']) await runViewport(browser,screen,fs.realpathSync(root),require(path.resolve(recipe)),out,control);}
  finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
