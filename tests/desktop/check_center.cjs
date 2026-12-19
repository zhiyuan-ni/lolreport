// ARAM-219. Check the real offline launcher, then drive first-run and multi-profile
// fixtures in the browser. No client calls or writes to saved reports.
// node tests/desktop/check_center.cjs <executable> [existing-data-root]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { resolve } = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

async function inspect(browser, exe, root, readOnly=false) {
  const child = spawn(resolve(exe), ['-mode','center','-offline','-no-window','-out',resolve(root)], { windowsHide:true });
  const errors = [];
  const page = await browser.newPage({ viewport:{width:1366,height:840},reducedMotion:'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (!r.url().startsWith('http://127.0.0.1:')) errors.push('External request'); });
  const click = selector => page.locator(selector).first().click();
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1);
  const loaded = async () => {
    await page.waitForSelector('#view[aria-busy=false]');
    await page.waitForFunction(() => !pending);
  };
  try {
    const url = await new Promise((ok,fail) => {
      let lines='';
      child.stdout.on('data', chunk => {
        lines += chunk;
        const match = lines.match(/http:\/\/127\.0\.0\.1:\d+\/#\w{64}/);
        if (match) ok(match[0]);
      });
      child.on('exit', () => fail(Error('Center stopped before launch')));
      child.on('error', fail);
    });
    await page.goto(url);
    await loaded();
    assert.equal(await page.locator('.wordmark').innerText(),'LOLReport');
    assert.ok(await page.evaluate(() => !location.hash && state.Offline && !connected()));
    await page.reload();
    await loaded();
    if (await page.locator('.banner:not(.welcome)').count()) {
      const expected = await page.evaluate(() => activeYear().Matches);
      assert.equal(await page.locator('dd').first().textContent(),expected.toLocaleString('en-US'));
      if (await page.locator('[data-hero]').count()>1) {
        const second=page.locator('[data-hero]').nth(1);
        await second.click();
        assert.equal(await second.getAttribute('aria-pressed'),'true');
        assert.equal(await page.locator('.hero-name').textContent(),await second.locator('span').textContent());
      }
      await click('nav [data-section=years]');
      await click('[data-show]');
      assert.ok(await page.locator('[data-action=open]').count());
    }
    // Never persist a test preference in a user-supplied data directory.
    if(readOnly)await page.route('**/settings',r=>r.fulfill({status:204}));
    await click('[data-options]:visible');
    await click('[data-lang=en]');
    await click('[data-model]');
    await click('[data-close]');
    assert.equal(await page.locator('h1').innerText(),await page.locator('nav [aria-current]').innerText());
    assert.equal(await page.locator('canvas:not([hidden])').count(),0);
    const hero={ID:126,Names:['Jayce','Jayce'],Matches:1};
    const year={Year:2026,Matches:1,Days:1,Champions:1,Known:0,Wins:0,Last:'2026-03-10',
      Heroes:[hero],Modes:[{Key:'ranked',Names:['Ranked','Ranked'],Matches:1}]};
    const a={ID:'111111111111',Region:'EUW1',Connected:false,Years:[year,{...year,Year:2025,Last:'2025-03-10'}]};
    const b={ID:'222222222222',Region:'EUN1',Connected:false,Years:[]};
    const sample=await page.evaluate(()=>({Version:state.Version,Settings:prefs,Defaults:state.Defaults,
      Offline:false,Profiles:[],Job:{Action:'refresh',Status:'done'}}));
    // Intercept only the simulated state and actions. The real server stays offline.
    for(const action of ['state','scan','cancel','open','refresh']){
      await page.route('**/'+action,async route=>{
        const json=route.request().postDataJSON();
        if(action==='scan'){
          assert.equal(json.Profile,b.ID);
          sample.Job={Action:'scan',Status:'running',Phase:'details',Checked:7,Total:12,Profile:b.ID,Cached:3,Matches:7};
        }
        if(action==='cancel')sample.Job={Action:'scan',Status:'canceled',Profile:b.ID};
        if(action==='open')sample.Job={Action:'open',Status:'done',Year:json.Year,Profile:json.Profile};
        await route.fulfill({json:sample});
      });
    }
    await page.reload();
    await loaded();
    await page.waitForSelector('.welcome');
    sample.Profiles=[a,b];
    await click('.welcome [data-action=refresh]');
    await loaded();
    assert.equal(await page.locator('[data-profile]').count(),2);
    assert.ok(await page.locator('.lobby-guide').isVisible());
    await click(`[data-profile="${a.ID}"]`);
    assert.ok(await page.locator('.lobby-guide').isVisible());
    assert.equal(await page.locator('dd').nth(1).textContent(),'—');
    await page.selectOption('#year','2025');
    await click('[data-action=open]');
    await loaded();
    assert.equal(sample.Job.Year,2025);
    await click('nav [data-section=years]');
    assert.equal(await page.locator('.cover').count(),2);
    assert.ok(await page.locator('.lobby-guide').isVisible());
    await click('[data-show="2026"]');
    for (const width of [320,390,760,1024,1440]) {
      await page.setViewportSize({width,height:820});
      assert.ok(await fit(), 'Overflow at '+width);
    }
    b.Connected=true;
    sample.Job={Action:'refresh',Status:'done'};
    await click('.connection [data-action=refresh]');
    await loaded();
    assert.equal(await page.locator('.lobby-guide').innerText(),'Stay in the lobby until the scan finishes.');
    await click('.welcome [data-action=scan]');
    await page.waitForSelector('#task[open]');
    assert.equal(await page.locator('#task .lobby-reminder').innerText(),'Stay in the lobby until the scan finishes.');
    assert.match(await page.locator('#task p').innerText(),/7 \/ 12/);
    await click('[data-cancel]');
    await loaded();
    assert.equal(await page.locator('#notice [data-action=scan]').count(),1);
    assert.deepEqual(errors,[]);
  } finally {await page.close();child.kill();}
}
async function main(){
  const [, , exe,root]=process.argv;
  if(!exe)throw Error('Provide the executable path');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const empty=fs.mkdtempSync(resolve(os.tmpdir(),'report-center-'));
  try{
    await inspect(browser,exe,empty);
    if(root)await inspect(browser,exe,root,true);
    console.log('Offline center, first launch, settings, year selection, profiles and scan controls passed.');
  }finally{
    await browser.close();
    fs.rmSync(resolve(empty,'LOLReport.settings.json'),{force:true});
    fs.rmdirSync(empty);
  }
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
