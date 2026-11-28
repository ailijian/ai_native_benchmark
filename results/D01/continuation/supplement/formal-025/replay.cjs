// Run from the repository root with a new evidence directory as the single argument.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium} = require('playwright');
const dir = path.resolve('results/D01/formal/formal-025');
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
  const nav=async name=>{await vis('[data-route="#/'+name+'"]').click();log('click','可见导航 '+name);};
  const stats=async()=>{
    await nav('stats');await vis('.hero-total').waitFor();
    return {total:(await vis('.hero-total').innerText()).trim(),count:(await p.locator('.mini-card').filter({hasText:'本月笔数'}).locator('.mini-value').innerText()).trim()};
  };
  const row=async()=>{
    await nav('list');await vis('.search-input').fill('周二晚餐');
    const t=p.locator('.list-item').filter({hasText:'周二晚餐',visible:true}).first();
    await t.waitFor();return t;
  };
  const shot=async label=>{
    const file=record.screen+'-'+mode+'-'+method+'-'+label+'.png';
    const bytes=await p.screenshot({path:path.join(output,file)});
    record.screenshots.push({file,sha256:sha(bytes)});
  };
  const before=await stats();log('before',before);
  if(mode==='edit'){
    const t=await row();log('old_bill_before',(await t.innerText()).trim());
    await t.getByText('¥48.35',{exact:true}).click();log('click','点击旧账行内的 ¥48.35');
  }else{
    await nav('add');await p.getByRole('heading',{name:'记一笔',exact:true}).waitFor();
  }
  const amount=vis('.amount-input');const present=await amount.isVisible();
  log('form_state',{heading:await vis('main h1').innerText(),amount:present,
    submit:await vis('.btn-primary').isVisible(),dialog:await vis('[role=dialog]').isVisible(),
    visible_form_inputs:await p.locator('main input:visible,[role=dialog] input:visible').count()});
  if(present){
    await amount.click();await amount.press('ControlOrMeta+a');
  }
  if(method==='type')await p.keyboard.type('-1');else await p.keyboard.press('ControlOrMeta+v');
  log('key',{method,text:'-1',amount_control:present});
  const save=vis('.btn-primary');
  if(await save.isVisible()){await save.click();log('click','保存');}
  await shot('entry');
  await p.reload({waitUntil:'networkidle'});
  const after=await stats();log('after',after);
  const old=(await (await row()).innerText()).trim();log('old_bill_after',old);await shot('readback');
  const unchanged=/1,?353\.90/.test(before.total)&&before.total===after.total&&before.count==='12'&&after.count==='12'&&old.includes('48.35');
  if(!unchanged)return {mode,method,status:'defect',reason:'尝试操作后月总额、笔数或旧账金额与初始值不同'};
  return {mode,method,status:'unresolved',observation:{present,before,after,old_row:old},
    reason:present?'未取得零金额、缺日期及纠正保存的完整证据':'未出现可操作的金额和保存控件，无法观察产品对无效提交、纠正及保存的处理'};
}
async function main(){
  if(!output)throw Error('Pass a new evidence directory');
  fs.mkdirSync(output);
  const browser=await chromium.launch({channel:'chrome'});
  try{
    for(const [screen,viewport] of Object.entries({desktop:{width:1440,height:900},mobile:{width:390,height:844}})){
      const frozen=fs.readFileSync(path.join(dir,'browser',screen+'.json'));
      const record={id:'formal-025',screen,viewport,engine:browser.version(),application_manifest_sha256:sha(original),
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
