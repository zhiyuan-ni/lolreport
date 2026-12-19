// ARAM-236. Exercise the real offline sample and simulated League states.
// node tests/desktop/check_welcome.cjs <executable> [screenshot-directory]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { pathToFileURL } = require('node:url');
const { resolve, dirname } = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

async function visit(browser,exe,base,run) {
  const root=resolve(base,'archive');
  fs.mkdirSync(root,{recursive:true});
  const child=spawn(resolve(exe),['-mode','center','-offline','-no-window','-out',root],
    {windowsHide:true,env:{...process.env,TMP:base,TEMP:base,TMPDIR:base}});
  const exit=once(child,'exit');
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:'))errors.push('External request');});
  const wait=()=>page.waitForFunction(()=>!pending);
  const click=async selector=>{await page.locator(selector).first().click();await wait();};
  try {
    let output='';
    const url=await new Promise((ok,fail)=>{
      child.stdout.on('data',chunk=>{
        output+=chunk;
        const match=output.match(/http:\/\/127\.0\.0\.1:\d+\/#\w{64}/);
        if(match)ok(match[0]);
      });
      child.on('error',fail);
      child.on('exit',()=>fail(Error('No offline service')));
    });
    await page.goto(url);
    await page.waitForSelector('#view[aria-busy=false]');
    await wait();
    await run({page,wait,click,root});
    assert.deepEqual(errors,[]);
  } finally {
    await page.close();
    child.kill();
    await exit;
  }
}
async function reportFrame(page,selector='.lobby-directory') {
  const element=await page.waitForSelector('#reader[open] iframe.loaded',{timeout:10000});
  const frame=await element.contentFrame();
  await frame.waitForSelector(selector,{timeout:10000});
  assert.equal(page.context().pages().length,1);
  assert.notEqual(new URL(frame.url()).origin,new URL(page.url()).origin);
  assert.equal(await frame.evaluate(()=>sessionStorage.getItem('center')),null);
  return frame;
}
async function leaveReport(page) {
  await page.locator('#reader .reader-back').click();
  await page.waitForSelector('#reader iframe',{state:'detached'});
}
async function inspectSample(browser,path) {
  const page=await browser.newPage({offline:true,reducedMotion:'reduce'});
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('External request');});
  try {
    await page.goto(pathToFileURL(path).href);
    await page.waitForSelector('.lobby-directory');
    assert.deepEqual(await page.evaluate(()=>[data.Simulated,data.Anonymous,lang,games.length,
      modeList.length,reportLabel(),!!data.Region,!!data.IdleLibrary,!!document.querySelector('#share-frame')]),
      [true,true,'en',96,4,'Demo data',false,false,false]);
    assert.deepEqual(issues,[]);
  } finally {await page.close();}
}
async function exercise(exe,run) {
  if(!exe)throw Error('Provide an executable path');
  const temp=fs.realpathSync(os.tmpdir());
  const base=fs.mkdtempSync(resolve(temp,'lolreport-desktop-'));
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {await run(browser,base);}
  finally {
    await browser.close();
    if(dirname(base)===temp&&base.startsWith(resolve(temp,'lolreport-desktop-')))fs.rmSync(base,{recursive:true,force:true});
  }
}
async function main(){
  const [exe,shots]=process.argv.slice(2);
  if(shots)fs.mkdirSync(shots,{recursive:true});
  await exercise(exe,async(browser,base)=>visit(browser,exe,base,async({page,click,wait,root})=>{
    const shot=async label=>{
      await page.locator('.wordmark img').evaluate(image=>image.decode());
      if(shots)await page.screenshot({path:resolve(shots,label+'.png'),fullPage:true});
    };
    const guide=page.locator('.welcome .lobby-guide');
    assert.equal(await guide.count(),0,'Offline samples should not require a League login');
    assert.equal(await page.locator('.welcome [data-action=scan]').count(),0);
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    assert.equal(await page.locator('[data-welcome-lang=zh]').count(),1);
    const home=page.url();
    await click('.welcome [data-action=sample]');
    const frame=await reportFrame(page);
    assert.deepEqual(await frame.evaluate(()=>[data.Simulated,data.Anonymous,lang,games.length]),[true,true,'en',96]);
    await leaveReport(page);
    assert.equal(page.url(),home);
    const sample=fs.readdirSync(base).find(file=>file.startsWith('LOLReport-sample-'));
    assert.ok(sample,'No sample file');
    await inspectSample(browser,resolve(base,sample,'LOLReport-Sample.html'));
    assert.deepEqual(fs.readdirSync(root),[]);
    await click('.welcome [data-section=data]');
    await page.waitForSelector('[data-manage=upload-restore]');
    await click('nav [data-section=home]');
    const state={Version:await page.evaluate(()=>state.Version),Offline:false,Detection:'missing',Profiles:[],Job:{Action:'refresh',Status:'done'}};
    const p={ID:'222222222222',Region:'EUW1',Connected:true,Years:[]};
    for(const action of ['refresh','scan','open']){
      await page.route('**/'+action,async route=>{
        state.Job={Action:action,Profile:p.ID,Status:'done'};
        if(action==='scan'){
          p.Years=[{Year:2026,Matches:2,Days:2,Champions:1,Known:2,Wins:1,Last:'2026-03-10',
            Heroes:[{ID:103,Names:['Ahri','Ahri'],Matches:2}],Modes:[{Key:'aram',Names:['ARAM','ARAM'],Matches:2}]}];
        }
        await route.fulfill({json:state});
      });
    }
    await click('.connection [data-action=refresh]');
    assert.match(await guide.innerText(),/Open the League of Legends client\s+Sign in on EUW or EUNE and stay in the lobby until the scan finishes/);
    await shot('welcome-en');
    for (const width of [320,390,740,870,1024,1280]){
      await page.setViewportSize({width,height:800});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow at '+width);
      const tip=await guide.boundingBox();
      const check=await page.locator('.welcome [data-action=refresh]').boundingBox();
      assert.ok(tip.y>=0 && tip.y+tip.height<=check.y && check.y<800,'Lobby instructions must appear above Check League at '+width);
      if(width===390)await shot('welcome-small');
    }
    const notices=new Set();
    for(const code of ['manual','lobby','region','timeout','permission','unavailable','missing']){
      state.Detection=code;
      await click('.welcome [data-action=refresh]');
      notices.add(await page.locator('.welcome-status strong').innerText());
      assert.ok(await guide.isVisible(),code);
      assert.equal(await page.locator('[data-action=scan]').count(),0);
    }
    assert.equal(notices.size,7);
    await click('[data-welcome-lang=zh]');
    assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
    assert.match(await guide.innerText(),/\p{Script=Han}.*\s+.*EUW.*EUNE/u);
    await shot('welcome-zh');
    state.Profiles=[p]; state.Detection='ready';
    await click('.welcome [data-action=refresh]');
    assert.match(await guide.innerText(),/\p{Script=Han}/u);
    assert.doesNotMatch(await guide.innerText(),/EUW|EUNE/);
    await shot('welcome-ready');
    const step=()=>page.locator('.first-steps [aria-current] span').innerText();
    assert.equal(await step(),'02');
    await click('.welcome [data-action=scan]');
    await wait();
    assert.equal(await step(),'03');
    assert.equal(await page.locator('.lobby-guide').count(),0);
    await click('.banner [data-action=open]');
    assert.equal(await page.locator('.first-steps').count(),0);
  }));
  console.log('Offline sample, recovery, detection, first scan and report handoff passed.');
}
module.exports={exercise,visit,reportFrame,leaveReport};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
