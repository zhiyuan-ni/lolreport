// ARAM-200. Run with a local champion library next to the private report tree.
// node tests/annual/check_stage_live.cjs <private.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

async function inspectPreview(page) {
  const panel = page.locator('#showcase');
  const dial = panel.locator('.stage-turn');
  const click = (q) => panel.locator(q).click();
  await page.locator('.year-cover [data-preview-hero]').first().click();
  await panel.locator('[data-model=champion]').waitFor();
  const surface = await panel.locator('canvas').elementHandle();
  await dial.press('ArrowRight');
  assert.equal(await dial.getAttribute('aria-valuenow'), '15');
  const box = await dial.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .75, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  assert.ok(Math.abs(+await dial.getAttribute('aria-valuenow') + 75) < 2);
  for (const key of ['dawn', 'flare', 'gold', 'moon', 'dusk']) {
    await click(`[data-lighting-choice=${key}]`);
    const chosen = panel.locator('[data-lighting-choice][aria-pressed=true]');
    assert.equal(await chosen.getAttribute('data-lighting-choice'), key);
    assert.equal(await chosen.getAttribute('title'), await panel.locator('.stage-palette output').innerText());
    assert.equal(await surface.evaluate((el) => el.isConnected && el.dataset.lighting), key);
  }
  await dial.dblclick();
  assert.equal(await dial.getAttribute('aria-valuenow'), '0');
  for (const name of ['close', 'full', 'orbit']) {
    await click(`button[data-lens=${name}]`);
    assert.equal(await surface.getAttribute('data-lens'), name);
  }
  await click('[data-stage-play]');
  await click('[data-stage-choice=art]');
  assert.ok(await dial.isHidden() && await panel.locator('.stage-palette').isHidden());
  await click('[data-stage-choice="3d"]');
  assert.ok(await dial.isVisible());
  for (const [width, height] of [[320, 680], [390, 844], [768, 1024], [1366, 840]]) {
    await page.setViewportSize({ width, height });
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'Preview overflow at ' + width);
  }
  await click('[data-stage-close]');
  await page.waitForSelector('.year-cover[data-live]');
}

async function inspectStory(page) {
  await page.locator('.story-full').click();
  await page.waitForSelector('#story[data-live]');
  const canvas = await page.locator('#story .champion-canvas').elementHandle();
  const slides = await page.evaluate(() => deck.map((s, i) => ({
    i, id: s.id, actor: sceneChampion(s.art), partner: s.partner, cue: s.cue,
  })).filter((s) => idleFile(s.actor)));
  const visit = async (item) => {
    await page.evaluate((i) => goTo(i), item.i);
    await page.waitForFunction(({ id, actor }) =>
      story.dataset.chapter === id && Number(story.dataset.live) === actor, item);
    assert.ok(await canvas.evaluate((el) => el.isConnected && story.contains(el)), 'Reused canvas');
  };
  const views = [[1366, 840, 'zh'], [390, 844, 'en']];
  for (const [width, height, lang] of views) {
    await page.setViewportSize({ width, height });
    if (await page.locator(`#story [data-lang=${lang}]`).count()) await page.locator(`#story [data-lang=${lang}]`).click();
    const issues = [];
    for (const item of slides) {
      await visit(item);
      const measured = await canvas.evaluate(async (el) => {
        await document.fonts.ready;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = el.getBoundingClientRect();
        const q = (selector) => story.querySelector(selector)?.getBoundingClientRect();
        const stop = innerWidth <= 860 || box.left < innerWidth * .4 ? q('.kicker') :
          story.matches('.opening,.layout-hero') ? q('.story-actions') : q('.story-detail');
        return { lighting: el.dataset.lighting, partner: el.dataset.partner, height: box.height,
          overflow: stop ? Math.round(box.bottom - stop.top) : 0 };
      });
      if (item.partner) assert.equal(measured.partner, String(item.partner));
      if (['pentas', 'damage'].includes(item.id)) assert.equal(measured.lighting, 'flare');
      if (item.id === 'awards') assert.equal(measured.lighting, 'gold');
      if (item.id === 'clock') assert.equal(measured.lighting, 'moon');
      if (measured.overflow > 2 || measured.height < 50) issues.push({ id: item.id, ...measured });
    }
    assert.deepEqual(issues, [], 'Framing at ' + width);
  }
  await page.evaluate(() => { for (const i of [1, 0, 3, 0]) if (deck[i]) goTo(i); });
  await visit(slides[0]);
  assert.equal(await page.locator('.champion-canvas').count(), 1);
  const cast = slides.find((s) => s.cue === 'spell');
  if (cast) {
    await page.locator('#story [data-motion-toggle]').click();
    await visit(cast);
    await page.waitForSelector('#story canvas[data-action=spell]');
    await page.locator('#story [data-motion-toggle]').click();
    await page.waitForSelector('#story canvas[data-action=idle]');
  }
  await page.locator('#story [data-rigs]').click();
  await page.waitForSelector('#story:not([data-rig]) .artwork');
  assert.equal(await page.locator('.champion-canvas').count(), 0);
  return slides.length;
}

async function main() {
  const [, , file, anonymous] = process.argv;
  if (!file) throw Error('Pass the path to the private report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  async function open(path, fallback = false) {
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport: { width: 1366, height: 840 } });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
    if (fallback) await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : original.call(this, kind, ...args);
      };
    });
    await page.goto(pathToFileURL(path).href + '#page=overview&masked=1&lang=zh');
    await page.waitForSelector('.year-cover');
    return page;
  }
  try {
    const page = await open(file);
    await page.waitForSelector('.year-cover[data-live]');
    await inspectPreview(page);
    const count = await inspectStory(page);
    await page.close();
    const fallback = await open(file, true);
    await fallback.locator('.year-cover [data-preview-hero]').first().click();
    await fallback.waitForSelector('#showcase [data-model=art]');
    assert.equal(await fallback.locator('.stage-turn:visible,.stage-palette:visible').count(), 0);
    await fallback.close();
    if (anonymous) {
      const shared = await open(anonymous);
      // The standalone Blitzcrank demo is embedded independently of the local library.
      assert.ok(await shared.evaluate(() => data.Anonymous && !data.IdleLibrary &&
        Object.keys(data.ChampionModels || {}).every((id) => id === '53')));
      await shared.locator('.story-full').click();
      await shared.waitForSelector('#story .artwork');
      assert.equal(await shared.locator('.champion-canvas,[data-rigs],.stage-turn,.stage-palette').count(), 0);
      await shared.close();
    }
    assert.deepEqual(errors, []);
    console.log('Offline preview, motion, fallback and ' + count + ' staged chapters at both widths passed.');
  } finally { await browser.close(); }
}

main().catch((e) => { console.error(e.stack); process.exitCode = 1; });
