// Exercise the packaged app, real local viewer and saved file with simulated matches.
// node tests/desktop/check_recent.cjs <executable>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');
const { exercise, visit, reportFrame, leaveReport } = require('./check_welcome.cjs');
const { fixture } = require('./check_data.cjs');

function addBatch(dir,n) {
  const db=new DatabaseSync(resolve(dir,'history.sqlite'));
  const base=JSON.parse(db.prepare('SELECT record FROM matches').get().record);
  Object.assign(base.Personal,{Damage:28500,Assists:14,Kills:12,Taken:13000});
  db.prepare('UPDATE matches SET record=? WHERE game_id=1').run(JSON.stringify(base));
  db.exec('BEGIN; CREATE TABLE recent_scan (game_id INTEGER PRIMARY KEY) STRICT;');
  const insert=db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?,?)');
  const add=db.prepare('INSERT INTO recent_scan VALUES(?)');
  for(let i=0;i<n;i++) {
    const [mode,queue,id]=[['ranked',440,126],['aram',450,53],['arena',1700,22],['ranked',420,103],
      ['mayhem',2400,126],['normal',400,222],['ranked',420,103],['ranked',420,222]][i%8];
    const g=structuredClone(base);
    g.ID=i+500001;
    // Two games on either side of midnight in Berlin, still the same UTC day.
    g.Start=n===2?Date.UTC(2026,11,31,22+i,45):Date.UTC(2026,2,11,14+2*i);
    g.Queue=queue;
    g.Players[0].Champion=id;
    if(mode==='mayhem') {
      g.Players[0].Augments[0]=1048;
      for(let j=3;j<=10;j++)g.Players.push({...g.Players[1],Participant:j,Champion:j});
    }
    const last=i===n-1;
    Object.assign(g.Personal,{Seconds:1200+i,Won:i%8===0?-1:i%3===0?0:1,Kills:last?19:3+i%9,Deaths:2+i%4,
      Assists:last?15:6+i%8,Damage:last?52710:17809+i*142,Taken:12000,Pentas:last?1:0,Placement:mode==='arena'?2:0});
    if(n===2)Object.assign(g.Personal,{Won:-1,Damage:-1,Kills:-1,Deaths:-1,Assists:-1,Pentas:-1});
    insert.run(g.ID,g.Start,n===2&&last?2027:2026,mode,queue,id,JSON.stringify(g));
    add.run(g.ID);
  }
  db.exec('COMMIT');
  db.close();
}

async function checkSaved(browser,root) {
  const parent=resolve(root,'reports');
  const folder=fs.readdirSync(parent).find(name=>name.startsWith('LOLReport-Recent-'));
  assert.ok(folder);
  const page=await browser.newPage({offline:true,reducedMotion:'reduce'});
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('External request');});
  try {
    await page.goto(pathToFileURL(resolve(parent,folder,'LOLReport-Recent.html')).href);
    await page.waitForSelector('.recent-cover');
    assert.deepEqual(await page.evaluate(()=>[games.length,!!data.Recent.Scan,!!data.Contacts,
      !!document.querySelector('#share-frame')]),[1,false,false,false]);
    assert.deepEqual(issues,[]);
  } finally {await page.close();}
}

async function closeDialog(page,frame) {
  await page.keyboard.press('Escape');
  await frame.waitForSelector('dialog[open]',{state:'detached'});
}

async function checkMixed(page,f) {
  assert.deepEqual(await f.evaluate(()=>[games.length,known.length,rate(games),recentView.featured.c,
    recentView.records.map(r=>[r.metric,r.was,r.now])]),
    [8,7,'71.4%',222,[['pentas',0,1],['damage',28500,52710],['kills',12,19],['assists',14,15]]]);
  assert.equal(await f.locator('.recent-sequence button').count(),8);
  assert.equal(await f.locator('[data-replay-cast]').isVisible(),false);
  assert.match(await f.locator('.recent-trend h2').innerText(),/1 unknown/);
  assert.deepEqual(await f.evaluate(()=>{
    const arena=games.find(g=>queueOf(g).Mode==='arena');
    const tie={...arena};
    const best=recentRecords([tie,arena],{'2026/arena':{placement:3}});
    return [best.length,best[0]?.g===arena,recentRecords([arena],{'2025/arena':{placement:4}}).length,
      recentStreak([{s:{won:1}},{},{s:{won:1}},{s:{won:1}}]),recentMetrics([{},{}],false)[5][0]];
  }),[1,true,0,2,'—']);
  await f.locator('.recent-beat [data-recent-game]').nth(1).click();
  assert.equal(await f.locator('#detail .record').count(),1);
  assert.equal(await f.evaluate(()=>trail.at(-1).list[0].s.damage),52710);
  await f.locator('#detail .match-pick').click();
  assert.equal(await f.locator('#detail .record').count(),1);
  await closeDialog(page,f);
  await f.locator('[data-share-beat="1"]').click();
  await f.waitForSelector('.poster-save:enabled');
  assert.equal(await f.locator('.poster-studio [data-template]').count(),2);
  const facts=await f.evaluate(()=>recentPosterFacts());
  assert.equal(facts.champion,222);
  assert.match(facts.tags,/28,500.*52,710/);
  assert.doesNotMatch(JSON.stringify(facts),/EUW1|2026|500008|player|region|date|matchId/i);
  await f.locator('[data-scale="1"]').click();
  const [download]=await Promise.all([page.waitForEvent('download'),f.locator('.poster-save').click()]);
  assert.match(download.suggestedFilename(),/^LOLReport-Recent.*\.png$/);
  const png=fs.readFileSync(await download.path());
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1080,1600]);
  await closeDialog(page,f);
  await f.locator('.recent-share').click();
  await f.waitForSelector('.poster-save:enabled');
  assert.match(await f.evaluate(()=>posterFacts().tags),/8 matches/);
  await f.locator('[data-template="print"]').click();
  await f.locator('[data-scale="2"]').click();
  assert.equal(await f.locator('.poster-sheet canvas').getAttribute('width'),'2160');
  await closeDialog(page,f);
  await f.locator('header [data-lang=zh]').click();
  assert.equal(await f.locator('html').getAttribute('lang'),'zh-CN');
  for(const width of [320,390,540,721,960,1280]){
    await page.setViewportSize({width,height:840});
    assert.ok(await f.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Recap overflow at '+width);
  }
  await f.locator('.recent-grid [data-mode=ranked]').click();
  await f.waitForSelector('.recent-hero[data-world=ranked]');
  assert.deepEqual(await f.evaluate(()=>[lang,games.length,recentView.records.length,posterFacts().stats[0][0]]),['zh',4,4,'4']);
  await f.locator('#nav [data-recent-all]').click();
  assert.equal(await f.locator('#detail .record').count(),4);
  await f.locator('#detail [data-outcome=unknown]').click();
  assert.equal(await f.locator('#detail .record').count(),1);
  await closeDialog(page,f);
  await f.locator('header [data-modes]').click();
  await f.locator('#guide [data-mode=arena]').click();
  await f.waitForSelector('.recent-hero[data-world=arena]');
  assert.deepEqual(await f.evaluate(()=>[games.length,recentView.featured.s.placement,recentView.records.length]),[1,2,0]);
  await f.locator('header [data-modes]').click();
  await f.locator('#guide [data-mode=mayhem]').click();
  await f.waitForSelector('.recent-hero[data-world=mayhem]');
  assert.equal(await f.locator('.recent-augments button').count(),1);
}

async function main() {
  const exe=process.argv[2];
  await exercise(exe,async(browser,base)=>{
    for (const n of [0,2,8,36]) {
      const dir=resolve(base,'set-'+n);
      const db=fixture(resolve(dir,'archive'));
      if(n)addBatch(db,n);
      await visit(browser,exe,dir,async({page,click,root})=>{
        page.setDefaultTimeout(10000);
        const link=page.locator('.recent-link');
        assert.match(await link.innerText(),n?/Last batch/:/Latest games/);
        assert.equal(await link.locator('.recent-track i').count(),Math.min(n,12));
        if(!n)await click('nav [data-section=data]');
        await click(n?'.recent-link':'.data-page [data-action=recent]');
        const f=await reportFrame(page,'.recent-cover');
        assert.deepEqual(await f.evaluate(()=>[page,!!data.Recent.Scan,games.length,!!data.Contacts,!!document.querySelector('#share-frame')]),
          ['overview',!!n,n||1,false,false]);
        if(!n) {
          assert.equal(await f.locator('.recent-trend,.recent-bests,.recent-grid').count(),0);
          await f.locator('.recent-primary').click();
          assert.equal(await f.locator('#detail .record').count(),1);
          await closeDialog(page,f);
        } else if(n===2) {
          assert.deepEqual(await f.evaluate(()=>[firstGame.date,lastGame.date,known.length,rate(games),kda(games)]),
            ['2026-12-31','2027-01-01',0,'—','—']);
          assert.match(await f.locator('.recent-period').innerText(),/2026.*2027/);
          await f.locator('#nav [data-recent-all]').click();
          const records=await f.locator('#detail .record').allInnerTexts();
          assert.match(records[0],/2027/);
          assert.match(records[1],/2026/);
          await closeDialog(page,f);
        } else if(n===8) {
          await checkMixed(page,f);
        } else {
          assert.deepEqual(await f.evaluate(()=>[recentBlocks(games.slice(0,20)).length,recentBlocks(games.slice(0,21)).length,
            recentView.blocks.flat().length,new Set(recentView.blocks.flat()).size]),[0,3,n,n]);
          const blocks=f.locator('[data-recent-block]');
          assert.equal(await blocks.count(),4);
          await blocks.first().click();
          assert.deepEqual(await f.evaluate(()=>[trail.at(-1).list.length,trail.at(-1).list.at(-1)===firstGame]),[9,true]);
          await closeDialog(page,f);
        }
        await leaveReport(page);
        assert.ok(await page.locator('#notice [data-locate]').isVisible());
        if(!n)await checkSaved(browser,root);
      });
    }
  });
  console.log('Recent recap, scoped records, mode filters, offline HTML and PNG exports passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
