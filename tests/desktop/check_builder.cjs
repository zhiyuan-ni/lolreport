// ARAM-232. Exercise the real offline builder and reopen its standalone files.
// node tests/desktop/check_builder.cjs <executable>
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const {resolve,dirname}=require('node:path');
const {pathToFileURL}=require('node:url');
const {DatabaseSync}=require('node:sqlite');
const {chromium}=require('playwright');
const {fixture,offline}=require('./check_data.cjs');
const {reportFrame,leaveReport}=require('./check_welcome.cjs');

function selectionFixture(root){
  const dir=fixture(root);
  const db=new DatabaseSync(resolve(dir,'history.sqlite'));
  const original=JSON.parse(db.prepare('SELECT record FROM matches').get().record);
  const insert=db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?,?)');
  const modes=[['aram',450],['normal',400],['arena',1700],['clash',700],['classic',4300],
    ['mayhem',2400],['urf',900],['brawl',2300],['bots',830],['other',99999],['ranked',420]];
  for(const [index,[mode,queue]] of modes.entries()){
    const g=structuredClone(original);
    g.ID=index+2;
    g.Queue=queue;
    const year=index===modes.length-1?2025:2026;
    g.Start=Date.UTC(year,1,1+index,13,35);
    g.Players[0].Champion=index===0?53:22;
    g.Personal.Won=index===0?-1:0;
    if(mode==='mayhem')for(let i=3;i<=10;i++)g.Players.push({...g.Players[1],Participant:i,Champion:i});
    insert.run(g.ID,g.Start,year,mode,queue,g.Players[0].Champion,JSON.stringify(g));
  }
  db.close();
}

async function viewFile(browser,file,expected){
  const page=await browser.newPage({offline:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected request');});
  try{
    await page.goto(pathToFileURL(file).href);
    await page.waitForSelector('#story .storybar',{timeout:10000});
    assert.deepEqual(await page.evaluate(()=>({
      year:data.Year,queues:games.map(g=>g.q).sort(),language:lang,edition:storyEdition,
      anonymous:!!data.Anonymous,minutes:games.every(g=>Number.isInteger(g.minute)),
      frame:!!document.querySelector('#share-frame'),region:!!data.Region,
    })),expected);
    await page.locator('#story [data-page="overview"]').click();
    await page.waitForSelector('body.on-cover');
    if(expected.queues.length>1){
      assert.equal(await page.evaluate(()=>modeName()),'2 modes');
      await page.locator('[data-mode=aram]:visible').first().click();
      await page.waitForFunction(()=>document.querySelector('body.on-cover')&&typeof view!=='undefined'&&view.Key==='aram'&&page==='overview');
      assert.deepEqual(await page.evaluate(()=>[games.length,storyEdition,lang]),[1,expected.edition,expected.language]);
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}

async function main(){
  const exe=process.argv[2];
  if(!exe)throw Error('Provide the executable path');
  const temp=fs.realpathSync(os.tmpdir());
  const root=fs.mkdtempSync(resolve(temp,'report-builder-'));
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    selectionFixture(root);
    const outputs=()=>{
      const base=resolve(root,'reports');
      return fs.readdirSync(base).map(dir=>{
        const files=fs.readdirSync(resolve(base,dir));
        assert.equal(files.length,1);
        assert.ok(files[0].endsWith('.html'));
        return resolve(base,dir,files[0]);
      });
    };
    await offline(browser,exe,root,async({page,click})=>{
      const build=k=>click('[data-build="'+k+'"]');
      const choose=k=>click('[data-build][data-value="'+k+'"]');
      await click('nav [data-section=home]');
      await click('.builder-shortcut');
      assert.equal(await page.locator('[data-build=mode]').count(),11);
      await build('toggle');
      assert.ok(await page.locator('[data-build=next]').isDisabled());
      await choose('aram');
      assert.equal(await page.locator('.print-stats b').nth(1).innerText(),'—');
      await choose('ranked');
      assert.equal(await page.locator('.print-stats b').nth(1).innerText(),'100.0%');
      await build('next');
      await choose('anonymous');
      await choose('full');
      assert.equal(await page.locator('[data-build][data-value=en]').getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('.print-type h2').innerText(),'Year in review');
      await build('back');
      assert.equal(await page.locator('[data-build=mode][aria-pressed=true]').count(),2);
      await build('next');
      await build('create');
      const anonymous=await reportFrame(page,'#story .storybar');
      assert.deepEqual(await anonymous.evaluate(()=>[data.Year,lang,data.Anonymous,games.length]),[2026,'en',true,2]);
      await anonymous.locator('#story [data-page="overview"]').click();
      await anonymous.locator('[data-mode=aram]:visible').first().click();
      await anonymous.waitForFunction(()=>typeof view!=='undefined'&&view.Key==='aram'&&page==='overview');
      await leaveReport(page);
      assert.equal(await page.locator('[data-build][data-value=anonymous]').getAttribute('aria-pressed'),'true');
      await page.waitForSelector('[data-locate]');
      const [copy]=outputs();
      await viewFile(browser,copy,{year:2026,queues:[440,450],language:'en',edition:'full',anonymous:true,minutes:false,region:false,frame:false});
      await click('[data-locate]');
      await click('nav [data-section=years]');
      await click('[data-section=builder][data-year="2025"]');
      assert.equal(await page.locator('#build-year').inputValue(),'2025');
      assert.equal(await page.locator('[data-build=mode]').count(),1);
      await build('next');
      await choose('zh');
      await build('create');
      const privateReport=await reportFrame(page,'#story .storybar');
      assert.deepEqual(await privateReport.evaluate(()=>[data.Year,lang,!!data.Anonymous]),[2025,'zh',false]);
      await leaveReport(page);
      const files=outputs();
      assert.equal(files.length,2);
      await viewFile(browser,files.find(f=>f!==copy),{year:2025,queues:[420],language:'zh',edition:'highlights',anonymous:false,minutes:true,region:true,frame:true});
      await build('back');
      await page.selectOption('#build-year','2026');
      assert.equal(await page.locator('[data-build=mode][aria-pressed=true]').count(),11);
      await click('[data-options]:visible');
      await click('[data-lang=en]');
      await click('[data-close]');
      for(const width of [320,390,570,741,895,960,1024,1440]){
        await page.setViewportSize({width,height:810});
        for(const step of ['next','back']){
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
            [...document.querySelectorAll('.builder-form,nav,.builder-modes button,.builder-print')].every(el=>el.scrollWidth<=el.clientWidth+1)),'Overflow at '+width);
          await build(step);
        }
      }
      await click('nav [data-section=years]');
      const before=await page.evaluate(()=>[section,selected,year]);
      await click('[data-action=open][data-year="2025"]');
      const archive=await reportFrame(page);
      assert.equal(await archive.evaluate(()=>data.Year),2025);
      await archive.locator('[data-years]:visible').first().click();
      await archive.locator('#guide [data-year="2026"]').click();
      await archive.waitForFunction(()=>typeof data!=='undefined'&&data.Year===2026&&document.querySelector('.lobby-directory'));
      await archive.locator('main .year-crest').click();
      const initial=await archive.evaluate(()=>vaultState.pins);
      await archive.locator('#vault [data-vault-pin]').click();
      const scope=await archive.evaluate(()=>vaultStorageKey());
      assert.ok(!scope.includes(new URL(archive.url()).pathname));
      const oldURL=archive.url();
      await leaveReport(page);
      assert.deepEqual(await page.evaluate(()=>[section,selected,year]),before);
      await click('[data-action=open][data-year="2026"]');
      const reopened=await reportFrame(page);
      assert.notEqual(new URL(reopened.url()).pathname.split('/')[1],new URL(oldURL).pathname.split('/')[1]);
      assert.notEqual(await reopened.evaluate(()=>vaultStorageKey()),scope);
      await reopened.locator('header [data-modes]').click();
      await reopened.locator('#guide [data-mode=ranked]').click();
      await reopened.waitForFunction(()=>typeof view!=='undefined'&&view.Key==='ranked'&&page==='overview');
      assert.equal(await reopened.evaluate(()=>vaultStorageKey()),scope);
      await reopened.locator('main .year-crest').click();
      assert.deepEqual(await reopened.evaluate(()=>vaultState.pins),initial.slice(1));
      await leaveReport(page);
    });
    console.log('Year and mode selection, privacy, language, reading length, standalone navigation and responsive builder passed.');
  }finally{
    await browser.close();
    if(dirname(root)===temp&&root.startsWith(resolve(temp,'report-builder-')))fs.rmSync(root,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
