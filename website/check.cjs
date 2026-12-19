'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const entry = process.argv[2] || pathToFileURL(path.join(__dirname, 'dist/index.html')).href;
const repository = 'https://github.com/zhiyuan-ni/lolreport';
const widths = [320, 355, 356, 375, 390, 430, 519, 520, 575, 576, 700, 701, 768, 820,
  821, 870, 871, 960, 961, 1024, 1080, 1081, 1160, 1161, 1280, 1281, 1380, 1381, 1440, 1920];
const chapters = {
  story: ['story', 'Begin story'],
  champions: ['c', 'Champion collection'],
  data: ['home', 'Monthly trend'],
  honors: ['overview&vault=case', 'Hall of Honors']
};

async function checkSample(page, link, route, text, language) {
  const relative = 'sample.html#lang=' + language + '&page=' + route;
  assert.equal(await link.getAttribute('href'), relative);
  const [sample] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  try {
    await sample.waitForLoadState('domcontentloaded');
    assert.equal(sample.url(), new URL(relative, entry).href);
    if (language === 'en') await sample.getByText(text).first().waitFor({ state: 'visible' });
    else assert.match(await sample.locator('body').innerText(), /\p{Script=Han}/u);
    assert.equal(await sample.evaluate(expected =>
      data.Simulated && data.Anonymous && data.Offline && !data.Region && !data.IdleLibrary &&
      data.Language === 'en' && lang === expected && games.length === 96 && modeList.length === 4 &&
      !document.querySelector('#share-frame') && data.Contacts.every(contact => !contact.name), language), true);
    if (route.includes('vault=')) assert.equal(await sample.locator('dialog[open]').count(), 1);
  } finally {
    await sample.close();
  }
}

async function checkScreenshots(page, suffix) {
  const gallery = page.locator('#gallery');
  const views = ['center', 'archive', 'manage', 'pentas', 'friends', 'awards', 'modes', 'share'];
  const checkPicture = async (container, name) => {
    const img = container.locator('img');
    assert.equal(await img.getAttribute('src'), 'assets/' + name + suffix);
    await img.evaluate(el => el.decode());
    assert(await img.evaluate(el => el.naturalWidth >= 1360 && el.alt.length > 10));
  };
  assert.deepEqual(await page.locator('[data-view]').evaluateAll(list => list.map(el => el.dataset.view)), views);
  for (const figure of await page.locator('.feature figure').all()) {
    await figure.scrollIntoViewIfNeeded();
    await checkPicture(figure, await figure.locator('[aria-pressed=true]').getAttribute('data-view'));
    for (const option of await figure.locator('[data-view]').all()) {
      await option.click();
      assert.equal(await figure.locator('[aria-pressed=true]').count(), 1);
      assert.equal(await option.getAttribute('aria-pressed'), 'true');
      await checkPicture(figure, await option.getAttribute('data-view'));
    }
    await page.keyboard.press('Home');
  }
  await page.locator('.feature .shot').first().click();
  await gallery.waitFor({state: 'visible'});
  // The unrotated border points to the top right. Check the visible direction as well as clicks.
  const directions = await gallery.locator('.previous, .next').evaluateAll(buttons => buttons.map(button => {
    const arrow = getComputedStyle(button, '::after');
    const tip = new DOMMatrixReadOnly(arrow.transform).transformPoint({x: 1, y: -1});
    return Math.abs(tip.y) < .01 && arrow.content !== 'none' ? Math.sign(tip.x) : 0;
  }));
  assert.deepEqual(directions, [-1, 1], 'Previous must point left and Next must point right');
  await page.keyboard.press('ArrowLeft');
  await checkPicture(gallery, 'share');
  await page.keyboard.press('ArrowRight');
  for (const [index, name] of views.entries()) {
    await checkPicture(gallery, name);
    assert.equal(await gallery.locator('.gallery-count').innerText(), (index + 1) + ' / ' + views.length);
    await page.keyboard.press('ArrowRight');
  }
  await checkPicture(gallery, views[0]);
  await gallery.locator('.previous').click();
  await checkPicture(gallery, 'share');
  const zoomIn = await gallery.locator('.zoom-toggle').textContent();
  if (suffix === '.jpg') assert.equal(zoomIn, 'Zoom in');
  else assert.match(zoomIn, /\p{Script=Han}/u);
  for (const [width, height] of [[320, 650], [844, 390], [1440, 900]]) {
    await page.setViewportSize({width, height});
    assert(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1),
      'Clipped screenshot viewer at ' + width);
    await gallery.locator('.zoom-toggle').click();
    assert.notEqual(await gallery.locator('.zoom-toggle').textContent(), zoomIn);
    assert(await gallery.locator('.gallery-viewport').evaluate(el => el.scrollWidth > el.clientWidth));
    await gallery.locator('.gallery-zoom').click();
    assert.equal(await gallery.locator('.zoom-toggle').textContent(), zoomIn);
  }
  await gallery.locator('.next').click();
  await checkPicture(gallery, 'center');
  await page.keyboard.press('Escape');
  await gallery.waitFor({state: 'hidden'});
  await page.locator('[data-view=friends]').click();
  await page.locator('.enlarge').nth(1).click();
  await checkPicture(gallery, 'friends');
  await gallery.locator('.close-gallery').click();
  await page.setViewportSize({width: 390, height: 844});
}

async function followSetupLink(page, link) {
  await link.click();
  await page.waitForFunction(() => document.activeElement.id === 'first-run');
  assert(await page.locator('#first-run').evaluate(el => {
    const box = el.getBoundingClientRect();
    return box.top >= document.querySelector('#header').getBoundingClientRect().bottom && box.bottom <= innerHeight;
  }), 'First-run instructions must be in view below the header');
}

async function checkSetup(page, language, version) {
  const guide = page.locator('#first-run');
  const release = repository + '/releases/tag/' + version;
  assert.equal(await guide.locator('a').getAttribute('href'), release);
  assert.equal(await page.locator('.answers a[href^="https://github.com/"]').getAttribute('href'), release);
  await followSetupLink(page, page.locator('.setup-help'));
  const warning = await guide.innerText();
  assert.match(warning, /SmartScreen[\s\S]*GitHub[\s\S]*More info.*LOLReport\.exe.*Run anyway/);
  const scan = await page.locator('.setup p:has(.lobby)').innerText();
  assert.match(scan, /EUW.*EUNE/);
  if (language === 'zh') {
    assert.match(warning, /\p{Script=Han}.*More info.*\p{Script=Han}.*Run anyway/u);
    assert.match(await page.locator('.setup .lobby').innerText(), /\p{Script=Han}/u);
  } else {
    assert.match(warning, /code signing certificate/);
    assert.match(scan, /League of Legends client.*sign in[\s\S]*Stay in the lobby until the scan finishes/);
  }
}

async function checkPage(context, language) {
  const chinese = language === 'zh';
  const suffix = chinese ? '-zh.jpg' : '.jpg';
  const failures = [];
  const requests = [];
  context.on('page', tab => tab.on('pageerror', err => failures.push(err.message)));
  context.on('console', msg => {
    if (msg.type() === 'error') failures.push(msg.text().slice(0, 200));
  });
  context.on('request', request => requests.push(new URL(request.url())));
  context.on('requestfailed', request => failures.push(request.url().slice(0, 200)));
  context.on('response', response => {
    if (response.status() >= 400) failures.push(response.status() + ' ' + response.url().slice(0, 200));
  });
  const page = await context.newPage();
  const url = new URL(entry);
  if (chinese) url.searchParams.set('lang', language);
  await page.goto(url.href);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('html').getAttribute('lang'), chinese ? 'zh-CN' : 'en');
  assert.equal(await page.locator('.languages [aria-pressed=true]').getAttribute('data-language'), language);
  assert.equal(await page.locator('.answers a[href^="sample.html"]').getAttribute('href'),
    'sample.html#lang=' + language + '&page=overview');
  if (chinese) {
    assert.match(await page.title(), /\p{Script=Han}/u);
    assert(await page.locator('[data-zh]').evaluateAll(nodes =>
      nodes.every(el => el.textContent === el.dataset.zh)));
  }

  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const nav = box('nav').width > 0;
      const star = box('.nav-star');
      const logo = box('#header .brand');
      const languages = box('.languages');
      return document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.feature figure, .views button, .setup li, #first-run, .setup-help')].every(el => el.scrollWidth <= el.clientWidth + 1) &&
        logo.right < (nav ? box('nav a').left : star.left) &&
        star.right < languages.left && languages.width > 0 && languages.right <= innerWidth &&
        (nav ? box('nav a:last-child').right + 8 < star.left : languages.right < box('.toggle').left) &&
        box('.hero-copy').top >= box('#header').bottom &&
        box('.requirements').height < 30 && box('.caption').right <= innerWidth &&
        (innerWidth <= 700 ? box('.champions').bottom < box('h1').top :
          box('.setup-help').bottom < box('.champions').top ||
          Math.max(box('.setup-help').right, box('.requirements span:last-child').right) < box('.champions').left);
    });
    assert(fits, 'Layout collision at width ' + width + ' in ' + language);
  }

  for (const selector of ['.nav-star', '.support a', '.repo']) {
    const link = page.locator(selector);
    assert.equal(await link.getAttribute('href'), repository);
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.match(await link.getAttribute('rel'), /noopener/);
  }
  const version = await page.locator('.requirements a').innerText();
  const download = repository + '/releases/download/' + version + '/LOLReport-' + version.slice(1) + '-Windows-x64.zip';
  const downloads = await page.locator('a[href$=".zip"]').evaluateAll(links => links.map(link => link.href));
  assert.deepEqual(downloads, [download, download]);

  await page.setViewportSize({ width: 390, height: 844 });
  await checkSetup(page, language, version);
  for (const name of ['Jinx', 'Braum', 'Lux', 'Ahri']) {
    const pick = page.locator('[data-champion="' + name + '"]');
    await pick.click();
    await page.waitForFunction(value => document.querySelector('.portrait.current').dataset.art === value, name);
    assert.equal(await page.locator('.caption strong').innerText(), chinese ? await pick.getAttribute('data-zh-label') : name);
  }
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.portrait.current').dataset.art === 'Ahri');
  assert.equal(await page.locator('[data-champion][aria-pressed=true]').count(), 1);
  const menu = page.locator('.toggle');
  await menu.press('Enter');
  assert.equal(await page.locator('nav a:focus').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  await menu.click();
  await page.locator('nav a[href="#features"]').click();
  await page.waitForFunction(() => document.querySelector('nav [aria-current]').hash === '#features');
  await checkScreenshots(page, suffix);
  await menu.click();
  await page.locator('nav a[href="#preview"]').click();
  await page.waitForFunction(() => document.querySelector('nav [aria-current]').hash === '#preview');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(requests.some(url => url.pathname.endsWith('/sample.html')), false);

  for (const [tab, [route, text]] of Object.entries(chapters)) {
    await page.locator('[data-tab="' + tab + '"]').click();
    const image = page.locator('#screen img');
    assert.equal(await image.getAttribute('src'), 'assets/' + tab + suffix);
    await image.evaluate(img => img.decode());
    assert.equal(await page.locator('#screen .shot').getAttribute('href'), 'sample.html#lang=' + language + '&page=' + route);
    await checkSample(page, page.locator('#screen figcaption a'), route, text, language);
  }
  await page.setViewportSize({ width: 1360, height: 840 });
  await page.locator('nav a[href="#faq"]').click();
  for (const answer of await page.locator('details').all()) {
    await answer.locator('summary').click();
    assert(await answer.locator('p').first().isVisible());
    await answer.locator('summary').click();
  }
  await page.locator('details:has(a[href="#first-run"]) summary').click();
  await followSetupLink(page, page.locator('.answers a[href="#first-run"]'));
  await page.locator('nav a[href="#overview"]').click();
  await checkSample(page, page.locator('.hero .glass'), 'overview', 'Year story', language);
  const pictures = requests.filter(url => url.pathname.endsWith('.jpg'));
  assert.equal(pictures.some(url => url.pathname.endsWith('-zh.jpg') !== chinese), false,
    'Downloaded screenshots for the wrong language');
  assert.equal(requests.some(url => /^https?:$/.test(url.protocol) && url.origin !== new URL(entry).origin), false);
  assert.deepEqual(failures, []);
  console.log(language + ' passed ' + widths.length + ' widths, setup guidance, gallery arrows, eight screenshots, zoom, cover controls, navigation, FAQ, GitHub links and five sample routes.');
}

async function checkSwitch(context) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(entry);
  const title = await page.title();
  await page.locator('[data-champion=Lux]').click();
  await page.waitForSelector('.portrait.current[data-art=Lux]');
  await page.locator('[data-view=friends]').click();
  await page.locator('.toggle').click();
  await page.locator('nav a[href="#preview"]').click();
  await page.locator('[data-tab=honors]').click();
  await page.locator('[data-language=zh]').click();
  assert.equal(new URL(page.url()).hash, '#preview');
  if (entry.startsWith('http')) assert.equal(new URL(page.url()).searchParams.get('lang'), 'zh');
  assert.equal(await page.locator('#screen img').getAttribute('src'), 'assets/honors-zh.jpg');
  assert.equal(await page.locator('#screen .shot').getAttribute('href'), 'sample.html#lang=zh&page=overview&vault=case');
  assert.equal(await page.locator('.feature .shot img').nth(1).getAttribute('src'), 'assets/friends-zh.jpg');
  assert.equal(await page.locator('.caption strong').innerText(), await page.locator('[data-champion=Lux]').getAttribute('data-zh-label'));
  await page.goto(entry);
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  const override = new URL(entry);
  override.searchParams.set('lang', 'en');
  await page.goto(override.href);
  assert.equal(await page.title(), title);
  await page.goto(entry);
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  await page.locator('[data-language=zh]').press('ArrowLeft');
  assert.equal(await page.title(), title);
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw Error('Storage disabled'); } });
  });
  await page.goto(entry);
  await page.reload();
  await page.locator('[data-language=zh]').click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  if (entry.startsWith('http')) {
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  }
  console.log('Passed language switching, selection retention and remembered preferences.');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const language of ['en', 'zh', 'switch']) {
      const context = await browser.newContext({ reducedMotion: 'reduce' });
      context.setDefaultTimeout(10000);
      if (language === 'switch') await checkSwitch(context);
      else await checkPage(context, language);
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
