// ARAM-182. Exercise the embedded gallery in local Chrome without a server.
// node tests/annual/check_vault.cjs <report.html> [matching-anonymous.html]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');

async function inspect(browser, file, lang, width) {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport: { width, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
  const click = (s) => page.locator(s).first().click();
  const tab = (name) => click(`#vault .analysis-head [data-vault-tab="${name}"]`);
  const choose = (id) => click(`#vault [data-vault-id="${id}"]`);
  const press = (key = 'Escape') => page.keyboard.press(key);
  const pins = () => page.evaluate(() => vaultState.pins);
  const opener = '.year-crest[data-vault]';
  const evidence = async (how) => {
    const before = await page.evaluate(() => vaultState.selected);
    await click(`#vault [data-vault-evidence=${how}]`);
    assert.ok(await page.evaluate((how) => {
      const entry = vaultActive();
      const subject = vaultSubject(entry, vaultPlacement(vaultState, entry));
      const rows = how === 'one' ? [subject.milestone] : subject.rows;
      return popup.open && trail[0].list.length === rows.length && rows.every((g, i) => g === trail[0].list[i]);
    }, how));
    if (await page.locator('#detail .match-pick').count()) {
      await click('#detail .match-pick');
      assert.ok(await page.evaluate(() => trail[1].list.every((g) => trail[0].list.includes(g))));
      await click('#detail .back');
    }
    await press();
    assert.equal(await page.evaluate(() => vault.open && vaultState.selected), before);
  };
  await page.goto(pathToFileURL(file).href + '#mode=all&page=overview&masked=1&lang=' + lang);
  await click(opener);
  const initial = await pins();
  const anonymous = await page.evaluate(() => !!data.Anonymous);
  const snapshot = await page.evaluate(() => {
    const book = vaultState.book;
    const source = new Map(games.map((g, i) => [g, i]));
    const identify = (g) => {
      if (!source.has(g)) throw Error('Match outside source mode');
      return source.get(g);
    };
    if (data.Anonymous && vault.querySelector('[data-rigs]')) throw Error('Private model control in shared file');
    return [book.picks, [...book.byId.values()].map((item) =>
      [item.id, item.earned, item.milestone && identify(item.milestone), item.rows.map(identify)])];
  });
  assert.deepEqual(initial, snapshot[0]);
  assert.ok(initial.length && initial.length <= 4);
  await press('End');
  assert.equal(await page.evaluate(() => vaultState.selected), initial.at(-1));
  await press('Home');
  assert.equal(await page.evaluate(() => vaultState.selected), initial[0]);
  await click('#vault [data-vault-print]');
  await page.waitForSelector('#vault-extra [data-vault-save]:enabled');
  const pending = page.waitForEvent('download');
  await click('[data-vault-save]');
  const download = await pending;
  assert.match(download.suggestedFilename(), /-honors-collection-(en|zh)\.png$/);
  const png = readFileSync(await download.path());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350]);
  snapshot.push(createHash('sha256').update(png).digest('hex'));
  await press();
  await tab('medals');
  const filter = page.locator('#vault [data-vault-filter]');
  await filter.selectOption('next');
  assert.ok(await page.evaluate(() => vaultState.entries.every((e) => !e.earned && e.medal.value != null)));
  assert.equal(await page.locator('#vault [data-vault-pin]').count(), 0);
  await filter.selectOption('earned');
  if (await page.locator('#vault [data-vault-evidence=one]').count()) await evidence('one');
  await tab('records');
  await evidence('all');
  await tab('cups');
  const tied = await page.evaluate(() => vaultState.entries.find((e) => e.award.tied > 1)?.id);
  if (tied) {
    await choose(tied);
    await click('#vault [data-vault-joint="1"]');
    await evidence('all');
  }
  await click('#vault [data-vault-replay]');
  assert.ok(await page.evaluate((pos) => {
    const step = awardSteps[awardPage];
    return ceremony.open && step.phase === 'winner' && step.number === vaultActive().index + 1 && podiumPosition === pos;
  }, tied ? 1 : 0));
  await press();
  if (await page.locator('#vault [data-vault-tab=cards]').count()) {
    await tab('cards');
    const card = await page.evaluate(() => vaultActive().hero);
    const input = page.locator('[data-vault-search]');
    await input.fill('zzzz-unavailable');
    assert.equal(await page.locator('.vault-stage').count(), 0);
    await input.fill(String(card));
    await choose('c-' + card);
    await click('#vault [data-vault-card]');
    await page.waitForSelector('#memoir[open][data-section=card] [data-card-save]:enabled');
    assert.equal(await page.evaluate(() => memoirCurrent.id), card);
    await press();
  }
  const replacement = await page.evaluate(() => {
    const item = [...vaultState.book.byId.values()].find((e) => e.earned && !vaultState.pins.includes(e.id));
    return item && { kind: item.kind, id: item.id };
  });
  if (replacement && initial.length === 4) {
    await tab(replacement.kind);
    await choose(replacement.id);
    await click('#vault [data-vault-pin]');
    await click('#vault-extra [data-vault-swap="0"]');
    assert.deepEqual(await pins(), [replacement.id, ...initial.slice(1)]);
  }
  await tab('case');
  await click('#vault [data-vault-pin]');
  const edited = initial.slice(1);
  assert.deepEqual(await pins(), edited);
  assert.equal(await page.evaluate(() => localStorage.getItem(vaultStorageKey()) == null), anonymous);
  await press();
  await page.waitForFunction(() => !vault.open && !vault.children.length && !vaultState);
  assert.ok(await page.locator(opener).evaluate((b) => document.activeElement === b));
  await click('header [data-page=home]');
  await click('main [data-vault=case]');
  assert.deepEqual(await pins(), edited);
  await page.reload();
  await click(opener);
  assert.deepEqual(await pins(), anonymous ? initial : edited);
  if (!anonymous) {
    await click('[data-vault-reset]');
    assert.deepEqual(await pins(), initial);
  }
  if (await page.locator('#vault [data-modes]').count()) {
    await tab('medals');
    const mode = await page.evaluate(() => modeList.find((m) => m.Key !== view.Key).Key);
    await click('#vault [data-modes]');
    await click(`#guide [data-mode="${mode}"]`);
    await page.waitForSelector(`html[data-theme="${mode}"] #vault[open] [data-vault-filter]`);
    assert.ok(await page.evaluate(() => vaultState.tab === 'medals' &&
      vaultState.pins.join() === vaultState.book.picks.join() &&
      [...vaultState.book.byId.values()].every((item) => item.rows.every((g) => queueOf(g).Mode === view.Key))));
  }
  assert.ok(await page.evaluate(() => vault.scrollWidth <= vault.clientWidth + 1));
  await click('[data-vault-close]');
  await page.close();
  assert.deepEqual(errors, []);
  return snapshot;
}

async function main() {
  const [, , file, anonymous] = process.argv;
  if (!file) throw Error('Pass the path to a generated annual report');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [lang, width] of [['zh', 1366], ['en', 360]]) {
      const expected = await inspect(browser, file, lang, width);
      if (anonymous) assert.deepEqual(await inspect(browser, anonymous, lang, width), expected);
    }
    console.log('Offline honors collection, evidence, replay, preferences and PNG checks passed in both languages.');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
