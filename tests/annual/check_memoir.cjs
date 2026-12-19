// ARAM-151 and ARAM-152. Run with local Chrome and Playwright installed.
// node tests/annual/check_memoir.cjs <report.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { readFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');

async function inspect(page, file, lang, width) {
  const click = (selector) => page.locator(selector).first().click();
  const press = (key) => page.keyboard.press(key);
  await page.setViewportSize({ width, height: 844 });
  await page.goto(pathToFileURL(file).href + '#mode=all&page=overview&masked=1&lang=' + lang);
  const entry = '.year-range [data-memoir]';
  await page.waitForSelector(entry);
  const pick = Number(await page.locator(entry).getAttribute('data-memoir'));
  await click(entry);
  const current = () => page.evaluate(() => memoirCurrent.id);
  assert.equal(await current(), pick);
  if (await page.evaluate(() => !!data.Anonymous)) {
    assert.ok(await page.evaluate(() => !data.IdleLibrary && hiddenNames));
    assert.equal(await page.locator('#memoir [data-rigs]').count(), 0);
  }
  if (await page.locator('.memoir-rail').count()) {
    await press('ArrowRight');
    assert.notEqual(await current(), pick);
    await click('[data-memoir-index]');
    await page.locator('.memoir-find input').fill(String(pick));
    await click(`.memoir-roster [data-memoir-pick="${pick}"]`);
    assert.equal(await current(), pick);
  }
  for (const tab of await page.evaluate(() => memoirTabs(memoirCurrent).map(([id]) => id))) {
    await click(`.memoir-tabs [data-memoir-tab="${tab}"]`);
    assert.ok(await page.evaluate(() => {
      const area = memoir.querySelector('.memoir-page');
      return area.scrollWidth <= area.clientWidth + 1 &&
        memoirLinks.every(({ rows }) => rows.length && rows.every((g) => games.includes(g) && g.c === memoirCurrent.id));
    }));
    if (tab === 'card') continue;
    const evidence = { profile: '.memoir-log', highlights: '.memoir-peaks button',
      play: '.memoir-breakdown button', timeline: '.memoir-dates button' }[tab];
    const expected = await page.locator(evidence).first().evaluate((el) => memoirLinks[el.dataset.memoirGames].rows.length);
    await click(evidence);
    assert.equal(await page.locator('#memoir-extra article').count(), Math.min(expected, 12));
    if (expected > 12) {
      await click('#memoir-extra .social-more');
      assert.equal(await page.locator('#memoir-extra article').count(), Math.min(expected, 24));
    }
    await press('Escape');
    assert.ok(await page.locator('#memoir').isVisible());
  }
  const hashes = [];
  for (const side of ['front', 'back']) {
    if (side === 'back') await click('[data-card-flip]');
    const [download] = await Promise.all([page.waitForEvent('download'), click('[data-card-save]')]);
    assert.ok(download.suggestedFilename().endsWith(`-${side}-${lang}.png`));
    const bytes = await readFile(await download.path());
    assert.equal(bytes.readUInt32BE(16), 1080);
    assert.equal(bytes.readUInt32BE(20), 1600);
    hashes.push(createHash('sha256').update(bytes).digest('hex'));
    await download.delete();
  }
  assert.notEqual(hashes[0], hashes[1]);
  await press('Escape');
  await page.waitForFunction(() => !memoir.open && !memoir.children.length && !memoirExtra.open);
  assert.ok(await page.locator(entry).isVisible());
  await page.goto('about:blank');
  return hashes;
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
    console.log('Offline memoir and card checks passed in both languages.');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
