// ARAM-176. Run demo_compare.cjs and build its report first.
// node tests/annual/check_compare.cjs <demo-folder> [single-year-report.html]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspect(page, dir, lang, width) {
  const local = (file) => pathToFileURL(path.resolve(dir, file)).href;
  const click = (selector) => page.locator(selector).first().click();
  const esc = () => page.keyboard.press('Escape');
  const select = (name, value) => page.locator(`[data-compare-field="${name}"]`).selectOption(String(value));
  const tab = (name) => click(`[data-compare-tab="${name}"]`);
  const fit = () => page.evaluate(() => {
    for (const selector of ['.analysis-head', '.compare-scroll', '.compare-controls', '.compare-row', '.compare-year', '.compare-strip']) {
      for (const el of comparePanel.querySelectorAll(selector)) {
        if (el.scrollWidth > el.clientWidth + 2) throw Error('Horizontal overflow in ' + selector);
      }
    }
    if (/undefined|NaN|Infinity|Invalid Date/.test(comparePanel.innerText)) throw Error('Invalid comparison value');
  });
  const evidence = async (selector, year) => {
    await click(selector);
    await page.waitForSelector('#detail[open]');
    assert.equal(await page.evaluate(() => data.Year), year);
    assert.ok(await page.evaluate(() => lang === document.documentElement.lang.slice(0, 2) &&
      hiddenNames && comparePanel.open && trail[0].list.every((game) => games.includes(game))));
    await click('#detail .match-pick');
    assert.ok(await page.evaluate(() => trail[1].list.every((game) => trail[0].list.includes(game))));
    await click('#detail .back');
  };

  await page.setViewportSize({ width, height: 844 });
  await page.goto(local('Compare.html'));
  await page.waitForSelector('#compare[open]');
  assert.ok(await page.evaluate(() => data.Simulated && hiddenNames));
  await esc();
  await page.goto(local('LOLReport-2026.html') + '#page=overview&masked=1&lang=' + lang);
  await click('.edition-line [data-compare]');
  assert.deepEqual(await page.evaluate(() => compareState.years), [2025, 2026]);
  await fit();
  assert.deepEqual(await page.locator('.compare-archive [data-compare-open] b').allTextContents(), ['2023', '2025', '2026']);
  if (await page.locator('#compare [data-rigs]').count()) {
    await page.waitForSelector('.compare-lead[data-live="103"]');
    await click('[data-compare-focus="0"]');
    await page.waitForSelector('.compare-lead[data-live="126"]');
    assert.equal(await page.locator('#compare canvas').count(), 1);
    await click('#compare [data-rigs]');
    await page.waitForSelector('#compare canvas', { state: 'detached' });
    await click('#compare [data-rigs]');
  }
  await select('year0', 2023);
  assert.deepEqual(await page.evaluate(() => compareState.years), [2023, 2026]);
  await click('[data-compare-month="8"]');
  assert.equal(await page.evaluate(() => compareState.period), 8);
  await click('[data-compare-month="8"]');
  assert.equal(await page.evaluate(() => compareState.period), 0);
  await select('year0', 2025);
  await select('period', -7);
  await select('mode', 'arena');
  await tab('stats');
  await fit();
  assert.equal(await page.locator('#compare [data-ref=placement]').count(), 1);
  assert.equal(await page.locator('.compare-details [data-which="2025"]').count(), 0);
  assert.ok(await page.evaluate(() => [...comparePanel.querySelectorAll('.compare-row strong')].every((el) => el.textContent === '—')));
  await select('mode', 'all');
  await tab('heroes');
  await select('group', 'later');
  assert.equal(await page.locator('.compare-details [data-which="2025"]').count(), 0);
  await fit();
  await tab('habits');
  await fit();
  await evidence('[data-compare-row=mode][data-ref=ranked][data-which="2026"]', 2026);
  assert.ok(await page.evaluate(() => trail[0].list.every((g) => queueOf(g).Mode === 'ranked' && monthOf(g) < 7)));
  await esc();
  await tab('friends');
  await fit();
  assert.doesNotMatch(await page.locator('#compare').innerHTML(), /Marble|Mistral/);
  await click('#compare [data-privacy]');
  assert.equal((await page.locator('#compare').innerText()).match(/Marble · /g)?.length, 2);
  await click('#compare [data-privacy]');
  await select('group', 'both');
  const friend = '[data-compare-row=friend][data-which="2025"]';
  const ref = await page.locator(friend).first().getAttribute('data-ref');
  await evidence(friend, 2025);
  assert.ok(await page.evaluate((id) => {
    const expected = data.Games.filter((g) => monthOf(g) < 7 && g.r?.a.includes(data.ComparisonRefs[id]));
    return compareState.group === 'both' && compareState.tab === 'friends' && expected.length > 0 &&
      expected.length === trail[0].list.length && expected.every((g, i) => g === trail[0].list[i]);
  }, ref));
  await esc();
  await tab('stats');
  await select('mode', 'aram');
  for (const year of [2025, 2026]) {
    await evidence(`[data-ref=damage][data-which="${year}"]`, year);
    assert.ok(await page.evaluate(() => {
      const expected = games.filter((g) => monthOf(g) < 7 && analysisEligible(g, 'damage'));
      return compareState.mode === 'aram' && compareState.period === -7 && view.Key === 'aram' &&
        expected.length === trail[0].list.length && expected.every((g, i) => g === trail[0].list[i]);
    }));
    await esc();
  }
  await tab('summary');
  await click('.compare-archive [data-compare-open="2023"]');
  await page.waitForURL(/LOLReport-2023\.html/);
  await page.waitForSelector('.year-intro');
  assert.equal(await page.evaluate(() => data.Year), 2023);
  await click('[data-years]');
  await click('#guide [data-compare]');
  assert.deepEqual(await page.evaluate(() => compareState.years), [2023, 2025]);
  await click('[data-compare-close]');
  await page.waitForSelector('#compare .compare-body', { state: 'detached' });
  await click('header [data-page=home]');
  await click('main [data-compare]');
  await esc();

  // Check a real browser download. Its clean shell may contain the JS that
  // implements comparisons, but it cannot contain any cross-year payload.
  await page.goto(local('LOLReport-2026.html') + '#page=overview&lang=' + lang);
  const pending = page.waitForEvent('download');
  await click('main [data-share-save]');
  const item = await pending;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'LOLReport-compare-'));
  const file = path.join(scratch, 'anonymous.html');
  try {
    await item.saveAs(file);
    const html = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(html, /Mistral|Marble|Nimbus|Willow|assets-cache\//);
    await page.goto(local(file) + '#page=overview&compare=1&tab=friends');
    await page.waitForSelector('.year-intro');
    assert.ok(await page.evaluate(() => data.Anonymous && data.Simulated && !data.Years && !data.Comparison &&
      !data.ComparisonRefs && !data.IdleLibrary && !comparePanel.open && !compareLink() && data.Games.length === 393 &&
      data.Games.every((g) => g.date.startsWith('2026-') && !Object.hasOwn(g, 'minute'))));
    await page.goto('about:blank');
  } finally {
    fs.rmSync(file, { force: true });
    fs.rmdirSync(scratch);
  }
}

async function verifyAggregates(page, dir) {
  for (const year of [2023, 2025, 2026]) {
    await page.goto(pathToFileURL(path.resolve(dir, 'LOLReport-' + year + '.html')).href + '#page=overview&masked=1');
    await page.evaluate(() => {
      const modes = ['all', ...Object.keys(comparison.Modes)];
      for (const mode of modes) {
        for (const [period] of comparisonPeriods()) {
          const fact = comparisonTotals(data.Year, mode, period);
          const rows = data.Games.filter((g) => (mode === 'all' || queueOf(g).Mode === mode) &&
            (period === 0 || (period < 0 ? monthOf(g) < -period : monthOf(g) + 1 === period)));
          if (fact.Matches !== rows.length || fact.Days !== days(rows).length) throw Error('Bad period sample');
          for (const key of ['won', 'kda', 'damage', 'taken', 'kills', 'assists', 'gold', 'placement']) {
            const expected = key === 'placement' && mode !== 'arena' ? null : analysisSample(rows, key).value;
            if (comparisonValue(fact, key) !== expected) throw Error('Bad metric ' + key);
          }
          for (const [kind, group] of [['hero', 'Champions'], ['friend', 'Partners']]) {
            for (const [ref, result] of Object.entries(fact[group])) {
              const sample = comparisonGames({ mode, period }, kind, ref);
              if (sample.length !== result.Matches || comparisonRate(result) !== analysisSample(sample, 'won').value)
                throw Error('Bad roster evidence');
            }
          }
        }
      }
    });
  }
}

async function main() {
  const [, , dir, single] = process.argv;
  if (!dir) throw Error('Supply the generated demo directory');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const errors = [];
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
    await verifyAggregates(page, dir);
    for (const [lang, width] of [['zh', 1366], ['en', 320]]) await inspect(page, dir, lang, width);
    if (single) {
      await page.goto(pathToFileURL(single).href + '#page=overview&compare=1&masked=1');
      assert.ok(await page.evaluate(() => !data.Comparison && !comparePanel.open && !compareLink()));
    }
    assert.deepEqual(errors, []);
    console.log('Offline cross-year aggregates, navigation, evidence and anonymous export passed.');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.stack.slice(0, 650)); process.exitCode = 1; });
