'use strict';

// Run the Windows release against a disposable history built from the offline demo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');
const { chromium } = require('playwright');
const { fixture, offline } = require('../tests/desktop/check_data.cjs');

const language = process.argv[2] || 'en';
assert(['en', 'zh'].includes(language), 'Usage: node capture.cjs [en|zh]');
const shots = resolve(__dirname, '../output/playwright/promo/windows', language);
const executable = resolve(__dirname, '../dist/LOLReport-0.59.0/LOLReport.exe');

function createArchive(root, matches) {
  const folder = fixture(root);
  const db = new DatabaseSync(resolve(folder, 'history.sqlite'));
  const base = JSON.parse(db.prepare('SELECT record FROM matches').get().record);
  const modes = { 400: 'normal', 420: 'ranked', 450: 'aram', 2400: 'mayhem' };
  const add = db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?,?)');
  db.exec('BEGIN; DELETE FROM matches;');
  // Give the year picker distinct example seasons while preserving the original 2026 totals.
  let id = 0;
  const seasons = [[2026, 96, 103], [2025, 70, 201], [2024, 65, 99],
    [2023, 43, 222], [2022, 55, 53], [2021, 21, 22]];
  for (const [year, count, champion] of seasons) {
    const games = year === 2026 ? matches : matches.filter(m => m.q !== 2400);
    for (const match of games.slice(0, count)) {
      const game = structuredClone(base);
      game.ID = ++id;
      game.Queue = match.q;
      game.Start = Date.parse(year + match.date.slice(4) + 'T12:00:00Z');
      game.Players[0].Champion = match.c === 103 ? champion : match.c;
      // The offline archive checks for ten players in Mayhem games.
      for (let i = 3; i <= 10; i++) {
        game.Players.push({ ...base.Players[1], Participant: i, Champion: i,
          Role: i < 7 ? 'ally' : 'enemy', Team: i < 7 ? 100 : 200 });
      }
      for (const [key, val] of Object.entries(match.s)) {
        game.Personal[key[0].toUpperCase() + key.slice(1)] = val;
      }
      add.run(game.ID, game.Start, year, modes[match.q], match.q, game.Players[0].Champion, JSON.stringify(game));
    }
  }
  db.exec('COMMIT;');
  db.close();
  return id;
}

async function shot(page, name) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(el => el.offsetWidth).map(el => el.decode()));
    await Promise.all(document.getAnimations().filter(a =>
      a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
  });
  await page.screenshot({path: resolve(shots, name + '.jpg'), type: 'jpeg', quality: 93});
}

async function main() {
  fs.mkdirSync(shots, {recursive: true});
  const root = fs.mkdtempSync(resolve(shots, 'offline-'));
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const viewer = await browser.newContext({offline: true, viewport: {width: 1360, height: 840}, reducedMotion: 'reduce'});
    const sample = await viewer.newPage();
    const report = pathToFileURL(resolve(__dirname, 'dist/sample.html')).href + '#lang=' + language + '&page=';
    await sample.goto(report + 'story');
    assert.equal(await sample.evaluate(() => lang), language);
    const matches = await sample.evaluate(() => data.Anonymous && data.Simulated && data.Offline && data.Games);
    assert.equal(matches.length, 96);
    const count = createArchive(root, matches);
    await offline(browser, executable, root, async ({page, click, total, action}) => {
      page.setDefaultTimeout(7500);
      await page.setViewportSize({width: 1360, height: 840});
      assert.equal(await total(), count);
      await click('[data-options]:visible');
      await click('[data-lang=' + language + ']');
      await click('[data-close]');
      await click('nav [data-section=home]');
      await shot(page, 'center');
      await click('nav [data-section=years]');
      await page.setViewportSize({width: 1520, height: 939});
      await shot(page, 'archive');
      await page.setViewportSize({width: 1360, height: 840});
      await click('nav [data-section=data]');
      await action('backup');
      await action('save');
      await page.waitForSelector('.backups-panel .file-row');
      await shot(page, 'manage');
      await click('nav [data-section=builder]');
      await shot(page, 'modes');
      await click('[data-build=next]');
      for (const choice of ['anonymous', 'full', language]) {
        await click('[data-build][data-value="' + choice + '"]');
      }
      await shot(page, 'share');
    });
    await shot(sample, 'story');
    for (const id of ['friends', 'pentas', 'awards']) {
      const index = await sample.evaluate(value => deck.findIndex(ch => ch.id === value), id);
      for (let i = await sample.evaluate(() => chapter); i < index; i++) await sample.keyboard.press('ArrowRight');
      await sample.waitForSelector('#story[data-chapter=' + id + ']');
      await shot(sample, id);
    }
    for (const [name, route] of Object.entries({ data: 'home', champions: 'c', honors: 'overview&vault=case' })) {
      const preview = await viewer.newPage();
      await preview.goto(report + route);
      if (name === 'honors') await preview.waitForSelector('dialog[open]');
      await shot(preview, name);
      await preview.close();
    }
    console.log('Review the twelve JPEGs in ' + shots + ' before copying them to dist/assets.');
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
