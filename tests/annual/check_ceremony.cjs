// Run with Node.js, Playwright and local Chrome against a generated report.
// node tests/annual/check_ceremony.cjs <report.html>
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

async function inspect(page, url, lang, width) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(url + '#page=overview&masked=1&lang=' + lang);
  const click = (selector) => page.locator(selector).first().click();
  const press = (key) => page.keyboard.press(key);
  await click('main [data-ceremony]');
  const stage = page.locator('.ceremony-stage');
  const phase = () => stage.getAttribute('data-phase');
  const has = (selector) => stage.locator(selector).count();
  const play = stage.locator('[data-award-play]');
  assert.equal(await phase(), 'opening');
  assert.equal(await has('.marquee-frame'), 1);
  await play.click();
  assert.equal(await play.getAttribute('aria-pressed'), 'true');
  await press('ArrowRight');
  assert.equal(await play.getAttribute('aria-pressed'), 'false');
  let count = 0;
  while (await phase() !== 'honors') {
    if (await phase() === 'nominees') {
      assert.ok([2, 3].includes(await has('.nominee')));
      assert.equal(await has('.prize-stat,[data-evidence],canvas'), 0);
      assert.equal(await stage.getAttribute('data-art'), null);
      await click('.prize-next');
      assert.equal(await phase(), 'winner');
      await press('ArrowLeft');
      assert.equal(await phase(), 'nominees');
      await press('ArrowRight');
    }
    assert.equal(await phase(), 'winner');
    assert.ok(++count <= 5);
    // Scenery intentionally extends beyond the clipped stage on phones.
    assert.ok(await stage.evaluate((el) => [...el.querySelectorAll('button:not([hidden]),.prize-copy')].every((control) => {
      const box = control.getBoundingClientRect();
      return box.left >= -1 && box.right <= innerWidth + 1;
    })));
    assert.equal(await has('.number-roll'), 0);
    if (await has('[data-joint]')) {
      await click('[data-joint="-1"]');
      assert.ok(await page.evaluate(() => podiumPosition === presentations[awardSteps[awardPage].number - 1].tied - 1));
    }
    await click('[data-evidence]');
    await page.waitForSelector('#guide[open]');
    const tabs = page.locator('[data-candidate]');
    if (await tabs.count()) {
      assert.ok(await page.evaluate(() => {
        const picked = guide.querySelector('[data-candidate][aria-pressed=true]');
        return Number(picked.dataset.candidate) === podiumPosition;
      }));
      await tabs.last().click();
      assert.ok(await page.evaluate(() => {
        const item = presentations[awardSteps[awardPage].number - 1];
        const rows = awardChoices(item).at(-1).rows;
        return guide.querySelectorAll('.highlight-list article').length === Math.min(12, rows.length);
      }));
    }
    await press('Escape');
    assert.equal(await phase(), 'winner');
    await press('ArrowRight');
  }
  assert.ok(count > 0);
  assert.equal(await has('.prize-list button'), count);
  assert.ok(await play.isHidden());
  await click('.prize-list button');
  assert.equal(await phase(), 'winner');
  await press('End');
  await click('.prize-next');
  assert.equal(await phase(), 'opening');
  await play.click();
  await press('Escape');
  await page.waitForFunction(() => !ceremony.open && awardTimer === undefined && !ceremony.children.length);
  assert.ok(await page.locator('.year-intro').isVisible());
}

async function main() {
  const file = process.argv[2];
  if (!file) throw Error('Pass the path to a generated annual report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const errors = [];
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => { if (/^https?:/.test(request.url())) errors.push('External request'); });
    for (const [lang, width] of [['zh', 1366], ['en', 360]]) {
      await inspect(page, pathToFileURL(file).href, lang, width);
      await page.goto('about:blank');
    }
    assert.deepEqual(errors, []);
    console.log('Offline ceremony checks passed in both languages.');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
