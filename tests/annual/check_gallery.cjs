// ARAM-164. Use local Chrome, Playwright and a generated report.
// node tests/annual/check_gallery.cjs <report.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspect(page, file, lang, width) {
  const click = (selector) => page.locator(selector).first().click();
  const press = (key) => page.keyboard.press(key);
  const shelf = '.year-range [data-gallery]';
  const position = () => page.evaluate(() => [galleryBook.kind, galleryPage, galleryIndex,
    galleryBook.scenes[galleryPage].rows[galleryIndex].c]);
  await page.setViewportSize({ width, height: 844 });
  await page.goto(pathToFileURL(file).href + '#mode=all&page=overview&masked=1&lang=' + lang);
  await click(shelf);
  const snapshot = await page.evaluate(() => {
    const index = new Map(games.map((g, i) => [g, i]));
    const books = galleryBooks.map(({ kind, group, title, scenes }) => {
      if (!scenes.length || scenes.some(({ rows }) => !rows.length || rows.some((g) => !index.has(g))))
        throw Error('A memory has no evidence in this mode');
      return { kind, group, title, scenes: scenes.map(({ rows, line }) => [line, rows.map((g) => index.get(g))]) };
    });
    if (!books.length || books.length !== gallery.querySelectorAll('[data-gallery-open]').length)
      throw Error('Missing cover');
    return books;
  });
  const sequence = snapshot.find((b) => b.scenes[0][1].length > 1) || snapshot[0];
  const filter = '[data-gallery-filter="' + sequence.group + '"]';
  if (await page.locator(filter).count()) {
    await click(filter);
    assert.ok(await page.evaluate(() => gallery.querySelectorAll('[data-gallery-open]').length ===
      galleryBooks.filter((b) => b.group === galleryFilter).length));
  }
  if (await page.locator('[data-gallery-random]').count()) {
    await click('[data-gallery-random]');
    assert.equal(await page.evaluate(() => galleryBook.group), sequence.group);
    await click('[data-gallery-back]');
  }
  const cover = '[data-gallery-open="' + sequence.kind + '"]';
  await click(cover);
  assert.equal(await page.locator('.gallery-copy h2').innerText(), sequence.title);
  const start = await position();
  const length = sequence.scenes[0][1].length;
  if (length > 1) {
    await press('Home');
    assert.equal((await position())[2], length - 1);
    await press('End');
    assert.deepEqual(await position(), start);
    if (width <= 540) {
      await page.evaluate(() => { gallery.querySelector('.gallery-frames').scrollLeft = 0; });
      await page.waitForFunction((i) => galleryIndex === i, length - 1);
      await press('End');
    }
    await press('ArrowLeft');
    assert.equal((await position())[2], 1);
    await click('[data-gallery-step="-1"]');
    assert.deepEqual(await position(), start);
    await click('[data-gallery-record=all]');
    assert.ok(await page.evaluate(() => popup.open && trail[0].list === galleryBook.scenes[galleryPage].rows));
    await click('#detail .match-pick');
    assert.ok(await page.evaluate(() => trail[1].list.every((g) => trail[0].list.includes(g))));
    await click('#detail .back');
    await press('Escape');
  }
  await click('[data-gallery-record=one]');
  assert.ok(await page.evaluate(() => trail[0].list.length === 1 &&
    trail[0].list[0] === galleryBook.scenes[galleryPage].rows[galleryIndex]));
  await press('Escape');
  await click('.gallery-game [data-memoir]');
  assert.equal(await page.evaluate(() => memoirCurrent.id), start[3]);
  await press('Escape');
  assert.deepEqual(await position(), start);
  assert.ok(await page.evaluate(() => !data.Anonymous || (!gallery.querySelector('[data-rigs]') &&
    gallery.querySelector('.gallery-when').textContent.includes(':xx'))));
  await press('Escape');
  assert.ok(await page.locator(cover).evaluate((b) => document.activeElement === b));
  if (await page.locator('[data-gallery-filter=all]').count()) await click('[data-gallery-filter=all]');
  const choices = snapshot.find((b) => b.scenes.length > 1);
  if (choices) {
    await click('[data-gallery-open="' + choices.kind + '"]');
    await page.locator('[data-gallery-scene]').selectOption('1');
    assert.deepEqual((await position()).slice(0, 3), [choices.kind, 1, 0]);
    await click('[data-gallery-back]');
  }
  await press('Escape');
  await page.waitForFunction(() => !gallery.open && !gallery.children.length && !galleryBooks.length);
  assert.ok(await page.locator(shelf).isVisible());
  await click('header [data-page=home]');
  await click('.recent [data-gallery]');
  assert.equal(await page.locator('#gallery [data-gallery-open]').count(), snapshot.length);
  await click('[data-gallery-close]');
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
    console.log('Offline match memory checks passed in both languages.');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
