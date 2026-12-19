'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const entry = process.argv[2] || pathToFileURL(path.join(__dirname, 'dist/index.html')).href;
const repository = 'https://github.com/zhiyuan-ni/lolreport';
const widths = [320, 355, 356, 375, 390, 430, 519, 520, 700, 701, 768, 820, 821, 960, 961, 1024, 1160, 1161, 1280, 1440, 1920];
const chapters = {
  story: ['story', 'Begin story'],
  champions: ['c', 'Champion collection'],
  data: ['home', 'Monthly trend'],
  honors: ['overview&vault=case', 'Hall of Honors']
};

async function checkSample(page, link, route, text) {
  const relative = 'sample.html#lang=en&page=' + route;
  assert.equal(await link.getAttribute('href'), relative);
  const [sample] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  try {
    await sample.waitForLoadState('domcontentloaded');
    assert.equal(sample.url(), new URL(relative, entry).href);
    await sample.getByText(text, { exact: false }).first().waitFor({ state: 'visible' });
    assert.equal(await sample.evaluate(() =>
      data.Simulated && data.Anonymous && data.Offline && !data.Region && !data.IdleLibrary &&
      data.Language === 'en' && lang === 'en' && games.length === 96 && modeList.length === 4 &&
      !document.querySelector('#share-frame') && data.Contacts.every(contact => !contact.name)), true);
    if (route.includes('vault=')) assert.equal(await sample.locator('dialog[open]').count(), 1);
  } finally {
    await sample.close();
  }
}

async function checkScreenshots(page) {
  const gallery = page.locator('#gallery');
  const views = ['center', 'archive', 'manage', 'pentas', 'friends', 'awards', 'modes', 'share'];
  const checkPicture = async (container, name) => {
    const img = container.locator('img');
    assert.equal(await img.getAttribute('src'), 'assets/' + name + '.jpg');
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
  for (const [index, name] of views.entries()) {
    await checkPicture(gallery, name);
    assert.equal(await gallery.locator('.gallery-count').innerText(), (index + 1) + ' / ' + views.length);
    await page.keyboard.press('ArrowRight');
  }
  await checkPicture(gallery, views[0]);
  await gallery.locator('.previous').click();
  await checkPicture(gallery, 'share');
  for (const [width, height] of [[320, 650], [844, 390], [1440, 900]]) {
    await page.setViewportSize({width, height});
    assert(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1),
      'Clipped screenshot viewer at ' + width);
    await gallery.locator('.zoom-toggle').click();
    assert(await gallery.locator('.gallery-viewport').evaluate(el => el.scrollWidth > el.clientWidth));
    await gallery.locator('.gallery-zoom').click();
    assert.equal(await gallery.locator('.zoom-toggle').textContent(), 'Zoom in');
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

async function checkPage(context) {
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
  await page.goto(entry);
  await page.evaluate(() => document.fonts.ready);

  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const nav = box('nav').width > 0;
      const star = box('.nav-star');
      const logo = box('#header .brand');
      return document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.feature figure, .views button')].every(el => el.scrollWidth <= el.clientWidth + 1) &&
        logo.right < (nav ? box('nav a').left : star.left) &&
        (nav ? box('nav a:last-child').right < star.left : star.right < box('.toggle').left) &&
        box('.hero-copy').top >= box('#header').bottom &&
        box('.requirements').height < 30 && box('.caption').right <= innerWidth &&
        (innerWidth <= 700 ? box('.champions').bottom < box('h1').top :
          box('.requirements').bottom < box('.champions').top || box('.requirements span:last-child').right < box('.champions').left);
    });
    assert(fits, 'Layout collision at width ' + width);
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
  for (const name of ['Jinx', 'Braum', 'Lux', 'Ahri']) {
    await page.locator('[data-champion="' + name + '"]').click();
    await page.waitForFunction(value => document.querySelector('.portrait.current').dataset.art === value, name);
    assert.equal(await page.locator('.caption strong').innerText(), name);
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
  await checkScreenshots(page);
  await menu.click();
  await page.locator('nav a[href="#preview"]').click();
  await page.waitForFunction(() => document.querySelector('nav [aria-current]').hash === '#preview');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(requests.some(url => url.pathname.endsWith('/sample.html')), false);

  for (const [tab, [route, text]] of Object.entries(chapters)) {
    await page.locator('[data-tab="' + tab + '"]').click();
    const image = page.locator('#screen img');
    assert.equal(await image.getAttribute('src'), 'assets/' + tab + '.jpg');
    await image.evaluate(img => img.decode());
    assert.equal(await page.locator('#screen .shot').getAttribute('href'), 'sample.html#lang=en&page=' + route);
    await checkSample(page, page.locator('#screen figcaption a'), route, text);
  }
  await page.setViewportSize({ width: 1360, height: 840 });
  await page.locator('nav a[href="#faq"]').click();
  for (const answer of await page.locator('details').all()) {
    await answer.locator('summary').click();
    assert(await answer.locator('p').first().isVisible());
    await answer.locator('summary').click();
  }
  await page.locator('nav a[href="#overview"]').click();
  await checkSample(page, page.locator('.hero .glass'), 'overview', 'Year story');
  assert.equal(requests.some(url => /^https?:$/.test(url.protocol) && url.origin !== new URL(entry).origin), false);
  assert.deepEqual(failures, []);
  console.log('Passed ' + widths.length + ' widths, eight feature screenshots, zoom, cover controls, navigation, FAQ, GitHub links and five sample routes.');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    context.setDefaultTimeout(7500);
    await checkPage(context);
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
