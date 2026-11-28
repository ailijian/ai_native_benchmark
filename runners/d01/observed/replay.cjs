// Targeted replay against the frozen application. Usage: node replay.cjs 030 NEW_OUTPUT
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const number = process.argv[2];
const out = process.argv[3];
const months = {
  '013': ['#month-label', '#overview-month'],
  '019': ['#monthLabel', '#monthPicker'],
  '030': ['#month-label', '#month-picker'],
  '054': ['#monthLabel', '#monthPicker'],
};
const amounts = {
  '001': ['#kp-display', '.kp-grid', '[data-kp=close]'],
  '006': ['#amt-val', '#keypad'],
  '027': ['.amount-display', '.keypad'],
  '037': ['#amount-display', '#keypad'],
};
if (!(number in months || number in amounts) || !out) throw Error('Expected an eligible ID and a new output directory');
const id = 'formal-' + number;
const dir = path.join(root,'results/D01/formal',id);
const read = f => JSON.parse(fs.readFileSync(f));
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
const proof = read(path.join(dir,'result.json'));
const expected = require('../../../benchmarks/D01-ledger/expected.json').initial;
const origin = 'http://localhost';
const actionChecks = require(path.join(dir,'recipe.cjs'));
const oldRow = {note:'周二晚餐',amount:'48.35',date:'2026-11-03',category:'餐饮',member:'陈宇'};
const mime = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const asset = new Map();
for (const [name,hash] of Object.entries(proof.files)) {
  const f = path.resolve(dir,'app',name);
  if (!f.startsWith(path.join(dir,'app')+path.sep) || fs.realpathSync(f)!==f) throw Error('Unexpected asset path');
  const data=fs.readFileSync(f);
  if(digest(data)!==hash) throw Error('Frozen digest mismatch');
  asset.set('/'+name,data);
}
function demand(ok, reason, status='unresolved') {
  if (!ok) throw Object.assign(Error(reason),{publicReason:reason,status});
}
async function contextFor(browser, viewport) {
  const ctx=await browser.newContext({viewport,locale:'zh-CN',timezoneId:'Asia/Shanghai',serviceWorkers:'block',acceptDownloads:false});
  await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin || route.request().method()!=='GET')return route.abort();
    const file=u.pathname==='/'?'/index.html':u.pathname;
    if(!asset.has(file))return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:mime[path.extname(file)],body:asset.get(file)});
  });
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.clock.setFixedTime(new Date('2026-11-28T12:00:00+08:00'));
  return ctx;
}
function session(page,view,events) {
  const log=(action,detail)=>events.push({action,detail});
  return {page,viewport:view,task:'supplement',log,
    click:async(l,label)=>{await l.click();log('click',label);},
    fill:async(l,value,label)=>{await l.fill(value);log('fill',label+' '+value);},
    select:async(l,value,label)=>{await l.selectOption(value);log('select',label);},
    observed:async(l,label)=>{const t=(await l.innerText()).trim();log('read',label+' '+t);return t;},
    check:async(ok,label)=>{log('check',label+' '+ok);demand(ok,label);},
    money:async(l,cents,label)=>{const t=(await l.innerText()).trim();log('money',label+' '+t);
      const values=t.replaceAll(',','').match(/-?\d+(?:\.\d+)?/g)||[];
      demand(values.some(x=>Math.round(Number(x)*100)===cents),label+'可见金额与预期不同','defect');},
  };
}
async function screenshot(page,receipt,label) {
  const file=receipt.screen+'-'+label+'.png';
  const b=await page.screenshot({path:path.join(out,file)});
  receipt.screenshots.push({file,sha256:digest(b)});
}
async function monthCheck(s,ui,record,original) {
  const [label,host]=months[number];
  const p=s.page;
  await ui.home();
  for(const m of ['2026-10','2026-11']) {
    const box=await p.locator(label).boundingBox();
    demand(box && box.width>0 && box.height>0,'可见月份入口未定位');
    const x=box.x+box.width/2,y=box.y+box.height/2;
    const hit=await p.evaluate(({x,y,host,label})=>{
      const el=document.elementFromPoint(x,y);
      return el?.closest(label)?'label':el?.matches(host)?'input':null;
    },{x,y,host,label});
    demand(hit,'月份区域中心被其他控件遮挡');
    await p.mouse.click(x,y);s.log('click','月份标签中心 · '+hit);
    const h=p.locator(host);
    let opened=await h.evaluate(e=>e.matches(':open'));
    if(!opened && hit==='input') {
      // The browser's calendar affordance is at the right edge of the actual hit target.
      const b=await h.boundingBox();await p.mouse.click(b.x+b.width-10,b.y+b.height/2);
      opened=await h.evaluate(e=>e.matches(':open'));s.log('click','月份输入区域的日历端');
    }
    s.log('native_popup_open',opened);
    demand(opened,'无法确认原生月份选择器已打开');
    const open=p.locator(host+':open');
    if (await h.evaluate(e=>e.tagName==='SELECT')) {
      // A transient native menu can close before a second locator lookup.
      // Use only real keyboard events on the open menu and read the resulting label/total.
      const options=await h.evaluate(e=>e.matches(':open') ? [...e.options].map(o=>o.value) : null);
      s.log('options_while_open',options);
      demand(options?.includes(m),'打开的原生菜单未能持续观察到目标选项');
      const current=options.indexOf(await h.inputValue()), target=options.indexOf(m);
      demand(current>=0,'原生菜单当前选择无法确定');
      for(let i=0;i<Math.abs(target-current);i++)await p.keyboard.press(target<current?'ArrowUp':'ArrowDown');
      await p.keyboard.press('Enter');
      demand(await h.inputValue()===m,'键盘选择后的原生菜单值未能确认');
    } else await open.fill(m);
    s.log('choose_open_native',m);
    await p.keyboard.press('Escape');
    await s.money(ui.total(),expected[m].total,m);
    await screenshot(p,record,m);
  }
  const keys=original.month_paths.filter(k=> !['month-inspection','month-picker','month-native'].includes(k));
  demand(keys.length>0 && keys.every(k=>original.results[k]?.status==='pass'),'其他主要月份入口缺少成功往返记录');
  record.verified_original_routes=keys;
}
async function pasteSeed(context) {
  // A separate synthetic page checks that the real paste shortcut delivers the payload.
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin});
  const helper=await context.newPage();
  await helper.route(origin+'/clipboard-control',route=>route.fulfill({contentType:'text/html',body:'<textarea aria-label="paste control"></textarea>'}));
  await helper.goto(origin+'/clipboard-control');
  await helper.locator('textarea').click();
  await helper.evaluate(()=>navigator.clipboard.writeText('-1'));
  await helper.keyboard.press('ControlOrMeta+v');
  demand(await helper.locator('textarea').inputValue()==='-1','独立浏览器粘贴正控未验证');
  await helper.close();
}
async function moneyText(l) {
  return l.evaluate(e=>('value' in e && e.tagName==='INPUT')?e.value:e.innerText);
}
async function amountCheck(s,ui,record,mode,method,original) {
  const p=s.page;const [display,grid,done]=amounts[number];
  await ui.home();
  if(mode==='edit') await ui.edit(oldRow);
  else {
    await ui.add();
    await ui.correctField('date','2026-11-27');await ui.correctField('category','餐饮');await ui.correctField('member','林岚');
  }
  const control=ui.amount();await control.click();s.log('click','金额区域');
  const editable=await control.evaluate(e=>e.matches('input:not([readonly]):not([disabled]),textarea:not([readonly]),[contenteditable=true]'));
  let l=editable?control:p.locator(display).filter({visible:true}).first();
  let keypad=null;
  if(!editable) {
    keypad=await p.locator(grid).innerText();
    demand(!/[-−]/.test(keypad),'可见键盘提供负号，需另验证');
  }
  const before=await moneyText(l);
  if(editable)await control.press('ControlOrMeta+a');
  if(method==='type')await p.keyboard.type('-1');
  else await p.keyboard.press('ControlOrMeta+v');
  const entered=await moneyText(l);
  s.log('amount_input',{mode,method,editable,keypad,before,entered});
  if(!editable && done)await p.locator(done).click();
  const submit=ui.submitControl();
  const disabled=await submit.isDisabled();
  if(!disabled)await submit.click();
  const errorSelector=number==='037' && mode==='edit'?'#edit-error':ui.errorFor?.amount||ui.error;
  const feedback=errorSelector?await p.locator(errorSelector).filter({visible:true}).allTextContents():[];
  s.log('after_save',{disabled,feedback});
  await screenshot(p,record,mode+'-'+method);
  await p.reload({waitUntil:'networkidle'});await ui.home();
  // Totals and old-row readback detect insertion, sign conversion and replacement.
  await s.money(ui.total(),expected['2026-11'].total,'保存后当月总额');
  await ui.countInitial();await ui.edit(oldRow);
  const oldValue=await moneyText(ui.amount());s.log('old_row_amount',oldValue);
  const numeric=t=>Number(String(t).replace(/[¥￥,\s]/g,''));
  demand(numeric(oldValue)===48.35,'重新查回旧账金额已改变','defect');
  const prevented=!editable && numeric(entered)===numeric(before);
  const rejected=(disabled||feedback.some(x=>x.trim())) && (numeric(entered)<=0||Number.isNaN(numeric(entered)));
  demand(prevented||rejected,'金额输入预防或拒绝缺少足够证据');
  if(mode==='add') demand(disabled||feedback.some(x=>x.trim()),'零金额缺少可观察的拦截反馈');
  demand(['recover-amount','reject-date','recover-date'].every(k=>original.results[k].status==='pass'),'既有缺日期、纠正保存与查回证据不足');
  return {mode,method,editable,before,entered,feedback,disabled,oldValue,disposition:prevented?'prevented':'rejected'};
}
async function main() {
  fs.mkdirSync(out,{recursive:false});
  const browser=await chromium.launch({channel:process.env.D01_BROWSER_CHANNEL||'chrome'});
  try {
    for(const [screen,viewport] of Object.entries({desktop:{width:1440,height:900},mobile:{width:390,height:844}})) {
      const originalFile=path.join(dir,'browser',screen+'.json'),original=read(originalFile);
      const receipt={id,screen,viewport,engine:browser.version(),application_manifest_sha256:digest(fs.readFileSync(path.join(dir,'result.json'))),
        original_browser_sha256:digest(fs.readFileSync(originalFile)),requirement:number in months?'R07':'R09',events:[],screenshots:[],trials:[]};
      const checks=number in months?[['month','native']]:['add','edit'].flatMap(mode=>['type','paste'].map(method=>[mode,method]));
      for(const [mode,method] of checks) {
        const ctx=await contextFor(browser,viewport);
        const trial={mode,method};receipt.trials.push(trial);
        try {
          if(method==='paste')await pasteSeed(ctx);
          if(method==='paste')receipt.events.push({action:'clipboard_positive_control',detail:'-1'});
          const p=await ctx.newPage();p.setDefaultTimeout(3500);
          await p.goto(origin,{waitUntil:'networkidle'});
          const s=session(p,screen,receipt.events);const ui=actionChecks(s);
          s.log('trial',{mode,method});
          if(mode==='month')await monthCheck(s,ui,receipt,original);
          else trial.observation=await amountCheck(s,ui,receipt,mode,method,original);
          trial.status='supported';
        } catch(e) {
          trial.status=e.status||'unresolved';trial.reason=e.publicReason||'浏览器路径或外层工具未能完成此操作';
          console.error(id,screen,mode,method,e.message.split('\n')[0]);
          const last=ctx.pages().at(-1);
          if(last)await screenshot(last,receipt,mode+'-'+method+'-unresolved');
        } finally {await ctx.close();}
      }
      const statuses=receipt.trials.map(t=>t.status);
      receipt.finding=statuses.includes('defect')?'defect':statuses.every(x=>x==='supported')?'supported':'unresolved';
      fs.writeFileSync(path.join(out,screen+'.json'),JSON.stringify(receipt,null,2)+'\n');
      console.log(id,screen,receipt.finding);
    }
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
