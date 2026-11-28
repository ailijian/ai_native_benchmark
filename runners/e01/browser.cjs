// Exercise the public HTML forms through a real browser and loopback WSGI gateway.
const {spawn} = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline/promises');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function run(candidate) {
  const server = spawn(process.env.PYTHON || 'python3', ['-B', path.join(__dirname,'browser.py'), candidate],
    {stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    const output = readline.createInterface({input:server.stdout});
    const line = await output[Symbol.asyncIterator]().next();
    const origin = 'http://127.0.0.1:' + JSON.parse(line.value).port;
    browser = await chromium.launch({channel:process.env.D01_BROWSER_CHANNEL || 'chrome'});
    const context = await browser.newContext();
    await context.route('**/*',route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.setExtraHTTPHeaders({'X-Test-Actor':'lin'});
    const details = [];
    async function open(id) {
      const response = await page.goto(origin+'/orders/'+id);
      assert.equal(response.status(),200);
    }
    async function action(id, op) {
      for (const form of await page.locator('form').all()) {
        if (await form.evaluate(e => new URL(e.action).pathname) === '/orders/'+id+'/'+op) return form;
      }
      throw Error('No visible workflow form for '+op);
    }
    async function submit(form) {
      const button = form.locator('button, input[type=submit]').first();
      const [reply] = await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'),button.click()]);
      assert.equal(reply.status(),303);
      await page.waitForLoadState();
    }
    async function policy(match) {
      const visible = await page.locator('body').innerText();
      assert.match(visible.replaceAll(',','').replaceAll('，',''),match);
    }
    await open(105);
    await policy(/50000(?:\.0+)?\s*元|(?:5|五)\s*万/);
    details.push('旧在途申请的经办人详情可见五万元');
    await open(107);
    await submit(await action(107,'submit'));
    await policy(/30000(?:\.0+)?\s*元|(?:3|三)\s*万/);
    const change = await action(107,'amount');
    await change.locator('[name=amount_cents]').fill('4100000');
    await submit(change);
    details.push('旧草稿生效时首次提交，展示三万元，经办人可改金额');
    for (const actor of ['chen','mei']) {
      await page.setExtraHTTPHeaders({'X-Test-Actor':actor});
      await open(107);
      await submit(await action(107,'approve'));
    }
    const actual=await page.request.get(origin+'/api/orders/107',{headers:{'X-Test-Actor':'lin'}});
    const order=await actual.json();
    assert.deepEqual([order.status,order.version,order.amount_cents,order.threshold_cents],['approved',2,4100000,3000000]);
    details.push('第二版金额依次由部门和财务经网页签署，终态、金额、门槛与详情接口一致');
    return {engine:browser.version(),result:'pass',checks:details};
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}
run(process.argv[2]).then(result=>console.log(JSON.stringify(result,null,2))).catch(err=>{console.error(err.message);process.exitCode=1});
