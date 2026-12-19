// ARAM-226. Run with Node 24, Playwright and local Chrome.
// node tests/desktop/check_data.cjs <executable>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { resolve, dirname } = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { chromium } = require('playwright');

function fixture(root) {
  const key='1'.repeat(24);
  const dir=resolve(root,'private-cache',key);
  fs.mkdirSync(dir,{recursive:true});
  const schema=fs.readFileSync(resolve(__dirname,'../../desktop/history_db.go'),'utf8').split('const historySchema = `')[1].split('`')[0];
  const db=new DatabaseSync(resolve(dir,'history.sqlite'));
  const player=(Participant,Team,Champion,Role)=>({Participant,Team,Champion,Role,Items:Array(7).fill(0),Augments:Array(6).fill(0)});
  const game={ID:1,Queue:440,Start:Date.parse('2026-03-10T12:00:00Z'),
    Players:[player(1,100,126,'self'),player(2,200,25,'enemy')],
    Personal:{Seconds:1200,Won:1,Kills:5,Deaths:2,Assists:10,Damage:0,Taken:0,Pentas:0,Quadras:0,Gold:0,Spree:0,TopDamage:0}};
  db.exec(schema);
  db.prepare('INSERT INTO profile(singleton,profile_key,region) VALUES(1,?,?)').run(key,'EUW1');
  db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?,?)').run(1,game.Start,2026,'ranked',440,126,JSON.stringify(game));
  db.close();
  fs.writeFileSync(resolve(dir,'1.json'),JSON.stringify(game));
  fs.writeFileSync(resolve(dir,'2.json'),'unverified');
  return dir;
}

async function offline(browser,exe,root,check) {
  const child=spawn(resolve(exe),['-mode','center','-offline','-no-window','-out',root],{windowsHide:true});
  const exit=once(child,'exit');
  const page=await browser.newPage({viewport:{width:1280,height:850},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:'))errors.push('External request');});
  const wait=()=>page.waitForFunction(()=>!pending);
  const click=async selector=>{await page.locator(selector).first().click();await wait();};
  const action=name=>click('[data-manage="'+name+'"]');
  const modal=()=>page.waitForSelector('#review[open]');
  const total=()=>page.evaluate(()=>state.Library.Matches);
  try{
    const url=await new Promise((ok,fail)=>{
      let lines='';
      child.stdout.on('data',chunk=>{
        lines+=chunk;
        const match=lines.match(/http:\/\/127\.0\.0\.1:\d+\/#\w{64}/);
        if(match)ok(match[0]);
      });
      child.on('error',fail);
      child.on('exit',()=>fail(Error('No offline service')));
    });
    await page.goto(url);
    await page.waitForSelector('#view[aria-busy=false]');
    await click('nav [data-section=data]');
    await page.waitForSelector('.data-page');
    await check({page,wait,click,action,modal,total});
    assert.deepEqual(errors,[]);
  }finally{
    await page.close();
    child.kill();
    await exit;
  }
}

async function main(){
  const exe=process.argv[2];
  if(!exe)throw Error('Provide the executable path');
  const temp=fs.realpathSync(os.tmpdir());
  const root=fs.mkdtempSync(resolve(temp,'report-management-'));
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const dir=fixture(root);
    let backup;
    await offline(browser,exe,root,async({page,click,action,modal,wait,total})=>{
      assert.equal(await total(),1);
      await action('clean');
      await modal();
      await page.keyboard.press('Escape');
      assert.ok(fs.existsSync(resolve(dir,'1.json')));
      await action('clean');
      await action('confirm');
      assert.ok(!fs.existsSync(resolve(dir,'1.json')));
      assert.equal(fs.readFileSync(resolve(dir,'2.json'),'utf8'),'unverified');
      assert.equal(await total(),1);
      await action('upload-import');
      const picker=page.waitForEvent('filechooser');
      await action('pick');
      const csv=['gameId,startUTC,participantId,team,role,champion,seconds,won,kills,deaths,assists,queue'];
      for(const [id,date] of [[1,'2026-03-10'],[2,'2025-03-12']]){
        csv.push(`${id},${date}T12:00:00Z,1,100,self,126,1200,1,5,2,10,440`);
        csv.push(`${id},${date}T12:00:00Z,2,200,enemy,25,,,,,,440`);
      }
      await (await picker).setFiles([
        {name:'summary.json',mimeType:'application/json',buffer:Buffer.from('{"Region":"EUW1"}')},
        {name:'players.csv',mimeType:'text/csv',buffer:Buffer.from(csv.join('\n'))},
      ]);
      await modal();
      assert.equal(await page.locator('.merge-counts b').first().innerText(),'1');
      await action('confirm');
      assert.equal(await total(),2);
      await action('backup');
      await action('cancel');
      assert.ok(!fs.existsSync(resolve(root,'backups')));
      await action('backup');
      await action('save');
      assert.equal(await page.locator('.backups-panel .file-row').count(),1);
      backup=resolve(root,'backups',fs.readdirSync(resolve(root,'backups'))[0]);
      await action('restore');
      assert.equal(await page.locator('[data-manage=confirm]').count(),0);
      await action('cancel');
      await click('[data-options]:visible');
      await click('[data-lang=en]');
      await click('[data-close]');
      assert.equal(await page.locator('h1').innerText(),'Manage data');
      for(const width of [320,390,570,741,760,960,1024,1440]){
        await page.setViewportSize({width,height:840});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
          [...document.querySelectorAll('.data-page section,.source-list,nav')].every(el=>el.scrollWidth<=el.clientWidth+1)), 'Overflow at '+width);
      }
      await click('nav [data-section=years]');
      assert.equal(await page.locator('.cover').count(),2);
      await click('nav [data-section=data]');
      await wait();
      assert.equal(await total(),2);
    });
    const target=resolve(root,'empty');
    fs.mkdirSync(target);
    await offline(browser,exe,target,async({page,action,total,modal,click})=>{
      assert.equal(await total(),0);
      await page.setInputFiles('#upload-backup',{name:'broken.zip',mimeType:'application/zip',buffer:Buffer.from('broken')});
      await page.waitForSelector('#notice.error');
      assert.ok(!fs.existsSync(resolve(target,'private-cache')));
      await page.setInputFiles('#upload-backup',backup);
      await modal();
      assert.equal(await page.locator('.merge-counts b').first().innerText(),'2');
      await action('confirm');
      assert.equal(await total(),2);
      await click('nav [data-section=years]');
      assert.equal(await page.locator('.cover').count(),2);
      await page.reload();
      await page.waitForSelector('#year');
      assert.equal(await page.locator('#year option').count(),2);
    });
    console.log('Offline import, backup, clean, restore, reload and responsive checks passed.');
  }finally{
    await browser.close();
    if(dirname(root)===temp&&root.startsWith(resolve(temp,'report-management-')))fs.rmSync(root,{recursive:true,force:true});
  }
}
module.exports={fixture,offline};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
