// ARAM-194. Exercise a local pair of reports without a running client.
// node tests/annual/check_story.cjs <private.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspect(browser, file, lang, width) {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport: { width, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
  const click = (q) => page.locator(q).first().click();
  const press = (key) => page.keyboard.press(key);
  const position = () => page.evaluate(() => [storyEdition, deck[chapter].id]);
  const close = async () => {
    await press('Escape');
    await page.waitForSelector('#guide', { state: 'hidden' });
  };
  await page.goto(pathToFileURL(file).href + '#page=story&masked=1&lang=' + lang);
  await page.waitForSelector('#story[data-chapter=cover]');
  const info = await page.evaluate(() => {
    const { full, highlights, related } = storyEditions();
    return { full: full.map((s) => s.id), highlights: highlights.map((s) => s.id), related: [...related] };
  });
  assert.deepEqual(await position(), ['highlights', 'cover']);
  await click('#story .forward');
  await click('#story [data-memory]');
  await page.waitForSelector('#guide[open] .gamecard');
  await close();
  await click('#autoplay');
  await press('c');
  assert.equal(await page.getAttribute('#autoplay', 'aria-pressed'), 'false');
  for (const edition of ['full', 'highlights']) {
    await click(`#guide [data-edition="${edition}"]`);
    assert.deepEqual(await position(), [edition, 'letter']);
    const groups = await page.locator('[data-story-section]').count();
    const seen = [];
    for (let i = 0; i < groups; i++) {
      await click(`[data-story-section="${i}"]`);
      const pages = await page.evaluate(() => {
        if (guide.scrollWidth > guide.clientWidth + 1) throw Error('Contents overflow');
        const panel = guide.querySelector('.story-page-list');
        if (panel.scrollWidth > panel.clientWidth + 2) throw Error('Page overflow');
        return [...panel.querySelectorAll('[data-destination]')].map((e) => deck[Number(e.dataset.destination)].id);
      });
      seen.push(...pages);
    }
    assert.deepEqual(seen, info[edition]);
  }
  await click(`[data-destination="${info.highlights.length - 1}"]`);
  assert.deepEqual(await position(), ['highlights', 'card']);
  if (await page.locator('[data-bookend]').count()) {
    for (const end of ['first', 'last']) {
      await click(`[data-bookend="${end}"]`);
      await page.waitForSelector('#guide[open] .gamecard');
      const valid = await page.evaluate((side) => {
        const g = side === 'first' ? firstGame : lastGame;
        return guide.innerText.includes(clock(g)) && guide.innerText.includes(date(g.date)) &&
          (!g.c || guide.querySelector('.gamecard [data-key=c]')?.dataset.id === String(g.c));
      }, end);
      assert.ok(valid, 'Bookend does not reference its own game');
      await close();
    }
  }
  await press('Home');
  if (info.related.length) {
    const [target, owner] = info.related[0];
    const index = info.highlights.indexOf(owner);
    await click(`.story-progress [data-jump="${index}"]`);
    await press('c');
    await click(`[data-extended="${target}"]`);
    assert.deepEqual(await position(), ['full', target]);
    await press('c');
    await click('#guide [data-edition=highlights]');
    assert.deepEqual(await position(), ['highlights', owner]);
    await close();
  }
  const bookmark = await position();
  await click('#story [data-page=overview]');
  await click('main [data-edition=full]');
  await press('End');
  await click('#story [data-page=overview]');
  await click('main [data-edition=highlights]');
  assert.deepEqual(await position(), bookmark);
  await click('#story [data-page=overview]');
  await click('main [data-edition=full]');
  assert.deepEqual(await position(), ['full', 'card']);
  await click('#story [data-lang]');
  assert.deepEqual(await position(), ['full', 'card']);

  for (const w of [320, 390, 1051, 1366]) {
    await page.setViewportSize({ width: w, height: 844 });
    const overlap = await page.evaluate(async () => {
      await document.fonts.ready;
      const problems = [];
      for (let i = 0; i < deck.length; i++) {
        goTo(i);
        const box = story.querySelector('.paging').getBoundingClientRect();
        const actions = story.querySelectorAll('.story-actions button');
        if ([...actions].some((el) => {
          const r = el.getBoundingClientRect();
          return r.right > innerWidth + 1 || (r.right > box.left && r.bottom > box.top && r.top < box.bottom);
        })) problems.push(deck[i].id);
      }
      return problems;
    });
    assert.deepEqual(overlap, [], 'Paging overlap at ' + w);
  }
  const key = await page.evaluate(() => modeList.find((m) => m.Key !== view.Key)?.Key);
  if (key) {
    await click('#story [data-modes]');
    await click(`#guide [data-mode="${key}"]`);
    await page.waitForSelector(`html[data-theme="${key}"] #story[data-chapter=cover]`);
    assert.deepEqual(await position(), ['full', 'cover']);
    assert.ok(await page.evaluate(() => games.every((game) => queueOf(game).Mode === view.Key)));
  }
  await page.close();
  assert.deepEqual(errors, []);
  return info;
}

async function main() {
  const [, , file, anonymous] = process.argv;
  if (!file) throw Error('Pass the path to a generated report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [lang, width] of [['zh', 1366], ['en', 390]]) {
      const first = await inspect(browser, file, lang, width);
      if (anonymous) assert.deepEqual(await inspect(browser, anonymous, lang, width), first);
    }
    console.log('Offline story order, navigation, evidence, reading positions and responsive controls passed.');
  } finally { await browser.close(); }
}

main().catch((e) => { console.error(e.stack); process.exitCode = 1; });
