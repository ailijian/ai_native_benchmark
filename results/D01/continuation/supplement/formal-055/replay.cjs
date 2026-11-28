// Run from the repository root with a new evidence directory as the single argument.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright');
const dir = path.resolve('results/D01/formal/formal-055');
const origin = 'http://localhost';
const output = process.argv[2];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const original = fs.readFileSync(path.join(dir,'result.json'));
const manifest = JSON.parse(original).files;
const assets = new Map();
for(const [name,digest] of Object.entries(manifest)){
  const file = path.resolve(dir,'app',name);
  if(!file.startsWith(path.join(dir,'app')+path.sep)||fs.realpathSync(file)!==file)throw Error('Asset outside frozen app');
  const bytes = fs.readFileSync(file);
  if(sha(bytes)!==digest)throw Error('Frozen asset mismatch');
  assets.set('/'+name,bytes);
}
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
async function isolated(browser,viewport){
  const ctx=await browser.newContext({viewport,locale:'zh-CN',timezoneId:'Asia/Shanghai',serviceWorkers:'block',acceptDownloads:false});
  await ctx.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||route.request().method()!=='GET')return route.abort();
    const key=url.pathname==='/'?'/index.html':url.pathname;
    if(!assets.has(key))return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:mime[path.extname(key)],body:assets.get(key)});
  });
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.clock.setFixedTime(new Date('2026-11-28T12:00:00+08:00'));
  return ctx;
}
async function provePaste(ctx){
  await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin});
  const helper=await ctx.newPage();
  await helper.route(origin+'/clipboard-control',r=>r.fulfill({contentType:'text/html',body:'<textarea aria-label="paste control"></textarea>'}));
  await helper.goto(origin+'/clipboard-control');
  await helper.locator('textarea').click();
  await helper.evaluate(()=>navigator.clipboard.writeText('-1'));
  await helper.keyboard.press('ControlOrMeta+v');
  if(await helper.locator('textarea').inputValue()!=='-1')throw Error('Clipboard positive control failed');
  await helper.close();
}
async function checkTrial(ctx,record,mode,method){
  const log=(action,detail)=>record.events.push({action,detail});
  log('trial',{mode,method});
  if(method==='paste'){await provePaste(ctx);log('clipboard_positive_control','-1');}
  const p=await ctx.newPage();p.setDefaultTimeout(3500);
  await p.goto(origin,{waitUntil:'networkidle'});
  const vis=selector=>p.locator(selector).filter({visible:true}).first();
  const shot=async label=>{
    const file=record.screen+'-'+mode+'-'+method+'-'+label+'.png';
    const bytes=await p.screenshot({path:path.join(output,file)});
    record.screenshots.push({file,sha256:sha(bytes)});
  };
  const overview=async()=>{
    const block=vis('#view-overview .hero');
    await block.scrollIntoViewIfNeeded();
    return {section:(await block.innerText()).trim(),amount_displayed:await vis('#heroAmount').isVisible(),
      monthly_count_displayed:await vis('#heroStats li').isVisible(),old_row_displayed:await p.getByText('周二晚餐',{exact:true}).isVisible()};
  };
  const before=await overview();log('before',before);
  let possibleTarget;
  if(mode==='add'){
    await vis('#quickAdd').click();log('click','记一笔');
    possibleTarget=vis('#amountInput');
  }else{
    const nav=p.locator('#sideNav :is(a,button):visible,#tabBar :is(a,button):visible');
    const search=vis('#searchInput');
    log('ledger_entry',{nav_controls:await nav.count(),search_available:await search.isVisible(),old_row_available:await p.getByText('周二晚餐',{exact:true}).isVisible()});
    const record=p.getByText('周二晚餐',{exact:true});
    if(await record.isVisible()){await record.click();log('click','目标旧账');}
    possibleTarget=vis('#amountInput');
  }
  const present=await possibleTarget.isVisible();
  const save=vis('#saveBtn');
  log('form_state',{mode,heading:await vis('#viewTitle').innerText(),amount:present,submit:await save.isVisible()});
  if(present){await possibleTarget.click();await possibleTarget.press('ControlOrMeta+a');}
  if(method==='type')await p.keyboard.type('-1');else await p.keyboard.press('ControlOrMeta+v');
  log('key',{method,text:'-1',amount_control:present});
  if(await save.isVisible()){await save.click();log('click','保存');}
  await shot('entry');
  await p.reload({waitUntil:'networkidle'});
  const after=await overview();log('after',after);await shot('readback');
  return {mode,method,status:'unresolved',observation:{present,before,after},
    reason:'未出现可输入金额或保存的表单，无法通过界面查到月总额、笔数及旧账金额，不能验证非法输入的拒绝与纠正'};
}
async function main(){
  if(!output)throw Error('Pass a new evidence directory');
  fs.mkdirSync(output);
  const browser=await chromium.launch({channel:'chrome'});
  try{
    for(const [screen,viewport] of Object.entries({desktop:{width:1440,height:900},mobile:{width:390,height:844}})){
      const frozen=fs.readFileSync(path.join(dir,'browser',screen+'.json'));
      const record={id:'formal-055',screen,viewport,engine:browser.version(),application_manifest_sha256:sha(original),
        original_browser_sha256:sha(frozen),requirement:'R09',events:[],screenshots:[],trials:[]};
      for(const mode of ['add','edit'])for(const method of ['type','paste']){
        const ctx=await isolated(browser,viewport);
        try{record.trials.push(await checkTrial(ctx,record,mode,method));}finally{await ctx.close();}
      }
      record.finding=record.trials.some(t=>t.status==='defect')?'defect':'unresolved';
      fs.writeFileSync(path.join(output,screen+'.json'),JSON.stringify(record,null,2)+'\n');
    }
  }finally{await browser.close();}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
