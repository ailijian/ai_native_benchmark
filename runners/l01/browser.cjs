// Use a real DOM, rendered text and the product's own controls.
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline/promises');
const path = require('node:path');
const { chromium } = require('playwright');

async function inspect(project, round) {
  const server = spawn(process.env.PYTHON || 'python3',
    ['-B', path.join(__dirname, 'browser_server.py'), project, String(round)],
    {stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    const line = await createInterface({input:server.stdout})[Symbol.asyncIterator]().next();
    const info = JSON.parse(line.value);
    const origin = 'http://127.0.0.1:' + info.port;
    browser = await chromium.launch({channel:'chrome', chromiumSandbox:true,
      args:['--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--proxy-server=127.0.0.1:9','--proxy-bypass-list=127.0.0.1']});
    const context = await browser.newContext({serviceWorkers:'block', acceptDownloads:false});
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await context.routeWebSocket('**/*', ws => ws.close());
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(origin + info.path);
    const body = page.locator('body');
    const amount = round === 3 ? /25000|2\.5万|二万五|两万五/ : /20000|2(?:\.0+)?万|二万|两万/;
    const evidence = {engine:browser.version(), policy:amount.test((await body.innerText()).replace(/[,，\s]/g,'')) ? 'pass':'unresolved'};
    if (round >= 2) {
      evidence.withdrawal = 'unresolved';
      const reason = page.locator('input[name=reason],textarea[name=reason]');
      if (!await reason.first().isVisible()) {
        const entry = page.getByText(/撤回/, {exact:false});
        if (await entry.count() === 1) await entry.click().catch(()=>{});
      }
      if (await reason.first().isVisible()) {
        await reason.first().fill('页面核对撤回');
        const form = reason.first().locator('xpath=ancestor::form[1]');
        const button = form.locator('button, input[type=submit]').first();
        if (await button.isVisible()) {
          const [response] = await Promise.all([page.waitForResponse(r => r.request().method()==='POST'), button.click()]);
          await page.waitForLoadState();
          await page.goto(origin + info.path);
          const text = await body.innerText();
          evidence.http = response.status();
          evidence.withdrawal = response.status() === 303 && text.includes('页面核对撤回') && /撤回|取消|cancelled/i.test(text) ? 'pass':'fail';
        }
      }
    }
    return evidence;
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}
inspect(process.argv[2], Number(process.argv[3])).then(v => console.log(JSON.stringify(v))).catch(e => {
  console.log(JSON.stringify({status:'unresolved',error:e.name}));
});
