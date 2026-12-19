// ARAM-212. Run with local Chrome and Playwright against an offline report.
// node tests/annual/check_dashboard.cjs <report.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspect(page, file, lang, width) {
  const click = selector => page.locator(selector).first().click();
  const exists = async selector => (await page.locator(selector).count()) > 0;
  const tab = key => click(`#data-nav [data-page="${key}"]`);
  const field = (key, value) => page.locator(`[data-board-field="${key}"]`).selectOption(String(value));
  const indices = () => page.evaluate(() => dataBoard.rows.map(g => games.indexOf(g)));
  const evidence = () => page.evaluate(() => trail.at(-1).list.map(g => games.indexOf(g)));
  const close = async () => {
    await click('#detail .close');
    await page.waitForFunction(() => !popup.open && !trail.length);
  };
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await page.setViewportSize({ width, height: 844 });
  await page.goto(pathToFileURL(file).href + '#mode=all&page=home&masked=1&lang=' + lang);
  await page.waitForSelector('.board-head');
  const source = await page.evaluate(() => games.map(g => ({
    month: monthOf(g), day: g.date, band: Math.floor(g.hour / 2), c: g.c, q: g.q, a: g.a, i: g.i,
    result: g.s?.won, damage: g.s?.damage, scored: !!score(g),
  })));
  const expected = fn => source.flatMap((g, i) => fn(g, i) ? [i] : []);
  assert.ok(await fit());
  assert.deepEqual(await indices(), expected(() => true));
  assert.equal(await page.locator('.board-plot button').count(), 12);
  assert.ok(await page.evaluate(() => !data.Anonymous || !main.querySelector('canvas.champion-canvas')));
  if (await exists('[data-board-stat=kda]')) {
    await click('[data-board-stat=kda]');
    assert.deepEqual(await evidence(), expected(g => g.scored));
    await close();
  }
  if (source.length > 5) {
    await click('[data-more-rows=board]');
    assert.equal(await page.locator('.board-log .record').count(), Math.min(30, source.length));
    await page.locator('[data-board-sort]').selectOption('old');
    assert.equal(+await page.locator('.board-log .match-pick').first().getAttribute('data-id'), source.at(-1).c);
    await click('[data-board-match]');
    assert.ok(await exists('.analysis-single'));
    assert.equal(await page.evaluate(() => games.indexOf(analysisState.sample.rows[0])), source.length - 1);
    assert.ok(!await exists('[data-analysis-tab=growth]'));
    await click('[data-analysis-close]');
    if (source.some(g => g.damage != null)) {
      await page.locator('[data-board-sort]').selectOption('damage');
      const best = source.reduce((a, b) => (a.damage ?? -1) >= (b.damage ?? -1) ? a : b);
      assert.equal(+await page.locator('.board-log .match-pick').first().getAttribute('data-id'), best.c);
    }
  }
  for (const key of ['rate','kda','matches']) {
    if (await exists(`[data-board-metric="${key}"]`)) await click(`[data-board-metric="${key}"]`);
  }
  const month = +await page.locator('.board-plot').getAttribute('data-peak');
  const monthly = expected(g => g.month === month);
  const mark = page.locator(`[data-board-bin="${month}"]`);
  await mark.focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await indices(), monthly);
  assert.ok(await page.evaluate(() => data.Anonymous || $('#foot').textContent.endsWith(count(dataBoard.rows.length))));
  assert.ok(await page.locator('.board-plot button').count() <= 5);
  const slice = +await page.locator('.board-plot').getAttribute('data-peak');
  await click(`[data-board-bin="${slice}"]`);
  assert.deepEqual(await evidence(), monthly.filter(i => Math.floor((+source[i].day.slice(8) - 1) / 7) === slice));
  await close();

  await tab('c');
  assert.ok(await fit());
  const hero = +await page.locator('#results .rank').first().getAttribute('data-id');
  const subset = monthly.filter(i => source[i].c === hero);
  await click('#results .rank');
  assert.deepEqual(await evidence(), subset);
  if (await exists('#detail [data-outcome=win]')) await click('#detail [data-outcome=win]');
  if (await exists('#detail .chip')) {
    const tally = Number(await page.locator('#detail .chip b').first().textContent().then(n => n.replaceAll(',', '')));
    await click('#detail .chip');
    assert.equal((await evidence()).length, tally);
    await click('#detail .back');
  }
  if (await exists('#detail .slot')) {
    const [key, id, result] = await page.evaluate(() => {
      const pick = popup.querySelector('.slot');
      return [pick.dataset.key, +pick.dataset.id, trail[0].filter];
    });
    await click('#detail .slot');
    assert.deepEqual(await evidence(), subset.filter(i => (result !== 'win' || source[i].result === 1) && source[i][key].includes(id)));
    await click('#detail .back');
    assert.deepEqual(await evidence(), subset);
  }
  await close();
  await click('#results .board-filter-pick');
  assert.deepEqual(await indices(), subset);
  for (const key of ['i','a']) {
    if (!await exists(`#data-nav [data-page="${key}"]`) || !subset.some(i => source[i][key].length)) continue;
    await tab(key);
    const id = +await page.locator('#results .board-filter-pick').first().getAttribute('data-id');
    await click('#results .board-filter-pick');
    assert.deepEqual(await indices(), subset.filter(i => source[i][key].includes(id)));
    await click('.board-pins button');
    assert.deepEqual(await indices(), subset);
  }
  await tab('time');
  assert.ok(await fit());
  const day = await page.locator('.calendar-grid [data-day]').first().getAttribute('data-day');
  await click('.calendar-grid [data-day]');
  assert.deepEqual(await evidence(), subset.filter(i => source[i].day === day));
  await close();
  const band = +await page.locator('[data-band]:enabled').first().getAttribute('data-band');
  await click('[data-band]:enabled');
  assert.deepEqual(await evidence(), subset.filter(i => source[i].band === band));
  await close();
  await tab('home');
  await click('.analysis-preview');
  for (const pane of ['curve', 'heroes', 'time', 'growth']) {
    if (!await exists(`[data-analysis-tab="${pane}"]`)) continue;
    await click(`[data-analysis-tab="${pane}"]`);
    assert.deepEqual(await page.evaluate(() => analysisState.scope.map(g => games.indexOf(g))), subset);
    await click('[data-analysis-show=sample]');
    const sample = await evidence();
    assert.ok(sample.length && sample.every(i => subset.includes(i)));
    await close();
  }
  await click('[data-analysis-close]');
  await click('#nav [data-page=overview]');
  assert.equal(await page.evaluate(() => games.length), source.length);
  await click('#nav [data-page=home]');
  await click('header [data-lang]:visible');
  assert.deepEqual(await indices(), subset);
  const missing = Array.from({ length: 12 }, (_, i) => i).find(m => !source.some(g => g.month === m && g.c === hero));
  if (missing != null) {
    await field('period', 'month-' + missing);
    assert.ok(await exists('.board-empty') && !await exists('.board-log'));
    assert.deepEqual(await indices(), []);
  }
  await click('[data-board-reset]');
  assert.deepEqual(await indices(), expected(() => true));
  if (source.length > 20) {
    await field('period', 'last-20');
    const g = source[0];
    if (await exists('[data-board-field=queue]')) await field('queue', 'q' + g.q);
    const byResult = await exists('[data-board-field=result]');
    if (byResult) await field('result', g.result == null ? 'unknown' : g.result ? 'win' : 'loss');
    const recent = expected((row, i) => i < 20 && row.q === g.q && (!byResult || row.result === g.result));
    assert.deepEqual(await indices(), recent);
    await click('.board-actions [data-history]');
    assert.deepEqual(await evidence(), recent);
    await close();
    await click('[data-board-reset]');
  }
  assert.ok(await fit());
  await page.goto('about:blank');
  return [source.length, monthly, subset];
}

async function main() {
  const [, , file, anonymous] = process.argv;
  if (!file) throw Error('Pass the path to a generated annual report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const errors = [];
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('External request'); });
    for (const [lang, width] of [['zh', 1366], ['en', 360]]) {
      const result = await inspect(page, file, lang, width);
      if (anonymous) assert.deepEqual(await inspect(page, anonymous, lang, width), result);
      assert.deepEqual(errors, []);
      console.log('Offline dashboard checks passed', lang, width, result[0], 'matches');
    }
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; });
