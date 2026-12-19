// ARAM-188. Open generated files directly in local Chrome.
// node tests/annual/check_lobby.cjs <private.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspect(browser, file, lang, width) {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport: { width, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
  const click = (q) => page.locator(q).first().click();
  const close = async () => {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  };
  const entry = pathToFileURL(file).href;
  await page.goto(entry + '#page=overview&masked=1&lang=' + lang);
  await page.waitForSelector('.lobby-directory');
  const facts = await page.evaluate(() => {
    if (data.Anonymous && document.querySelector('main [data-compare], [data-years], header [data-rigs]'))
      throw Error('Private control in shared report');
    return [lobbyFacts().world.Key, games.length, [...document.querySelectorAll('.year-stats dd')].map((e) => e.innerText),
      [...document.querySelectorAll('[data-subject]')].map((e) => e.dataset.subject)];
  });
  assert.equal(await page.locator('.year-stage').getAttribute('data-world'), facts[0]);
  assert.deepEqual(await page.locator('.lobby-wing').evaluateAll((els) => els.map((e) => e.dataset.wing)),
    ['journey', 'memories', 'honors', 'data']);
  for (const w of [320, 390, 721, 960, 1121, 1366, width]) {
    await page.setViewportSize({ width: w, height: 844 });
    const layout = await page.evaluate(async () => {
      await document.fonts.ready;
      const elements = [...document.querySelectorAll('.year-intro, .lobby-wing, .lobby-links button, .year-totals, .year-portraits')];
      return [document.documentElement.scrollWidth <= innerWidth + 1,
        elements.filter((el) => el.scrollWidth > el.clientWidth + 3).map((el) => el.className || el.tagName)];
    });
    assert.deepEqual(layout, [true, []], 'Overflow at ' + w + 'px ' + JSON.stringify(layout));
  }
  await click('[data-prologue]');
  assert.ok(await page.evaluate(() => {
    const ids = [...document.querySelectorAll('.horizon [id]')].map((el) => el.id);
    return prologue.open && ids.length > 10 && new Set(ids).size === ids.length;
  }));
  await close();
  const expected = await page.evaluate(() => lobbyItems.map((o) => o.key));
  for (let i = 0; i < expected.length; i++) {
    if (expected.length > 1) await click(`[data-lobby-pick="${i}"]`);
    assert.equal(await page.evaluate(() => lobbyItems[lobbyIndex].key), expected[i]);
    await click('.lobby-find');
    const target = await page.evaluate(() => {
      const current = lobbyItems[lobbyIndex];
      if (current.action) {
        if (current.key === 'years') return comparePanel.open && current.caption.length > 0;
        if (current.key === 'growth') return analysisPanel.open && analysisState.tab === 'growth';
        return guide.open;
      }
      return popup.open && trail[0].list === current.rows;
    });
    assert.ok(target, 'Missing evidence for ' + expected[i]);
    if (await page.locator('#detail[open] .match-pick').count()) {
      await click('#detail .match-pick');
      assert.ok(await page.evaluate(() => trail[1].list.every((g) => trail[0].list.includes(g))));
      await click('#detail .back');
    }
    await close();
    assert.equal(await page.evaluate(() => lobbyIndex), i);
  }
  const cover = page.locator('.year-cover');
  const other = page.locator('[data-subject][aria-pressed=false]').first();
  if (await other.count()) {
    const id = await other.getAttribute('data-subject');
    await other.click();
    assert.equal(await page.locator('.year-pick').getAttribute('data-memoir'), id);
    assert.equal(await page.locator('.year-cover [data-preview-hero]').getAttribute('data-preview-hero'), id);
    assert.equal(await page.locator('.lobby-directory [data-memoir]').getAttribute('data-memoir'), id);
    assert.equal(await page.locator('[data-wing=memories] .lobby-banner').getAttribute('data-art'),
      await cover.getAttribute('data-art'));
    if (await page.evaluate(() => !!idleFile(coverChoice))) {
      await page.waitForSelector(`.year-cover[data-live="${id}"] canvas[data-clip]`);
      assert.equal(await page.locator('.year-backdrop canvas').count(), 1);
    }
    await click('.year-pick');
    assert.equal(await page.evaluate(() => String(memoirCurrent.id)), id);
    await close();
  }
  await click('[data-wing=honors] [data-vault=records]');
  assert.ok(await page.evaluate(() => vault.open && vaultState.tab === 'records'));
  await close();
  if (await page.locator('[data-wing=memories] [data-memories]').count()) {
    await click('[data-wing=memories] [data-memories]');
    await page.waitForSelector('#guide[open] .memory-book');
    await close();
  }
  await click('[data-wing=data] [data-analysis]');
  await page.waitForSelector('#analysis[open]');
  await close();
  await click('[data-wing=journey] [data-ceremony]');
  await page.waitForSelector('#ceremony[open]');
  await close();
  for (const edition of ['highlights', 'full']) {
    await click(`main [data-edition="${edition}"]`);
    assert.ok(await page.evaluate((edition) => page === 'story' && storyEdition === edition && deck.length === storySizes[edition], edition));
    await click('#story [data-page=overview]');
  }
  const mode = await page.evaluate(() => modeList.find((m) => m.Key !== view.Key)?.Key);
  if (mode) {
    await click('header [data-modes]');
    await click(`#guide [data-mode="${mode}"]`);
    await page.waitForSelector(`html[data-theme="${mode}"] .year-stage[data-world="${mode}"]`);
    assert.ok(await page.evaluate(() => lobbyItems.every((item) =>
      !item.rows || item.rows.every((g) => queueOf(g).Mode === view.Key))));
  }
  await page.close();
  assert.deepEqual(errors, []);
  return facts;
}

async function main() {
  const [, , file, anonymous] = process.argv;
  if (!file) throw Error('Pass the path to a generated report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [lang, width] of [['zh', 1366], ['en', 360]]) {
      const first = await inspect(browser, file, lang, width);
      if (anonymous) assert.deepEqual(await inspect(browser, anonymous, lang, width), first);
    }
    console.log('Offline lobby, hero selection, recommendations, evidence, chapters and responsive layout passed.');
  } finally { await browser.close(); }
}

main().catch((e) => { console.error(e.stack); process.exitCode = 1; });
