// ARAM-242. Check offline restarts with a disposable legacy archive.
// node tests/desktop/check_desktop.cjs <executable> [screenshot-directory]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { exercise,visit,reportFrame,leaveReport } = require('./check_welcome.cjs');
const { fixture } = require('./check_data.cjs');

async function main(){
  const [exe,shots]=process.argv.slice(2);
  if(shots)fs.mkdirSync(shots,{recursive:true});
  await exercise(exe,async(browser,base)=>{
    const root=resolve(base,'archive');
    const config=resolve(root,'LOLReport.settings.json');
    fixture(root);
    const shot=async(page,id)=>{if(shots)await page.screenshot({path:resolve(shots,id+'.png'),fullPage:true});};
    await visit(browser,exe,base,async({page,click})=>{
      const tab=name=>click('[data-tab="'+name+'"]');
      const set=(key,value)=>click('[data-setting="'+key+'"][data-value="'+value+'"]');
      assert.equal(await page.locator('.first-steps').count(),0);
      assert.equal(await page.locator('h1').innerText(),'Report center');
      assert.equal(await page.locator('.banner dd').first().innerText(),'1');
      assert.equal(await page.locator('link[rel=icon]').getAttribute('href'),'/favicon.ico');
      await page.keyboard.press('Control+,');
      await page.waitForSelector('#options[open]');
      assert.equal(await page.locator('[data-lang=en]').getAttribute('aria-pressed'),'true');
      await click('[data-model]');
      await set('Start','builder');
      await set('Check','manual');
      await shot(page,'general');
      await tab('reports');
      await set('Edition','full');
      await set('Privacy','anonymous');
      await set('ReportLanguage','zh');
      await shot(page,'reports');
      await tab('desktop');
      await set('Window','compact');
      await shot(page,'window');
      if(await page.locator('[data-fullscreen]').count()){
        await click('[data-fullscreen]');
        await page.waitForFunction(()=>!!document.fullscreenElement);
        await click('[data-fullscreen]');
        await page.waitForFunction(()=>!document.fullscreenElement);
      }
      const saved=JSON.parse(fs.readFileSync(config,'utf8'));
      assert.deepEqual(saved,{Language:'en',Stage:'art',Start:'builder',Check:'manual',
        Window:'compact',Edition:'full',Privacy:'anonymous',ReportLanguage:'zh'});
      for(const [width,height] of [[320,568],[390,760],[540,420],[741,700],[780,600],[1040,720],[1280,800]]){
        await page.setViewportSize({width,height});
        for(const id of ['general','reports','desktop','about']){
          await tab(id);
          const fit=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('#options,.settings-menu,.settings-page,.setting-row')].every(el=>el.scrollWidth<=el.clientWidth+1));
          assert.ok(fit,'Overflow at '+width+' on '+id);
          const accessible=await page.evaluate(()=>{
            const body=document.querySelector('.settings-page');
            body.scrollTop=body.scrollHeight;
            return body.getBoundingClientRect().bottom<=document.querySelector('#options footer').getBoundingClientRect().top+1;
          });
          assert.ok(accessible,'Hidden settings controls on '+id+' at '+height);
          if(width===390&&id==='reports')await shot(page,'reports-small');
        }
      }
      await shot(page,'about');
      await click('#options [data-action=sample]');
      await reportFrame(page);
      await leaveReport(page);
      await page.waitForSelector('#options[open] [data-action=sample]');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#options[open]').count(),0);
      await click('nav [data-section=home]');
      const before=await page.evaluate(()=>[section,selected,year]);
      await click('.banner [data-action=open]');
      const frame=await reportFrame(page);
      assert.deepEqual(await frame.evaluate(()=>[data.Year,lang,!!data.Anonymous]),[2026,'zh',false]);
      await shot(page,'reader');
      await frame.locator('main [data-poster=hero]').click();
      await frame.locator('[data-share-info]').click();
      const [download]=await Promise.all([page.waitForEvent('download'),frame.locator('#guide [data-share-save]').click()]);
      assert.equal(download.suggestedFilename(),'LOLReport-2026-anonymous.html');
      const copy=fs.readFileSync(await download.path(),'utf8');
      assert.ok(copy.includes('"Anonymous":true')&&copy.includes("connect-src 'none'"));
      assert.doesNotMatch(copy,/id="share-frame"|"IdleLibrary":|"Region":|127\.0\.0\.1:\d+/);
      await page.keyboard.press('Escape');
      await frame.waitForSelector('#guide[open]',{state:'detached'});
      assert.equal(await page.locator('#reader[open]').count(),1);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#reader iframe',{state:'detached',timeout:3000});
      assert.deepEqual(await page.evaluate(()=>[section,selected,year]),before);
      assert.ok(await page.locator('[data-locate]').isVisible());
      const year=fs.readdirSync(resolve(root,'reports')).at(0);
      const html=fs.readFileSync(resolve(root,'reports',year,'LOLReport-2026-offline.html'),'utf8');
      assert.ok(html.includes('"Language":"zh"')&&html.includes('id="share-frame"'));
    });
    await visit(browser,exe,base,async({page,click})=>{
      assert.equal(await page.locator('h1').innerText(),'Build report');
      assert.deepEqual(await page.evaluate(()=>[lang,useStage,section,builderDraft.Edition,builderDraft.Privacy,builderDraft.Language,state.Detection]),
        ['en',false,'builder','full','anonymous','zh','offline']);
      await click('[data-options]:visible');
      await click('[data-lang=zh]');
    });
    await visit(browser,exe,base,async({page,click})=>{
      assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
      await click('[data-options]:visible');
      await click('[data-defaults]');
      assert.ok(await page.evaluate(()=>lang==='en'&&useStage&&prefs.Check==='startup'&&prefs.Window==='standard'));
      await page.route('**/settings',r=>r.fulfill({status:500}));
      await click('[data-lang=zh]');
      assert.equal(await page.locator('#options .save-error').count(),1);
      assert.equal(JSON.parse(fs.readFileSync(config,'utf8')).Language,'en');
      await click('[data-close]');
      await click('nav [data-section=home]');
      await click('.builder-shortcut');
      assert.ok(await page.evaluate(()=>builderDraft.Edition==='highlights'&&builderDraft.Privacy==='private'&&builderDraft.Language==='en'));
    });
    console.log('Branding, window controls, settings, archive compatibility and restarts passed.');
  });
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
