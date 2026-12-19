// ARAM-206. Exercise the embedded score offline with a real Web Audio implementation.
// node tests/annual/check_soundtrack.cjs <private.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

const errors = [];
async function open(browser, file, lang, prepare) {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport: { width: 1366, height: 840 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
  if (prepare) await page.addInitScript(prepare);
  await page.goto(pathToFileURL(file).href + '#page=overview&masked=1&soundtrack=1&lang=' + lang +
    '&music=on&effects=on&score=battle');
  await page.waitForSelector('#guide.audio-settings[open]');
  assert.ok(await page.evaluate(() => !mixer && !soundOn() && requestedScore() === 'theme'));
  return page;
}

async function measure(page) {
  const levels = await page.evaluate(async () => {
    const results = [];
    for (const id of scoreList) {
      const buf = await renderScore(id);
      const start = Math.round(2 * barSeconds * buf.sampleRate);
      let peak = 0, power = 0, seam = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const samples = buf.getChannelData(c);
        seam = Math.max(seam, Math.abs(samples.at(-1) - samples[start]));
        for (let i = start; i < samples.length; i++) {
          peak = Math.max(peak, Math.abs(samples[i]));
          power += samples[i] ** 2;
        }
      }
      const rms = Math.sqrt(power / ((buf.length - start) * buf.numberOfChannels));
      results.push({ id, peak, rms, seam, duration: buf.duration, channels: buf.numberOfChannels });
    }
    return results;
  });
  assert.equal(levels.length, 9);
  for (const { id, peak, rms, seam, duration, channels } of levels) {
    assert.ok(peak < .94 && rms > .03 && rms < .2 && seam < .09, 'Check levels for ' + id);
    assert.equal(duration, 57.6);
    assert.equal(channels, 2);
  }
  assert.ok(await page.evaluate(() => !mixer && !scoreCache.size));
}

async function exercise(page, lang) {
  const click = (q) => page.locator(q).first().click();
  const close = async () => {
    await page.keyboard.press('Escape');
    await page.waitForSelector('#guide', { state: 'hidden' });
  };
  const wait = (id) => page.waitForFunction((id) =>
    track?.id === id && !outgoing && !rendering && scoreTime() >= 0 && scoreCache.size <= 2, id);
  const choose = (id) => page.selectOption('[data-score-choice]', id);
  for (const [width, height] of [[320, 680], [390, 844], [768, 1024], [1366, 840]]) {
    await page.setViewportSize({ width, height });
    const check = await page.evaluate(() => {
      const panel = guide.querySelector('.audio-panel');
      const visible = (el) => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth + 1;
      };
      return panel.scrollWidth <= panel.clientWidth + 1 && guide.scrollWidth <= guide.clientWidth + 1 &&
        [...panel.querySelectorAll('button, input, select')].every(visible);
    });
    assert.ok(check, lang + ' controls overflow at ' + width);
  }
  await click('[data-score-step="-1"]');
  assert.equal(await page.inputValue('[data-score-choice]'), 'farewell');
  await click('[data-score-step="1"]');
  assert.equal(await page.inputValue('[data-score-choice]'), 'theme');
  assert.ok(await page.evaluate(() => !mixer && !soundOn()));
  await click('[data-score-auto]');
  await click('[data-audio-toggle=effects]');
  await page.waitForFunction(() => mixer?.state === 'running');
  for (const cue of ['digit', 'forward', 'impact', 'medal', 'award']) {
    await click(`[data-audio-preview=${cue}]`);
  }
  assert.ok(await page.evaluate(() => !track && !scoreCache.size && !!effectBus));
  await click('[data-score-play]');
  await wait('theme');
  await page.waitForFunction(() => scoreTime() > .36);
  await click('[data-score-play]');
  const paused = await page.evaluate(() => !track && sound.effects && pausedPosition());
  assert.ok(paused > .3);
  await click('[data-score-play]');
  await wait('theme');
  assert.ok(await page.evaluate(() => scoreTime() + .02) >= paused);
  const origin = await page.evaluate(() => trackStart);
  await page.evaluate(() => {
    chooseScore('battle');
    chooseScore('heroes');
    chooseScore('craft');
    chooseScore('friends');
  });
  await wait('friends');
  assert.equal(await page.evaluate(() => trackStart), origin);
  assert.equal(await page.getAttribute('[data-score-auto]', 'aria-pressed'), 'false');
  await close();
  await click('.story-full');
  await page.waitForSelector('#story[data-chapter=cover]');
  assert.equal(await page.evaluate(() => requestedScore()), 'friends');
  await click('#story [data-audio-open]');
  await click('[data-score-auto]');
  await wait('theme');
  await close();
  const ids = await page.evaluate(() => deck.map((s) => s.id));
  const visit = async (id, expected) => {
    await page.evaluate((i) => goTo(i), ids.indexOf(id));
    await wait(expected);
    assert.equal(await page.evaluate(() => trackStart), origin);
  };
  for (const [id, movement] of [['letter', 'memory'], ['signature', 'heroes'], ['friends', 'friends'],
    ['pentas', 'battle'], ['awards', 'honors'], ['card', 'farewell']]) {
    if (ids.includes(id)) await visit(id, movement);
  }
  await visit('cover', 'theme');
  if (await page.locator("main [data-ceremony]").count()) {
    await page.evaluate(() => openCeremony());
    await wait('honors');
    await page.keyboard.press('Escape');
    await wait('theme');
  }
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => mixer.state === 'suspended');
  assert.ok(await page.evaluate(() => !effectBus && scoreTime() === undefined));
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait('theme');
  await click('#story [data-audio-open]');
  await choose('play');
  await wait('play');
  await page.locator('#audio-music').press('Home');
  await page.waitForFunction(() => !track && !audible('music') && audible('effects'));
  await click('[data-score-play]');
  await wait('play');
  await click('[data-audio-toggle=effects]');
  assert.equal(await page.locator('[data-audio-preview]:disabled').count(), 5);
  await page.reload();
  await page.waitForSelector('#guide.audio-settings[open]');
  assert.ok(await page.evaluate(() => !mixer && sound.music && !sound.effects && sound.score === 'play'));
  await page.close();
}

async function failures(browser, file) {
  const muted = await open(browser, file, 'en', () => {
    Object.defineProperty(window, 'AudioContext', { value: undefined });
  });
  assert.equal(await muted.locator('[data-audio-toggle]:disabled').count(), 2);
  await muted.keyboard.press('Escape');
  await muted.locator('.story-full').click();
  await muted.waitForSelector('#story[data-chapter=cover]');
  await muted.close();
  const page = await open(browser, file, 'en', () => {
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, { get() { throw Error('Storage disabled'); } });
    }
  });
  await page.evaluate(() => {
    const render = renderScore;
    renderScore = async () => { renderScore = render; throw Error('Render failed'); };
  });
  await page.click('[data-audio-toggle=effects]');
  await page.click('[data-score-play]');
  await page.waitForFunction(() => musicError && !sound.music && sound.effects);
  await page.click('[data-score-play]');
  await page.waitForFunction(() => track && !musicError);
  await page.evaluate(() => {
    chooseScore('battle');
    sound.music = false;
    syncAudio();
  });
  await page.waitForFunction(() => !rendering && !track && !outgoing && audible('effects'));
  await page.close();
}

async function main() {
  const [, , file, anonymous] = process.argv;
  if (!file) throw Error('Pass the path to the private report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await open(browser, file, 'zh');
    await measure(page);
    await exercise(page, 'zh');
    if (anonymous) await exercise(await open(browser, anonymous, 'en'), 'en');
    await failures(browser, file);
    assert.deepEqual(errors, []);
    console.log('Offline music, mix levels, transitions, local preferences, cues and recovery passed.');
  } finally { await browser.close(); }
}

main().catch((e) => { console.error(e.stack); process.exitCode = 1; });
