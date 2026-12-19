// ARAM-170. Use local Chrome, Playwright and a generated report.
// node tests/annual/check_analysis.cjs <report.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspect(page, file, lang, width) {
  const click = (selector) => page.locator(selector).first().click();
  const press = (key) => page.keyboard.press(key);
  const shelf = '.year-range [data-analysis]';
  const tab = (name) => click(`[data-analysis-tab="${name}"]`);
  const choose = (key, value) => page.locator(`[data-analysis-field="${key}"]`).selectOption(String(value));
  const position = () => page.evaluate(() => [analysisState.tab, analysisState.key, analysisState.index,
    analysisState.sample.rows.map((g) => games.indexOf(g))]);
  const evidence = async () => {
    const current = await position();
    await click('[data-analysis-show=sample]');
    assert.ok(await page.evaluate(() => popup.open && trail[0].list === analysisState.sample.rows));
    await click('#detail .match-pick');
    assert.ok(await page.evaluate(() => trail[1].list.every((g) => trail[0].list.includes(g))));
    await click('#detail .back');
    await press('Escape');
    assert.deepEqual(await position(), current);
  };
  await page.setViewportSize({ width, height: 844 });
  await page.goto(pathToFileURL(file).href + '#mode=all&page=overview&masked=1&lang=' + lang);
  await click(shelf);
  const snapshot = await page.evaluate(() => {
    const ids = new Map(games.map((g, i) => [g, i]));
    const identify = (sample) => [sample.value, sample.rows.map((g) => {
      if (!ids.has(g)) throw Error('Match outside source mode');
      return ids.get(g);
    })];
    if (data.Anonymous && (analysisPanel.querySelector('[data-rigs]') ||
        !analysisPanel.querySelector('.analysis-info p').textContent.includes(':xx')))
      throw Error('Private controls or time visible');
    const growth = analysisGrowth(games);
    return {
      series: analysisKeys(games).map((key) => {
        const s = analysisSeries(games, key);
        return [key, s.size, s.points, identify(s)];
      }),
      champions: analysisHeroes('damage').map((r) => [r.id, r.spread, identify(r)]),
      times: [true, false].map((w) => analysisPeriods(games, 'won', w).map(identify)),
      growth: growth?.measures.map((m) => [m.key, m.delta, identify(m.first), identify(m.last)]),
    };
  });
  const start = await position();
  if (await page.locator('[data-analysis-show=previous]').count()) {
    await click('[data-analysis-show=previous]');
    assert.ok(await page.evaluate(() => {
      const earlier = trail[0].list;
      const current = analysisState.sample.rows;
      return earlier.length === current.length && earlier.every((g) => !current.includes(g)) &&
        games.indexOf(earlier[0]) > games.indexOf(current.at(-1));
    }));
    await press('Escape');
    assert.deepEqual(await position(), start);
  }
  if (start[2] > 0) {
    await press('Home');
    assert.equal((await position())[2], 0);
    await press('ArrowRight');
    assert.equal((await position())[2], 1);
    await press('End');
    assert.deepEqual(await position(), start);
    const input = page.locator('[data-analysis-range]');
    const box = await input.boundingBox();
    await input.click({ position: { x: box.width * .25, y: box.height / 2 } });
    assert.ok(Math.abs((await position())[2] - start[2] / 4) <= Math.max(1, start[2] * .06));
    await click('[data-analysis-jump]');
    assert.ok(await page.evaluate(() => analysisState.index === analysisState.series.low ||
      analysisState.index === analysisState.series.points.length - 1));
  }
  await evidence();
  if (snapshot.series.some(([k]) => k === 'damage')) {
    await choose('key', 'damage');
    assert.equal((await position())[1], 'damage');
    if (await page.locator('[data-analysis-size="10"]').count()) {
      await click('[data-analysis-size="10"]');
      assert.equal((await position())[3].length, 10);
    }
    await evidence();
    if (await page.locator('[data-analysis-show=annual]').count()) {
      await click('[data-analysis-show=annual]');
      assert.ok(await page.evaluate(() => trail[0].list === analysisState.series.rows));
      await press('Escape');
    }
  }
  await tab('heroes');
  if (await page.locator('[data-analysis-field=order]').count()) await choose('order', 'matches');
  if (await page.locator('[data-analysis-field=minimum] option[value="5"]').count()) await choose('minimum', 5);
  await click('.analysis-cols[data-analysis-row]');
  const id = await page.evaluate(() => analysisState.sample.id);
  await click('.analysis-focus');
  assert.equal(await page.evaluate(() => memoirCurrent.id), id);
  await press('Escape');
  await click('[data-analysis-track]');
  assert.ok(await page.evaluate((id) => analysisState.series.rows.every((g) => g.c === id), id));
  await tab('time');
  assert.equal(await page.locator('.analysis-bars button').count(), 6);
  await click('[data-analysis-period="1"]');
  assert.equal(await page.locator('.analysis-bars button').count(), 7);
  await click('.analysis-bars button:enabled');
  await evidence();
  if (snapshot.growth) {
    await tab('growth');
    if (await page.locator('[data-analysis-field=split] option[value="10"]').count()) await choose('split', 10);
    for (const side of ['first', 'last']) {
      await click(`[data-analysis-side="${side}"]`);
      assert.ok(await page.evaluate((side) => {
        const s = analysisState;
        return s.sample === s.growth.measures[s.index][side];
      }, side));
      await evidence();
    }
  }
  await press('Escape');
  await page.waitForFunction(() => !analysisPanel.open && !analysisPanel.children.length && !analysisState);
  assert.ok(await page.locator(shelf).evaluate((b) => document.activeElement === b));
  await click('header [data-page=home]');
  await click('.analysis-preview');
  if (await page.locator('#analysis [data-modes]').count()) {
    await tab('time');
    const mode = await page.evaluate(() => modeList.find((m) => m.Key !== view.Key).Key);
    await click('#analysis [data-modes]');
    await click(`#guide [data-mode="${mode}"]`);
    await page.waitForSelector(`html[data-theme="${mode}"] #analysis[open] [data-view=time]`);
    assert.ok(await page.evaluate(() => analysisState.periods.every((p) => p.rows.every((g) =>
      queueOf(g).Mode === view.Key))));
  }
  await click('[data-analysis-close]');
  await page.goto('about:blank');
  return snapshot;
}

async function main() {
  const [, , file, anonymous] = process.argv;
  if (!file) throw Error('Pass the path to a generated annual report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const errors = [];
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
    for (const [lang, width] of [['zh', 1366], ['en', 360]]) {
      const expected = await inspect(page, file, lang, width);
      if (anonymous) assert.deepEqual(await inspect(page, anonymous, lang, width), expected);
    }
    assert.deepEqual(errors, []);
    console.log('Offline performance analysis checks passed in both languages.');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
