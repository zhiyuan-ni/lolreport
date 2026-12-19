// ARAM-158. Use local Chrome, Playwright and a generated report.
// node tests/annual/check_chronicle.cjs <report.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspect(page, file, lang, width) {
  const click = (selector) => page.locator(selector).first().click();
  const press = (key) => page.keyboard.press(key);
  const tab = (section) => click(`[data-chronicle-tab="${section}"]`);
  const current = () => page.evaluate(() => [chronicleTab, chronicleEvent.anchor.date,
    chronicleEvent.anchor.c, chronicleEvent.kind, chronicleEvent.rows.length]);
  await page.setViewportSize({ width, height: 844 });
  await page.goto(pathToFileURL(file).href + '#mode=all&page=overview&masked=1&lang=' + lang);
  const entry = '.year-range [data-chronicle]';
  await click(entry);
  assert.equal(await page.locator('.chronicle-plot button').count(), 12);
  assert.equal(await page.locator('#chronicle .number-roll').count(), 0);
  assert.equal(await page.locator('.chronicle-list [aria-current]').count(), 1);
  const snapshot = await page.evaluate(() => {
    const { periods, active, annual } = chronicleData;
    const valid = (event) => event.rows.includes(event.anchor) && event.rows.every((g) => games.includes(g));
    if (!active.every((p) => p.events.concat(p.dates).every((e) => valid(e) &&
        e.rows.every((g) => monthOf(g) === p.index)))) throw Error('Month mismatch');
    if (!annual.events.every(valid)) throw Error('Year mismatch');
    if (active.some((p) => !annual.events.some((e) => monthOf(e.anchor) === p.index))) throw Error('Unreachable month');
    if (data.Anonymous && (chronicle.querySelector('[data-rigs]') || chronicle.querySelector('.chronicle-stamp time')))
      throw Error('Private controls or exact time in the anonymous copy');
    const describe = ({ anchor, kind, rows, also }) => [anchor.date, anchor.c, kind, rows.length, also.map((e) => e.kind)];
    return [periods.map((p) => p.rows.length), active.map((p) => p.events.map(describe)), annual.events.map(describe)];
  });
  const start = await current();
  assert.equal(start[3], 'first');
  const played = snapshot[0].filter(Boolean).length;
  assert.equal(await page.locator('.chronicle-plot button:enabled').count(), played);
  if (played > 1) {
    await press('ArrowRight');
    assert.notEqual((await current())[1], start[1]);
    await press('ArrowLeft');
    assert.deepEqual(await current(), start);
  }
  if (await page.locator('[data-chronicle-play]').count()) {
    await click('[data-chronicle-play]');
    assert.ok(await page.evaluate(() => !!chronicleTimer));
  }
  await tab('days');
  assert.ok(await page.evaluate(() => !chronicleTimer));
  assert.equal(await page.locator('.chronicle-calendar button').count(),
    await page.evaluate(() => chronicleData.active[0].dates.length));
  await click('.chronicle-calendar button[data-milestone]');
  const day = await current();
  assert.ok(await page.evaluate(() => chronicleEvent.rows.every((g) => g.date === chronicleEvent.anchor.date)));
  await click('[data-chronicle-milestone]');
  assert.equal((await current())[0], 'year');
  assert.equal((await current())[1], day[1]);
  await press('End');
  assert.ok(await page.evaluate(() => chronicleEvent === chronicleData.annual.events.at(-1)));
  const last = await current();
  await click('[data-chronicle-evidence]');
  assert.ok(await page.evaluate(() => popup.open && trail[0].list === chronicleEvent.rows));
  await click('#detail .match-pick');
  assert.ok(await page.evaluate(() => trail[1].list.every((g) => trail[0].list.includes(g))));
  await click('#detail .back');
  await press('Escape');
  assert.deepEqual(await current(), last);
  await click('.chronicle-actions [data-memoir]');
  assert.equal(await page.evaluate(() => memoirCurrent.id), last[2]);
  await press('Escape');
  assert.deepEqual(await current(), last);
  await click('[data-chronicle-history]');
  assert.ok(await page.evaluate(() => trail[0].list === games));
  await press('Escape');
  await press('Escape');
  await page.waitForFunction(() => !chronicle.open && !chronicle.children.length && !chronicleTimer && !chronicleData);
  assert.ok(await page.locator(entry).isVisible());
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
    console.log('Offline annual timeline checks passed in both languages.');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
