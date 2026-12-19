// Run with node --test annual/features.test.cjs. No browser or downloaded modules required.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const scripts = [
  'core/modes.js', 'core/app.js', 'story/story.js', 'story/chapters.js', 'stats/collections.js',
  'awards/honours.js', 'social/social.js', 'social/duo.js', 'awards/trophies.js', 'stats/lab.js',
  'overview/overview.js', 'core/themes.js', 'core/layouts.js', 'stats/explorer.js',
  'stats/history.js', 'stats/dashboard-facts.js', 'stats/dashboard.js', 'story/narrative.js',
  'core/motion.js', 'awards/awards.js', 'awards/ceremony.js', 'sharing/project.js', 'sharing/posters.js',
  'sharing/share.js', 'audio/score.js', 'audio/movements.js', 'audio/soundtrack.js',
  'audio/audio.js', 'scenes/prologue.js', 'scenes/scenes.js', 'overview/crest.js', 'stage/stage.js',
  'stage/foundry.js', 'stage/showcase.js', 'story/curation.js', 'stage/particles.js',
  'stage/stage-design.js', 'stage/studio.js', 'stage/backgrounds.js', 'scenes/cinema.js',
  'scenes/environments.js', 'story/mode-stories.js', 'story/insignia.js', 'story/personality.js',
  'social/memories.js', 'memories/memoir-facts.js', 'memories/memoir-play.js',
  'memories/memoir-card.js', 'memories/memoir.js', 'memories/chronicle-facts.js',
  'memories/chronicle.js', 'memories/gallery-facts.js', 'memories/gallery.js',
  'stats/analysis-facts.js', 'stats/analysis-charts.js', 'stats/analysis.js',
  'compare/compare-facts.js', 'compare/compare-views.js', 'compare/compare.js',
  'vault/vault-facts.js', 'vault/vault-art.js', 'vault/vault-views.js', 'vault/vault-print.js',
  'vault/vault.js', 'overview/lobby-facts.js', 'overview/lobby.js', 'story/story-arc.js',
  'story/story-index.js',
].map((name) => readFileSync(join(__dirname, 'viewer', name), 'utf8'))
  .join('\n');

function compute(games, contacts = [], inspect = null, extra = {}, hash = '') {
  const snapshot = {
    Contacts: contacts,
    Year: 2026,
    Region: 'EUW1',
    Art: { opening: 'sample', Jayce: 'sample', Jayce_2: 'sample', Bard: 'sample', Rumble: 'sample' },
    ChampionArt: JSON.parse(readFileSync(join(__dirname, 'assets', 'champion-art.json'))),
    Games: games.map((g) => ({ c: 1, date: '2026-03-01', hour: 21, minute: 0, a: [], i: [], ...g })),
    Catalog: { a101: ['First', 'A'], a102: ['Second', 'B'], a99: ['Third', 'C'], a88: [' ', ' '] },
    Lab: { Tags: { 101: ['damage', 'resilience'], 102: ['quest', 'economy'] }, CoreItems: [100, 200, 300] },
    Roles: { 1: 'mage', 2: 'fighter' },
    Collection: { Champions: [1, 2], Augments: [101, 102], Tiers: { 101: 'gold', 102: 'silver', 99: 'prismatic' } },
    ...extra,
  };
  const element = { addEventListener() {} };
  const document = {
    ...element,
    getElementById: () => ({ textContent: JSON.stringify(snapshot) }),
    querySelector: () => element,
  };
  const result = vm.runInNewContext(
    scripts +
      (inspect
        ? '\nJSON.stringify((' + inspect.toString() + ')())'
        : '\nJSON.stringify({albums, slotTotals, maxSlots, fullHands, wall: buildWall(), profile: styleProfile(),social,duos:[...duoReports.values()],badges:medals().map(({earned,value})=>({earned,value})),highlights:moments(),masked:(hiddenNames=true,social.people.map(nameOf))})'),
    { document, location: { hash }, URLSearchParams, TextDecoder },
  );
  return JSON.parse(result);
}

test('Reports default to English and honor explicit report and link languages', () => {
  const initial = (Language, hash) => compute([{}], [], () => lang, { Language }, hash);
  assert.equal(initial(), 'en');
  assert.equal(initial('zh'), 'zh');
  assert.equal(initial('zh', '#lang=en'), 'en');
  assert.equal(initial('en', '#lang=zh'), 'zh');
  assert.equal(initial('zh', '#lang=invalid'), 'zh');
});

test('ARAM-21 historical picks stay outside patch coverage and counts use distinct matches', () => {
  const r = compute([{ a: [99, 101, 101], c: 3 }, { a: [99] }]);
  assert.equal(r.albums.c.lit, 1);
  assert.equal(r.albums.a.lit, 1);
  assert.equal(r.albums.a.total, 2);
  assert.equal(r.albums.a.once, 1);
  assert.deepEqual(r.albums.a.older, [99]);
  assert.deepEqual(
    r.albums.a.rows.map((x) => x.n),
    [2, 1, 0],
  );
  assert.deepEqual(r.slotTotals, { prismatic: 2, gold: 2 });
  assert.equal(r.maxSlots, 3);
  assert.equal(r.fullHands.length, 1);
});

test('ARAM-22 record ties, short games, zero deaths and missing fields', () => {
  const { wall } = compute([
    { s: { seconds: 299, kills: 99, won: 1, deaths: 0, pentas: 1 } },
    { s: { seconds: 300, kills: 12, won: 1, deaths: 0, pentas: 1 } },
    { s: { seconds: 500, kills: 12, won: 1, pentas: 2 } },
    { s: { seconds: 800, won: 0, damage: 4000 } },
  ]);
  const card = (stat) => wall.find((r) => r.stat === stat);
  assert.equal(card('kills').value, '12');
  assert.equal(card('kills').hits.length, 2);
  assert.equal(card('seconds').value, '5:00');
  assert.equal(card('clean').value, 1);
  assert.equal(card('pentas').value, 1);
  assert.equal(card('pentas').hits.length, 2);
  assert.equal(card('day').hits.length, 4);
  assert.equal(card('gold'), undefined);
  assert.equal(wall.find((r) => r.name === 'Damage in a loss').value, '4,000');
});

test('ARAM-23 title, per-stat denominators, leap days and insufficient history', () => {
  const games = Array.from({ length: 10 }, (_, i) => ({
    hour: i < 3 ? 0 : 21,
    date: i === 0 ? '2024-03-01' : '2024-02-28',
    s: { seconds: 300, deaths: 3, damage: 10000, assists: 5, taken: i === 0 ? undefined : 10000 },
  }));
  const r = compute(games).profile;
  assert.equal(r.lead, 0);
  assert.equal(r.name, 'Midnight Catalyst');
  assert.equal(r.traits[0].matches.length, 10);
  assert.deepEqual(
    r.axes.map((x) => x.hits),
    [10, 0, 10, 9, 1, 2],
  );
  assert.deepEqual(
    r.axes.map((x) => x.total),
    [10, 10, 10, 9, 2, 3],
  );
  assert.equal(compute(games.slice(1)).profile.name, 'Evening Explorer');
  const sparse = compute([{}]);
  assert.equal(sparse.wall.length, 1);
  assert.equal(sparse.profile.axes[0].share, null);
  assert.equal(sparse.profile.axes[5].share, 1);
});
test('ARAM-26 current friends, repeat rivals, pairs, missing results and aliases', () => {
  const contacts = [
    { name: 'Same', friend: true },
    { name: 'Same', friend: true },
    { name: 'Rival' },
    { name: 'Other', friend: true },
  ];
  const games = Array.from({ length: 12 }, (_, i) => ({
    r: { a: i < 9 ? [0, 1] : [0], e: i <= 1 ? [2, 3] : [] },
    s: { won: i === 10 ? 0 : 1 },
  }));
  games.push({ r: { a: [], e: [0] } }, { r: { a: [1], e: [0] } }, { s: { won: 1 } });
  const { social: s, masked } = compute(games, contacts);
  assert.equal(s.covered.length, 14);
  assert.equal(s.together.length, 13);
  assert.deepEqual(
    s.sizes.map((g) => g.length),
    [1, 4, 9, 0, 0],
  );
  assert.equal(s.edges, 1);
  assert.equal(s.partners.length, 2);
  assert.equal(s.partners[0].ally.length, 12);
  assert.equal(s.rivals.length, 3);
  assert.equal(s.versus.length, 2);
  assert.equal(s.across.length, 4);
  assert.equal(s.golden.length, 1);
  assert.equal(s.golden[0].wins, 11);
  assert.equal(s.trouble[0].losses, 1);
  assert.equal(new Set(masked).size, 4);
  assert.ok(masked.every((label) => !label.includes('Same') && !label.includes('Other')));
});
test('ARAM-26 golden duo ties prefer larger samples and missing rosters are not solo', () => {
  const contacts = [{ friend: true }, { friend: true }];
  const games = Array.from({ length: 12 }, (_, i) => ({
    r: { a: i === 0 || i === 11 ? [0] : [0, 1], e: [] },
    s: { won: i % 2 },
  }));
  const { social: s } = compute(games, contacts);
  assert.equal(s.golden.length, 2);
  assert.equal(s.golden[0].results.length, 12);
  assert.equal(s.sizes[0].length, 0);
  assert.equal(compute([{}]).social.covered.length, 0);
});
test('ARAM-28 track each friend in ally order, shared results, calendar, nights and missing picks', () => {
  const games = [1, 1, undefined, 1, 0, 0, 1].map((won, i) => ({
    date: i < 2 ? '2026-03-02' : '2026-03-01',
    hour: i < 2 ? 4 : 5,
    s: { won },
    c: i === 6 ? 2 : 1,
    r: i === 6 ? { a: [0], e: [] } : i % 2 ? { a: [1, 0], c: [55, 81], e: [] } : { a: [0, 1], c: [81, 55], e: [] },
  }));
  games.splice(1, 0, { s: { won: 0 } });
  const {
    duos: [a, b],
  } = compute(games, [{ friend: true }, { friend: true }]);
  assert.equal(a.rows.length, 7);
  assert.equal(a.dark.length, 2);
  assert.equal(a.first[0].date, '2026-03-01');
  assert.equal(a.last[0].date, '2026-03-02');
  assert.equal(a.calendar.length, 2);
  assert.equal(a.busiest.length, 5);
  assert.equal(a.win.length, 2);
  assert.equal(a.loss.length, 2);
  assert.deepEqual(
    a.pairs.map((xs) => xs.length),
    [6],
  );
  assert.deepEqual(
    b.pairs.map((xs) => xs.length),
    [6],
  );
  assert.equal(a.pairable.length, 6);
  assert.deepEqual(
    a.reliable.map((xs) => xs.length),
    [5],
  );
  assert.equal(compute(games.slice(0, 6), [{ friend: true }, { friend: true }]).duos[0].reliable.length, 0);
});
test('ARAM-29 medal thresholds, distinct champions, transmute counting and missing data', () => {
  const { badges } = compute([
    {
      c: 350,
      a: [1237, 1238, 1243],
      s: { assists: 50, won: 1, kills: 50, deaths: 25, taken: 250000, gold: 40000 },
    },
    { c: 1, s: { deaths: 39, won: 0, topDamage: 1 } },
  ]);
  assert.equal(badges.length, 16);
  assert.equal(badges[5].value, 1);
  assert.equal(badges[6].earned, true);
  assert.equal(badges[8].earned, false);
  assert.equal(badges[9].earned, false);
  assert.equal(badges[10].earned, true);
  assert.deepEqual(badges[11], { earned: true, value: 25 });
  assert.equal(badges[15].earned, true);
  const games = Array.from({ length: 21 }, (_, i) => ({
    c: (i % 10) + 1,
    s: { won: 1, pentas: 2, taken: 250001, gold: 40001 },
  }));
  const result = compute(games).badges;
  assert.equal(result[8].earned, true);
  assert.equal(result[9].earned, true);
  assert.deepEqual(result[12], { earned: true, value: 10 });
  assert.equal(result[14].earned, true);
  const losing = (n, wins) =>
    compute(Array.from({ length: n }, (_, i) => ({ s: { won: Number(i < wins) } }))).badges[7];
  assert.equal(losing(20, 7).earned, false);
  assert.equal(losing(25, 10).earned, false);
  assert.equal(losing(21, 8).earned, true);
  const missing = compute([{}]).badges;
  for (const id of [0, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15]) assert.equal(missing[id].value, null);
});
test('ARAM-30 Berlin evening streaks cross midnight, end at five and include short wins only for streaks', () => {
  const { highlights } = compute([
    { hour: 5, date: '2026-03-02', s: { won: 1, seconds: 301 } },
    { hour: 4, date: '2026-03-02', s: { won: 1, seconds: 299 } },
    { hour: 23, s: { won: 1, seconds: 300 } },
    { hour: 18, s: { won: 1, seconds: 305 } },
    { hour: 17, s: { won: 1, seconds: 302 } },
    { hour: 3, s: { won: 0, seconds: 299, kills: 99 } },
    { hour: 2, s: { won: 0, seconds: 310, kills: 14 } },
  ]);
  const event = (name) => highlights.find((m) => m.name === name);
  assert.equal(event('One winning night').rows.length, 3);
  assert.equal(event('Quick victory').metric, '5:00');
  assert.equal(event('Last stand').metric, '14 kills');
  assert.equal(event('The long game').metric, '5:10');
  assert.equal(compute([{}]).highlights.length, 0);
});
test('ARAM-31 use per-champion medians, include five minutes and zero, ignore results and sparse baselines', () => {
  const make = (c, a, dpm, seconds = 300) => ({
    c,
    a,
    s: { seconds, damage: dpm === null ? undefined : (dpm * seconds) / 60 },
  });
  const games = [
    ...Array.from({ length: 5 }, () => make(1, [101, 101], 130)),
    ...Array.from({ length: 5 }, () => make(2, [101], 270, 600)),
    ...[0, 90, 110, 300].map((v) => make(1, [102], v)),
    ...[80, 200, 400].map((v) => make(2, [102], v)),
    make(1, [101], 200, 299),
    make(1, [101], null),
    make(3, [101], 999),
    make(3, [102], 10),
    make(3, [102], 20),
    make(1, [], 9999),
  ];
  const inspect = () => {
    const rows = lab.entries('single'),
      r = rows.find((x) => x.key === '101'),
      m = lab.measure(r, 'damage');
    return {
      n: m.n,
      used: m.used,
      median: m.median,
      gap: m.gap,
      first: m.controls.get(1),
      second: m.controls.get(2),
      none: m.controls.get(3),
      missing: lab.measure(r, 'assists').gap,
      rank: labRanking(rows, 'damage', 'up').map((x) => x.key),
    };
  };
  const expected = {
    n: 11,
    used: 10,
    median: 270,
    gap: 50,
    first: { n: 4, mid: 100 },
    second: { n: 3, mid: 200 },
    none: null,
    missing: null,
    rank: ['101'],
  };
  assert.deepEqual(compute(games, [], inspect), expected);
  assert.deepEqual(
    compute(
      games.map((g) => ({ ...g, s: { ...g.s, won: 1 } })),
      [],
      inspect,
    ),
    expected,
  );
  assert.equal(compute(games.slice(1), [], inspect).gap, null);
});
test('ARAM-32 count each unordered pair once, require two eligible picks and hide unnamed rankings', () => {
  const games = Array.from({ length: 5 }, (_, i) => ({
    a: i % 2 ? [102, 101, 101] : [101, 102],
    s: { seconds: 600, damage: 12000 },
  }));
  games.push(...Array.from({ length: 3 }, () => ({ a: [102, 99], s: { seconds: 600, damage: 18000 } })), {
    a: [99],
    s: { seconds: 600, damage: 30000 },
  });
  const r = compute(games, [], () => {
    const rows = lab.entries('pair'),
      a = rows.find((x) => x.key === '101-102');
    return [
      a.rows.length,
      lab.measure(a, 'damage').gap,
      labRanking(rows, 'damage', 'down').length,
      labSearch(a, 'first 102'),
      labNamed({ ids: [88], kind: 'a' }),
    ];
  });
  assert.deepEqual(r, [5, -600, 1, true, false]);
});
test('ARAM-33 Transmute types, tier coverage and overlapping preference tags', () => {
  const sample = compute(
    [{ a: [1237, 1237, 1243] }, { a: [99, 99] }, { a: [101, 102] }, { a: [99, 80000] }, {}],
    [],
    () => {
      const get = (mode, key) => lab.entries(mode).find((r) => r.key === key);
      return [
        lab.pickCount,
        lab.rolls.length,
        get('chance', 'any').picks,
        lab.known,
        lab.peak,
        get('chance', 'prism2').rows.length,
        get('style', 'damage').picks,
        get('style', 'survival').picks,
        get('style', 'growth').picks,
        get('style', 'chance').picks,
        get('style', 'unknown').picks,
      ];
    },
  );
  assert.deepEqual(sample, [7, 1, 2, 2, 2, 1, 1, 1, 1, 2, 3]);
});
test('ARAM-34 hero and inventory comparisons separate common matches, ignore cheap items and limit small samples', () => {
  const games = [
    ...[1, 2, 3, 4].map((n) => ({ i: [100, 200, 100, 99], a: [101], s: { seconds: 300, damage: n * 500 } })),
    { i: [300, 100], a: [102], s: { seconds: 600, damage: 4000 } },
    { i: [300, 200, 100], a: [101, 102], s: { seconds: 600, damage: 99999 } },
    { c: 2, i: [100, 300], a: [101] },
    { i: [100, 100, 99], a: [] },
  ];
  const actual = compute(games, [], () => {
    const builds = lab.entries('build', 1),
      picks = lab.entries('hero', 1);
    const split = labSplit(
      builds.find((r) => r.key === '100-200'),
      builds.find((r) => r.key === '100-300'),
    );
    return [
      builds.length,
      split.map((g) => g.length),
      labSplit(...picks).map((g) => g.length),
      labSide(split[0], 'damage'),
      labSide(split[1], 'damage'),
      lab.entries('build', 2).length,
    ];
  });
  assert.deepEqual(actual, [3, [4, 1, 1], [4, 1, 1], { n: 4, median: 250 }, { n: 1, median: null }, 1]);
});
test('ARAM-31 preserve the sign of a small comparison without presenting missing data as zero', () => {
  const values = compute([{}], [], () => [
    labNumber(-0.13, 'taken', true),
    labNumber(0.0012, 'assists', true),
    labNumber(0, 'assists', true),
    labNumber(null, 'damage', true),
  ]);
  assert.deepEqual(values, ['-0.1', '+0.001', '0', '—']);
});

const named = (Key, Label = Key) => ({ Key, Label, Names: [Key, Key + '-zh'], Short: [Key, Key + '-s'] });
const severalModes = {
  Rankings: { Enemy: null },
  Builds: { 22: { Self: 1 } },
  Modes: [
    { ...named('mayhem', 'Mayhem'), Rankings: { Enemy: [1] }, Builds: { 22: { Self: 1 } } },
    { ...named('ranked'), Rankings: { Enemy: [2] } },
    { ...named('arena', 'Arena'), Rankings: { Enemy: [3] } },
    { ...named('clash'), Rankings: { Enemy: [4] } },
  ],
  Queues: {
    2400: { Names: ['Mayhem queue', ''], Mode: 'mayhem', Pace: 'mayhem' },
    420: { Names: ['Solo', ''], Mode: 'ranked', Pace: 'rift' },
    440: { Names: ['Flex', ''], Mode: 'ranked', Pace: 'rift' },
    1700: { Names: ['Arena queue', ''], Mode: 'arena', Pace: 'arena' },
    700: { Names: ['Clash', ''], Mode: 'clash', Pace: 'rift' },
  },
};
test('ARAM-38 filter one mode, keep its standings and fall back to every mode', () => {
  const games = [{ q: 2400 }, { q: 420 }, { q: 440 }, { q: 1700, s: { won: 0, placement: 13 } }, { q: 700 }];
  const inspect = () => [
    view.Key,
    games.length,
    data.Rankings.Enemy,
    !!data.Builds,
    queueLabel(games[0]),
    outcome(games.at(-1)),
    modeKicker(),
    gamesEnglish(),
  ];
  const at = (hash, list = games) => compute(list, [], inspect, severalModes, hash);
  assert.deepEqual(at(''), ['all', 5, null, true, 'Mayhem queue', '', 'ALL MODES', 'games']);
  assert.deepEqual(at('#mode=nothing')[0], 'all');
  assert.deepEqual(at('#mode=custom'), at(''));
  assert.deepEqual(at('#mode=ranked&lang=en'), ['ranked', 2, [2], false, 'Solo', '', 'RANKED', 'ranked games']);
  assert.deepEqual(at('#mode=arena'), ['arena', 1, [3], false, '', '13th', 'ARENA', 'Arena games']);
  const single = { ...severalModes, Modes: severalModes.Modes.slice(1, 2) };
  assert.equal(compute([{ q: 420 }], [], () => view.Key + modeControl(), single), 'ranked');
});
test('ARAM-101 a retired mode link opens the filtered recap and cannot select or share custom games', () => {
  const rows = [{ q: 2400 }, { q: 420 }, { q: 700 }, { q: 1700 }];
  const inspect = () => {
    const groups = modeRows();
    const copy = anonymousSnapshot(data, view.Key, lang);
    return [view.Key, groups.map(({ m, list }) => [m.Key, list.length]), modeButtons(groups),
      copy.StartMode, copy.Games.length, copy.Modes.map((m) => m.Key)];
  };
  const [key, counts, menu, start, size, shared] = compute(rows, [], inspect, severalModes, '#mode=custom');
  assert.equal(key, 'all');
  assert.deepEqual(counts, [['all', 4], ['mayhem', 1], ['ranked', 1], ['arena', 1], ['clash', 1]]);
  assert.doesNotMatch(menu, /data-mode="custom"/);
  assert.equal(start, 'all');
  assert.equal(size, 4);
  assert.deepEqual(shared, ['mayhem', 'ranked', 'arena', 'clash']);
});

test('ARAM-39 keep the Mayhem album and lab apart from other modes', () => {
  const play = (q, a, n, damage) => Array.from({ length: n }, () => ({ q, a, s: { seconds: 600, damage } }));
  const games = [
    ...play(2400, [101], 10, 30000),
    ...play(2400, [102], 3, 20000),
    ...play(1700, [99], 4, 1000),
    ...play(420, [], 5, 1000),
  ];
  const inspect = () => [
    albums.a.lit,
    albums.a.older.length,
    ranks.a.length,
    augmentGames.length,
    labGames.length,
    lab.measure(
      lab.entries('single').find((r) => r.key === '101'),
      'damage',
    ).gap,
  ];
  assert.deepEqual(compute(games, [], inspect, severalModes), [2, 0, 3, 17, 13, 1000]);
  const other = () => [mayhemGames.length, labGames.length, hasAugments, lab.withAug.length, labName()];
  assert.deepEqual(compute(games, [], other, severalModes, '#mode=ranked'), [0, 5, false, 0, 'Build lab']);
  assert.deepEqual(compute(games, [], other, severalModes, '#mode=arena'), [0, 4, true, 4, 'Augment lab']);
  assert.deepEqual(compute(games.slice(13), [], other, severalModes), [0, 0, true, 0, 'Build lab']);
});
test('ARAM-40 judge each game by the pace of its mode and adapt the medals', () => {
  const stats = { seconds: 600, damage: 8000, taken: 9000, assists: 3, deaths: 3, kills: 20, gold: 20001 };
  const row = (q) => ({ q, s: stats, i: [1, 2, 3, 4, 5, 6] });
  const games = [row(2400), row(420), row(420)];
  const inspect = () => [
    styleProfile()
      .axes.slice(0, 4)
      .map((a) => a.hits),
    styleProfile().axes[0].rule,
    medals().map((m) => m.goal),
    medals().filter((m) => ['hex', 'calendar', 'target'].includes(m.icon)).map((m) => m.title + m.earned),
  ];
  const all = compute(games, [], inspect, severalModes);
  assert.deepEqual(all[0], [2, 1, 2, 2]);
  assert.equal(all[1], 'At least the damage pace of each mode');
  assert.deepEqual(all[2], [10, 10, 3, 6, 100, 100, 1, 21, 250001, 40001, 50, 25, 10, 125, 10, 50]);
  const ranked = compute(games, [], inspect, severalModes, '#mode=ranked');
  assert.equal(ranked[1], 'At least 600 damage to champions per minute');
  assert.deepEqual(ranked[2], [10, 10, 3, 6, 100, 100, 1, 21, 60001, 20001, 25, 12, 10, 125, 10, 20]);
  assert.deepEqual(ranked[3], ['One more gamefalse', 'Full housetrue', 'Regularfalse', 'Killing machinetrue']);
});
test('ARAM-41 default overview shares title and mode scope, including missing durations', () => {
  const games = [
    { q: 2400, c: 126, s: { seconds: 3600, won: 1, kills: 18 } },
    { q: 420, c: 126, s: { seconds: 1800, won: 1 } },
    { q: 1700, s: { placement: 3 } },
    { q: 700, s: { seconds: 120, kills: 100 } },
  ];
  const inspect = () => {
    const markup = annualOverview();
    const profile = styleProfile();
    return [page, coverArt(), coverStats(), markup.includes(profile.period + '<span>' + profile.role),
      (markup.match(/data-mode="/g) || []).length, markup.includes('data-winning-run'),
      markup.includes('<strong>18</strong>'), hiddenNames];
  };
  const at = (hash) => compute(games, [], inspect, severalModes, hash);
  assert.deepEqual(at(''), ['overview', 'Jayce', [
    ['4', 'Games played'], ['1.5', 'Hours in game · 3 matches'], ['1', 'Active days'],
    ['2', 'Champions'], [4, 'Modes played'],
  ], true, 4, true, true, false]);
  const arena = at('#mode=arena&masked=1');
  assert.deepEqual(arena[2], [['1', 'Games played'], ['1', 'Active days'], ['1', 'Champions'], ['3rd', 'Best finish']]);
  assert.equal(arena[4], 0);
  assert.equal(arena[7], true);
  assert.equal(at('#mode=mayhem')[1], 'Jayce_2');
  assert.equal(at('#mode=ranked&page=a')[0], 'home');
  assert.equal(at('#page=story')[0], 'story');
  assert.equal(at('#page=invalid')[0], 'overview');
});
test('ARAM-42 shortcuts, illustrations and highlights adapt to sparse and legacy records', () => {
  const old = compute([{ c: 900 }], [], () => annualOverview());
  assert.match(old, /data-award="0"/);
  assert.match(old, /data-album="c"/);
  assert.doesNotMatch(old, /year-modes|data-lab=|data-duo-list|data-album="a"|undefined/);
  const partner = { friend: true, name: 'Private nickname' };
  const pair = compute([{ c: 126, a: [101], r: { a: [0], e: [] } }], [partner], () => annualOverview());
  assert.match(pair, /data-duo="0"/);
  assert.match(pair, /data-album="a"/);
  assert.match(pair, /data-lab="single"/);
  assert.doesNotMatch(pair, /Private nickname/);
});

test('ARAM-43 each mode has embedded artwork, distinct accents and readable text', () => {
  const { Modes } = JSON.parse(readFileSync(join(__dirname, 'assets', 'modes.json')));
  const themes = compute([{}], [], () => modeThemes);
  const keys = ['all', ...Modes.map((m) => m.Key)];
  assert.deepEqual(Object.keys(themes).sort(), keys.sort());
  assert.equal(new Set(Object.values(themes).map((theme) => theme.accent)).size, keys.length);
  const rgb = (hex) => hex.slice(1).match(/../g).map((s) => parseInt(s, 16) / 255);
  const luminance = (values) => values.reduce((total, x, i) => total + [0.2126, 0.7152, 0.0722][i] *
    (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), 0);
  const contrast = (light, dark) => (luminance(light) + 0.05) / (luminance(dark) + 0.05);
  for (const [k, { accent, night, ink, art }] of Object.entries(themes)) {
    assert.ok(readFileSync(join(__dirname, 'assets', 'images', art + '.webp')).length > 1000, k);
    assert.ok(contrast(rgb(accent), rgb(night)) >= 4.5, k);
    assert.ok(contrast(rgb(accent).map((x) => 0.84 + x * 0.16), rgb(ink)) >= 4.5, k);
  }
  assert.equal(compute([{}], [], () => modeTheme.art), themes.mayhem.art);
  assert.equal(compute([{}], [], () => themeFor('future').art), themes.other.art);
});

test('ARAM-44 independent queue results, winning streaks, placements and history', () => {
  const rows = [
    { q: 2400, a: [101, 101, 102] }, { q: 2400, a: [101, 99] },
    { q: 420, s: { won: 1 } }, { q: 420, s: { won: 1 } }, { q: 440 }, { q: 440, s: { won: 0 } },
    { q: 1700, s: { placement: 7 } }, { q: 1700 }, { q: 1700, s: { placement: 2 } },
  ];
  const at = (key) => compute(rows, [], () => {
    const f = modeFeature();
    return f && [f.first, f.second, f.rows.map((r) => [r.title, r.detail]), modeMetric()[0]];
  }, severalModes, '#mode=' + key);
  assert.equal(at('all'), null);
  const mayhem = at('mayhem');
  assert.equal(mayhem[0], '3');
  assert.deepEqual(mayhem[2][0], ['First', '2 matches']);
  assert.deepEqual(at('ranked'), ['Best run', '2 wins', [['Solo', '2 matches · 2W 0L'], ['Flex', '2 matches · 0W 1L']], 2]);
  const arena = at('arena');
  assert.equal(arena[1], '2nd');
  assert.deepEqual(arena[2].map((r) => r[0]), ['7th', '2nd']);
  assert.equal(arena[3], 2);
  assert.equal(compute([{ q: 1700 }], [], () => modeFeature().title, severalModes, '#mode=arena'), 'Queue results');
});

test('ARAM-44 count only complete social rosters and known five-minute performances', () => {
  const extra = {
    ...severalModes, Modes: [...severalModes.Modes, named('aram')],
    Queues: { ...severalModes.Queues, 450: { Names: ['ARAM', 'ARAM'], Mode: 'aram', Pace: 'aram' } },
  };
  const games = [
    { q: 700 }, { q: 700, r: { a: [], e: [] } }, { q: 700, r: { a: [0], e: [] } },
    { q: 450, s: { seconds: 299, assists: 20 } }, { q: 450, s: { seconds: 300, assists: 5 } },
    { q: 450, s: { seconds: 400 } },
  ];
  const feature = (k) => compute(games, [{ friend: true, name: 'Private nickname' }],
    () => modeFeature(), extra, '#mode=' + k);
  const clash = feature('clash');
  assert.equal(clash.second, '1 match');
  assert.deepEqual(clash.rows.map((r) => r.detail), ['1 match', '1 match']);
  assert.doesNotMatch(JSON.stringify(clash), /Private nickname/);
  const aram = feature('aram');
  assert.equal(aram.first, '5');
  assert.equal(aram.rows.length, 1);
});

test('ARAM-45 chapter layouts survive translation and missing chapters', () => {
  const rows = [
    { a: [101, 102], s: { won: 1, seconds: 400, kills: 12, damage: 5000 } },
    { a: [101, 102], s: { won: 0, seconds: 350 } },
  ];
  const inspect = () => {
    const slides = chapters();
    lang = 'zh';
    return {
      layouts: slides.map((slide) => slide.layout),
      translated: chapters().map((slide) => slide.layout),
      html: slides.map(storySpread).join(''),
    };
  };
  const extra = { Rankings: {}, Failed: 0, Pending: 0 };
  const full = compute(rows, [], inspect, extra);
  assert.deepEqual([...new Set(full.layouts)].sort(),
    ['collection', 'comparison', 'cover', 'hero', 'number', 'ranking', 'record', 'timeline']);
  const sparse = compute([{}], [], inspect, extra);
  assert.ok(sparse.layouts.length < full.layouts.length);
  for (const result of [full, sparse]) {
    assert.deepEqual(result.layouts, result.translated);
    assert.equal(result.layouts[0], 'cover');
    assert.equal(result.layouts.at(-1), 'cover');
    assert.equal(result.layouts.filter((layout) => layout === 'timeline').length, 2);
    assert.doesNotMatch(result.html, /undefined|NaN|Infinity/);
    assert.equal(result.html.match(/<h1>/g).length, result.layouts.length);
  }
});

test('ARAM-46 timelines include zeroes and previews include only recorded reference picks', () => {
  const result = compute([{ a: [101, 99] }, { a: [101] }], [], () => ({
    clock: timeline(hours, hours.map((_, i) => pad(i)), peakHour),
    calendar: timeline(monthly, months(), peakMonth),
    picks: albumPreview(albums.a),
    empty: albumPreview(albumOf('c', [2])),
  }));
  assert.equal(result.clock.match(/role="radio"/g).length, 24);
  assert.equal(result.calendar.match(/role="radio"/g).length, 12);
  assert.match(result.clock, /<output>21:00 · 2 matches<\/output>/);
  assert.match(result.clock, /00:00 · 0 matches/);
  assert.match(result.calendar, /<output>Mar · 2 matches<\/output>/);
  for (const html of [result.clock, result.calendar]) {
    assert.equal(html.match(/aria-checked="true" tabindex="0"/g).length, 1);
  }
  assert.match(result.picks, /data-key="a" data-id="101" title="First · 2 matches"/);
  assert.doesNotMatch(result.picks, /data-id="(99|102)"/);
  assert.equal(result.empty, '');
});

test('ARAM-47 rank distinct match picks with independent result and KDA samples', () => {
  const rows = [
    { c: 1, i: [20, 20], s: { won: 1, kills: 5, assists: 5, deaths: 0 } },
    { c: 1, i: [20], s: { won: 0, kills: 200 } },
    { c: 1, i: [20], s: { kills: 2, assists: 4, deaths: 4 } },
    { c: 2, i: [30], s: { won: 1, kills: 7, assists: 2, deaths: 0 } },
    { c: 3, i: [40] },
  ];
  const actual = compute(rows, [], () => {
    const ids = (term, min, sort, ascending = false) =>
      rankedPicks('c', term, min, sort, ascending).map(r => r.id);
    return {
      summary: pickRows('i').map(r => [r.id, r.matches, r.rate, r.ratio]),
      rate: ids('', 1, 'rate'),
      ratio: ids('', 1, 'ratio', true),
      enough: ids('', 2, 'matches'),
      alias: ids(' ALIAS ', 1, 'matches'),
      numeric: ids('3', 1, 'matches'),
      original: ranks.c,
    };
  }, { Catalog: { c2: ['Second', 'Name', '', 'Alias'] } });
  assert.deepEqual(actual.summary, [[20, 3, .5, 4], [30, 1, 1, 9], [40, 1, null, null]]);
  assert.deepEqual(actual.rate, [2, 1, 3]);
  assert.deepEqual(actual.ratio, [1, 2, 3]);
  assert.deepEqual(actual.enough, [1]);
  assert.deepEqual(actual.alias, [2]);
  assert.deepEqual(actual.numeric, [3]);
  assert.deepEqual(actual.original, [[1, 3], [2, 1], [3, 1]]);
});

test('ARAM-48 year grid uses recorded local dates, leap days and two-hour bands', () => {
  const rows = [
    { date: '2024-02-29', hour: 23 }, { date: '2024-02-29', hour: 22 },
    { date: '2024-02-01', hour: 21 }, { date: '2024-01-31', hour: 23 },
  ];
  const actual = compute(rows, [], () => {
    month = 1;
    const dates = calendarDays(data.Year);
    const feb = selectedMonth();
    month = 2;
    return [
      dates.length, dates[59], dates.at(-1).key, calendarDays(2025).length,
      selectedMonth().length, feb.length, historyMatches('band', 11, feb).length,
      historyMatches('day', '2024-02-29', games).length,
      (activityCalendar().match(/data-day=/g) || []).length,
    ];
  }, { Year: 2024 });
  assert.deepEqual(actual, [
    366, { key: '2024-02-29', week: 8, day: 3, n: 2 }, '2024-12-31', 365, 0, 3, 2, 2, 3,
  ]);
});

test('ARAM-49 match history respects scope, unknown outcomes and related picks', () => {
  const rows = [
    { q: 2400, a: [101, 102, 102], s: { won: 1 } },
    { q: 2400, a: [101], s: { won: 0 } },
    { q: 2400, a: [101], s: { kills: 0 } },
    { q: 1700, a: [101], s: { placement: 1, won: 1 } },
  ];
  const result = compute(rows, [], () => {
    const list = historyMatches('a', 101, mayhemGames);
    const filters = historyFilters(list);
    return {
      groups: filters.map(([key, , n]) => [key, n, filterMatches(list, key).length]),
      extras: relatedPicks('a', 101, list).find(r => r.key === 'a').rows,
      all: historyMatches('a', 101, games).length,
      placement: matchRow(games.at(-1)),
      unknown: matchRow(list.at(-1)),
    };
  }, severalModes);
  assert.deepEqual(result.groups, [['all',3,3], ['win',1,1], ['loss',1,1], ['unknown',1,1]]);
  assert.deepEqual(result.extras, [[102, 1]]);
  assert.equal(result.all, 4);
  assert.match(result.placement, /1st/);
  assert.match(result.unknown, /record unknown/);
  assert.doesNotMatch(result.unknown, /Loss|undefined|NaN/);
});

test('ARAM-50 motion follows the system unless an explicit choice is available', () => {
  const state = () => ({
    choice: motionChoice,
    defaults: [motionEnabled(null, true), motionEnabled(null, false)],
    overrides: [motionEnabled('on', true), motionEnabled('off', false)],
    button: motionControl(),
  });
  const normal = compute([{}], [], state, {}, '#motion=unexpected');
  assert.equal(normal.choice, null);
  assert.deepEqual(normal.defaults, [false, true]);
  assert.deepEqual(normal.overrides, [true, false]);
  assert.match(normal.button, /aria-pressed="true" title="Turn motion off"/);
  const disabled = compute([{}], [], state, {}, '#mode=mayhem&motion=off');
  assert.match(disabled.button, /aria-pressed="false" title="Turn motion on"/);
});

test('ARAM-51 roll each vertical strip through consecutive digits before starting the next', () => {
  const values = compute([{}], [], () => {
    let delay = 60;
    return ['508', '12,345', '50.90%', '0.2', '1', '0', '0.00%', '12:30', '2h', '-', 'NaN', '1,23'].map((text, i) => {
      const steps = numberSteps(text, delay, i === 0);
      if (steps) delay = steps.next;
      return steps;
    });
  });
  assert.deepEqual(values.slice(0, 5).map(({ digits }) => digits.map((step) => step.digit)), [
    ['5', '0', '8'], ['1', '2', ',3', '4', '5'], ['5', '0', '.9', '0%'], ['0', '.2'], ['1'],
  ]);
  assert.ok(values.slice(5).every((steps) => steps === null));
  assert.deepEqual(values[0].digits.map((step) => step.frames), [
    [2, 3, 4, 5], [7, 8, 9, 0], [5, 6, 7, 8],
  ]);
  let end = 0;
  for (const { digits, duration } of values.slice(0, 5)) {
    for (const { digit, frames, start } of digits) {
      assert.ok(frames.length >= 3);
      assert.equal(String(frames.at(-1)), digit.match(/\d/)[0]);
      assert.ok(frames.every((v, i) => !i || v === (frames[i - 1] + 1) % 10));
      assert.ok(start >= end && duration > 0);
      end = start + duration;
    }
  }
});

test('ARAM-52 only earned medals receive decorative reveal effects', () => {
  const [earned, locked] = compute([{}], [], () =>
    [true, false].map((earned) => badgeIcon({ ...medals()[0], earned })),
  );
  assert.match(earned, /class="medal-flare" aria-hidden="true"/);
  assert.doesNotMatch(earned, /dim/);
  assert.match(locked, /dim/);
  assert.doesNotMatch(locked, /medal-flare/);
});

test('ARAM-53 personalize the letter with scoped outcomes, champion names and start times', () => {
  const rows = Array.from({ length: 11 }, (_, i) => ({
    q: 2400, hour: i < 4 ? 1 : 21, a: [101], s: i === 10 ? {} : { won: Number(i < 6) },
  }));
  rows.unshift({ q: 420, c: 2, s: { won: 1 } }, { q: 420, c: 2, s: { won: 1 } });
  const inspect = () => {
    const profile = styleProfile();
    return [letterGreeting(profile), rhythmLine(profile), championLine(), modeLine(), farewell()];
  };
  const at = (key) => compute(rows, [], inspect, severalModes, '#mode=' + key);
  const mayhem = at('mayhem');
  assert.equal(mayhem[0], 'To the night owl');
  assert.match(mayhem[1], /4 of your 11/);
  assert.match(mayhem[2], /11 matches.*6W · 4L.*60.0%/);
  assert.match(mayhem[3], /First.*11 matches/);
  const ranked = at('ranked');
  assert.match(ranked[3], /2-win|2 wins/);
  assert.doesNotMatch(ranked.join(''), /60\.0%|First<|night owl/);
  assert.match(at('all')[4], /#1.*#2/);
  assert.doesNotMatch(compute(rows.slice(3), [], () => championLine(), severalModes), /%/);
});

test('ARAM-53 illustrate a title with a complete performance and compare known results only', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    c: 1, s: { seconds: 600, assists: 10 + i, won: 1 },
  }));
  const others = Array.from({ length: 10 }, (_, i) => ({ c: i + 2, s: { seconds: 500, won: i % 2 } }));
  const inspect = () => [coverLine(styleProfile()), championLine()];
  const result = compute([...rows, ...others, { c: 3, s: { seconds: 50, assists: 100 } }], [], inspect);
  assert.match(result[0], /19 assists/);
  assert.match(result[1], /100.0%.*50.0%/);
  assert.doesNotMatch(compute([...rows, ...others.slice(1)], [], inspect)[1], /other champions/);
});

test('ARAM-54 choose a recorded highlight without inferring wins or using short performances', () => {
  const rows = [
    { q: 1700, s: { placement: 2 } },
    { q: 2400, c: 3, s: { seconds: 480, pentas: 2 } },
    { q: 2400, c: 2, s: { seconds: 300, pentas: 1 } },
    { q: 2400, c: 1, s: { seconds: 299, pentas: 1, damage: 90000 } },
  ];
  const inspect = () => [letterMemory().game.c, letterMemory().caption, modeLine()];
  const mayhem = compute(rows, [], inspect, severalModes, '#mode=mayhem');
  assert.equal(mayhem[0], 2);
  assert.match(mayhem[1], /pentakill/);
  const arena = compute(rows, [], inspect, severalModes, '#mode=arena');
  assert.match(arena[1], /2nd/);
  assert.doesNotMatch(arena.join(''), /won|win rate|pentakill/);
  assert.equal(compute(rows.slice(-1), [], inspect)[1], 'Latest recorded game');
});

test('ARAM-55 recovery uses consecutive results in order and breaks at unknown outcomes', () => {
  const read = (sequence) => compute([...sequence].map((r, i) => ({
    c: i + 1, s: r === '?' ? {} : { won: Number(r) },
  })).reverse(), [], () => recovery && [recovery.losses.map((g) => g.c), recovery.wins.map((g) => g.c)]);
  assert.equal(read('00111'), null);
  assert.equal(read('0001'), null);
  assert.equal(read('000?11'), null);
  assert.equal(read('0001?1'), null);
  assert.deepEqual(read('0001100011'), [[6, 7, 8], [9, 10]]);
  assert.deepEqual(read('00011100011'), [[1, 2, 3], [4, 5, 6]]);
  assert.deepEqual(read('000011000111'), [[1, 2, 3, 4], [5, 6]]);
});

test('ARAM-56 one-game letters and endings use localized, escaped facts with no player identity', () => {
  const inspect = () => {
    const read = () => {
      const slides = chapters();
      return [slides[1].heading, slides[1].detail, slides.at(-1).lead, !!recovery];
    };
    const en = read();
    lang = 'zh';
    return [en, read()];
  };
  const [en, zh] = compute([{}], [{ name: 'Private nickname' }], inspect, {
    Rankings: {}, Failed: 0, Pending: 0, Catalog: { c1: ['A <B>', 'C & D'] },
  });
  assert.match(en[1], /data-memory/);
  assert.match(en[2], /A &lt;B&gt;/);
  assert.match(zh[2], /C &amp; D/);
  assert.notEqual(en[0], zh[0]);
  assert.equal(en[3], false);
  assert.doesNotMatch(JSON.stringify([en, zh]), /Private nickname|undefined|NaN|win rate/);
});

test('ARAM-57 overview and story launch the ceremony without changing the existing medals', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    c: i % 2 + 1, s: { seconds: 600, won: 1, pentas: 1, damage: 2000, assists: 2, kills: 12 },
  }));
  const result = compute(rows, [], () => {
    const before = JSON.stringify(medals());
    const awards = ceremonyAwards();
    const room = chapters().find((s) => s.title === ceremonyTitle());
    return {
      entry: annualOverview().includes('data-ceremony') && room.lead.includes('data-ceremony'),
      gallery: room.detail.includes('data-medals="all"'),
      same: JSON.stringify(medals()) === before,
      titles: awards.map((a) => a.title),
      earned: awards.at(-1).medal.earned,
      tier: awards.at(-1).medal.tier,
      valid: awards.every((a) => a.rows.length && a.rows.every((g) => games.includes(g)) && medalPaths[a.icon]),
    };
  }, { Rankings: {}, Failed: 0, Pending: 0 });
  assert.ok(result.entry && result.gallery && result.same && result.earned && result.valid);
  assert.equal(result.tier, 3);
  assert.equal(result.titles.length, 5);
  assert.equal(new Set(result.titles).size, 5);
});

test('ARAM-58 mode awards count distinct modes and matches, ranked runs and tied Arena placements', () => {
  const games = [
    { q: 2400, c: 1, a: [101, 101] }, { q: 2400, c: 2, a: [101, 102] },
    { q: 420, c: 2, s: { won: 1 } }, { q: 440, c: 2, s: { won: 1 } },
    { q: 420, c: 1 }, { q: 420, c: 1, s: { won: 1 } },
    { q: 1700, c: 1, s: { placement: 2 } }, { q: 1700, c: 3, s: { placement: 2 } },
    { q: 1700, c: 3, s: { placement: 4 } },
  ];
  const read = (key) => compute(games, [], () => {
    const a = modeAward();
    return [a.title, a.metric, a.rows.map((g) => g.c), a.rows.every((g) => games.includes(g))];
  }, severalModes, '#mode=' + key);
  assert.deepEqual(read('all'), ['Across the map', '3 modes', [1, 1, 1, 1], true]);
  assert.deepEqual(read('ranked'), ['Ranked momentum', '2 straight wins', [2, 2], true]);
  assert.deepEqual(read('mayhem'), ['Favorite augment', '2 matches', [1, 2], true]);
  assert.deepEqual(read('arena'), ['Arena peak', '2 finishes', [1, 3], true]);
});

test('ARAM-59 award records keep every tie, skip short matches and retain the newest winner', () => {
  const games = [
    { c: 1, s: { seconds: 299, assists: 50 } },
    { c: 2, s: { seconds: 300, assists: 17 } },
    { c: 3, s: { seconds: 600, assists: 17, kills: 0 } },
    { c: 4, s: { seconds: 500 } },
  ];
  const result = compute(games, [], () => {
    const a = performanceAward('assists');
    return [a.portrait, a.metric, a.rows.map((g) => g.c), performanceAward('kills'), performanceAward('damage'),
      ceremonyAwards().some((award) => award.medal)];
  });
  assert.deepEqual(result, [2, '17 assists', [2, 3], null, null, false]);
});

test('ARAM-60 sparse ceremonies offer a localized keepsake with no private names or invented outcomes', () => {
  const read = () => {
    const en = ceremonyAwards();
    lang = 'zh';
    const zh = ceremonyAwards();
    return [en.length, en[0].title, zh[0].title, en[0].winner, en[0].rows[0] === firstGame, en[0].speech];
  };
  const result = compute([{}], [{ name: 'Private nickname' }], read, { Catalog: { c1: ['A <B>', 'C'] } });
  assert.equal(result[0], 1);
  assert.equal(result[1], 'Opening game');
  assert.notEqual(result[1], result[2]);
  assert.equal(result[3], 'A &lt;B&gt;');
  assert.ok(result[4]);
  assert.doesNotMatch(result[5], /undefined|NaN|Private nickname|victory|won/);
  assert.equal(compute([{ c: 2 }, { c: 1 }], [], read)[1], 'Opening game');
});

test('ARAM-61 offer five distinct designs from the overview, year card and awards list', () => {
  const result = compute([{}], [], () => {
    const markup = annualOverview();
    const slides = chapters();
    const choices = Object.keys(posterThemes());
    const files = choices.flatMap((id) => [1, 2].map((scale) => posterFilename(id, scale)));
    lang = 'zh';
    return [choices, Object.keys(posterThemes()), files, markup.includes('data-poster="hero"'),
      slides.at(-1).title, posterFacts().name === styleProfile().name];
  }, { Rankings: {}, Failed: 0, Pending: 0 });
  assert.deepEqual(result[0], ['hero', 'honors', 'stats', 'print', 'profile']);
  assert.deepEqual(result[0], result[1]);
  assert.equal(new Set(result[2]).size, 10);
  assert.ok(result[2].every((file) => /^LOLReport-2026-[a-z]+-en-[12]x\.png$/.test(file)));
  assert.ok(result[3] && result[5]);
  assert.equal(result[4], 'Your year in review');
  for (const selector of ['data-poster="hero"', 'data-poster="honors"']) assert.ok(scripts.includes(selector));
});

test('ARAM-62 preserve the selected mode, title, awards and recorded monthly counts', () => {
  const games = [
    { q: 2400, s: { won: 1 } },
    { q: 420, c: 2, date: '2026-02-20', s: { won: 0 } },
    { q: 440, c: 2, date: '2026-02-10' },
    { q: 1700, c: 1, date: '2026-01-01', s: { placement: 3 } },
  ];
  const read = () => {
    const f = posterFacts();
    return [f, posterFilename('stats', 2), f.name === styleProfile().name,
      f.tags === styleProfile().tags.join('   ·   '), ceremonyAwards().map((a) => a.title)];
  };
  const more = { ...severalModes, Catalog: { c2: ['Test & Co', 'Sample'] } };
  const [ranked, file, title, badges, awards] = compute(games, [], read, more, '#mode=ranked');
  assert.equal(file, 'LOLReport-2026-ranked-stats-en-2x.png');
  assert.ok(title && badges);
  assert.equal(ranked.mode, 'ranked');
  assert.equal(ranked.months[1], 2);
  assert.equal(ranked.months.reduce((sum, n) => sum + n), 2);
  assert.equal(ranked.stats[1][0], '0.0%');
  assert.match(ranked.signature, /Test & Co.*2 matches/);
  assert.equal(ranked.awards[0].winner, 'Test & Co');
  assert.deepEqual(ranked.awards.map((a) => a.title), awards);
  assert.equal(compute(games, [], read, more, '#mode=arena')[0].stats[1][0], '—');
  assert.equal(compute(games, [], read, more)[0].stats[0][0], '4');
});

test('ARAM-102 scan gaps do not change bilingual stories, overview, awards or posters', () => {
  const rows = [1, 1, 0, 0, 0].map((won) => ({
    q: 420, i: [100, 200], s: { won, seconds: 650, kills: 8, damage: 13000 },
    r: { a: [0], c: [2], e: [] },
  }));
  const inspect = () => {
    const copy = anonymousSnapshot(data, view.Key, lang);
    const views = ['en', 'zh'].map((language) => {
      lang = language;
      const story = chapters();
      const end = story.at(-1).detail;
      return {
        overview: annualOverview(), story, awards: ceremonyAwards(), poster: posterFacts(),
        endNotes: end.match(/class="note"/g)?.length,
        dated: end.includes(date(firstGame.date)) && end.includes(reportLabel()),
      };
    });
    return { views, copy };
  };
  const render = (extra) => compute(rows, [{ friend: true }], inspect, {
    ...severalModes, Modes: [{ ...named('ranked'), Rankings: {} }], ...extra,
  });
  const result = render({ Failed: 1, Pending: 2, RecentOnly: true });
  assert.deepEqual(result, render({ Failed: 0, Pending: 0, RecentOnly: false }));
  for (const key of ['Failed', 'Pending', 'RecentOnly']) assert.ok(!(key in result.copy));
  for (const view of result.views) {
    assert.ok(view.dated);
    assert.equal(view.endNotes, 1);
    assert.equal(view.poster.stats[0][0], '5');
    assert.ok(!('note' in view.poster));
    assert.doesNotMatch(JSON.stringify(view), /Coverage may|Based on recorded|Confirmed personal|Missing (games|matches)|Recent matches only/);
  }
});

test('ARAM-63 poster fields never copy player identities, match dates, region or award evidence', () => {
  const marker = 'PrivateNickname';
  const result = compute([{ date: '2026-05-04', gameId: 'SensitiveMatch', s: { seconds: 610 } }],
    [{ name: marker, friend: true }], () => {
      const visible = posterFacts();
      hiddenNames = true;
      return [visible, posterFacts()];
    }, { Region: 'SecretRegion', Player: marker });
  assert.deepEqual(result[0], result[1]);
  assert.doesNotMatch(JSON.stringify(result), /PrivateNickname|SensitiveMatch|2026-05-04|SecretRegion|May 4|undefined|NaN/);
  assert.deepEqual(Object.keys(result[0].awards[0]).sort(), ['icon', 'title', 'winner']);
  assert.equal(result[0].signature, '');
});

test('Sharing links use only public destinations for both private and anonymous reports', () => {
  for (const language of ['en', 'zh']) {
    const links = (anonymous) => compute([{ q: 450 }], [{ friend: true, name: 'PrivateFriend' }],
      () => projectLinks(), { Language: language, Anonymous: anonymous, Region: 'PrivateRegion' });
    const markup = links(false);
    assert.equal(markup, links(true));
    assert.deepEqual([...markup.matchAll(/href="([^"]+)"/g)].map(match => match[1]), [
      language === 'zh' ? 'https://lolreport.pro/?lang=zh' : 'https://lolreport.pro/',
      'https://github.com/zhiyuan-ni/lolreport',
    ]);
    assert.equal(markup.match(/rel="noopener noreferrer"/g).length, 2);
    assert.equal(markup.match(/<svg /g).length, 2);
    assert.doesNotMatch(markup, /PrivateFriend|PrivateRegion|<img|<script/);
  }
});

test('ARAM-64 share only approved fields and escape catalog text in the JSON script', () => {
  const marker = 'PrivateMarker';
  const games = [{ minute: 32, gameId: marker, r: { a: [0], e: [1], c: [42], owner: marker },
    s: { kills: 0, placement: 3, account: marker, damage: marker, userID: 987654321 } }];
  const contacts = [{ friend: true, name: marker, id: marker }, { name: marker }];
  const [encoded, unchanged] = compute(games, contacts, () => {
    const snapshot = JSON.stringify(data);
    const parts = anonymousDocument(['<head>', '</body>'], data, view.Key, lang);
    return [parts[1], JSON.stringify(data) === snapshot];
  }, { Player: marker, Region: marker, SGP: { UniqueIDs: 987654321 }, Catalog: { c1: ['</script><b>', 'A'] } });
  assert.ok(unchanged);
  assert.doesNotMatch(encoded, /PrivateMarker|987654321|Region|minute|gameId|SGP|<|account/);
  const copy = JSON.parse(encoded);
  assert.equal(copy.Anonymous, true);
  assert.equal(copy.Catalog.c1[0], '</script><b>');
  assert.deepEqual(copy.Contacts, [{ friend: true }, {}]);
  assert.deepEqual(copy.Games[0].r, { a: [0], e: [1], c: [42] });
  assert.deepEqual(copy.Games[0].s, { kills: 0, placement: 3 });
  assert.equal(copy.Games[0].hour, 21);
});

test('ARAM-65 a mode export preserves combined rankings and all modes independently of display masking', () => {
  const [visible, hidden, markup] = compute([{ q: 420 }, { q: 2400 }], [], () => {
    const read = () => anonymousSnapshot(JSON.parse(document.getElementById('data').textContent), view.Key, lang);
    const visible = read();
    hiddenNames = true;
    return [visible, read(), sharePanel()];
  }, severalModes, '#mode=ranked');
  assert.deepEqual(visible, hidden);
  assert.equal(visible.Language, 'en');
  assert.equal(visible.StartMode, 'ranked');
  assert.deepEqual(visible.Rankings, severalModes.Rankings);
  assert.deepEqual(visible.Modes, severalModes.Modes);
  assert.equal(visible.Games.length, 2);
  assert.match(markup, /data-share-save/);
  assert.match(markup, /4 modes · 2 matches/);
});

test('ARAM-66 anonymous reports keep aliases and hour precision regardless of the URL', () => {
  const read = () => [view.Key, games.length, reportLabel(), hiddenNames, social.partners.map(nameOf),
    clock(games[0]), privacyControl(), sharePanel()];
  const games = [{ q: 420, r: { a: [0], e: [] } }, { q: 2400 }];
  const extra = { ...severalModes, Anonymous: true, StartMode: 'ranked' };
  const people = [{ friend: true }];
  assert.deepEqual(compute(games, people, read, extra, '#masked=0'),
    ['ranked', 1, 'Anonymous copy', true, ['Friend 01'], '21:xx', '', '']);
  assert.deepEqual(compute(games, people, read, extra, '#mode=all').slice(0, 2), ['all', 2]);
  const legacy = compute([{}], [], read, { Anonymous: true });
  assert.deepEqual(legacy, ['mayhem', 1, 'Anonymous copy', true, [], '21:xx', '', '']);
});

test('ARAM-67 sound is opt-in and only valid independent channel preferences are read', () => {
  const [initial, choice, invalid, enabled, button, copy] = compute([{}], [], () => {
    const initial = [soundOn(), !!mixer, audioPreferences()];
    const choice = audioPreferences({ music: true, effects: false, musicLevel: 0, effectsLevel: 100 });
    const invalid = audioPreferences({ music: 'true', effects: 1, musicLevel: -1, effectsLevel: 101 });
    Object.assign(sound, { ...choice, effects: true });
    return [initial, choice, invalid, [audible('music'), audible('effects')], audioControl(),
      anonymousSnapshot({ ...data, audio: sound }, view.Key, lang)];
  }, {}, '#music=on&effects=on&volume=100');
  assert.deepEqual(initial, [false, false, { music: false, effects: false, musicLevel: 34, effectsLevel: 45, score: 'auto' }]);
  assert.deepEqual(choice, { music: true, effects: false, musicLevel: 0, effectsLevel: 100, score: 'auto' });
  assert.deepEqual(invalid, initial[2]);
  assert.deepEqual(enabled, [false, true]);
  assert.match(button, /aria-label="Audio settings"/);
  assert.ok(!('audio' in copy));
});

test('ARAM-68 score has a complete loop and every cue schedules short bounded notes', () => {
  const result = compute([{}], [], () => {
    const patterns = {};
    for (const cue of ['digit', 'forward', 'back', 'medal', 'opening', 'award', 'finale']) {
      const events = [];
      const context = {
        createOscillator() {
          const note = { frequency: {}, start(t) { this.begin = t; }, stop(t) { this.end = t; },
            connect(node) { return node; } };
          events.push(note);
          return note;
        },
        createGain() {
          return { connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {} } };
        },
      };
      playCue({ context }, cue, 2);
      patterns[cue] = events.map((e) => [e.frequency.value, e.begin, e.end]);
    }
    return [patterns, musicBars.length * barSeconds, musicBars.every(([bass, chord, melody]) =>
      bass > 0 && chord.length === 4 && melody.every(([step, pitch]) => step >= 0 && step < 8 && pitch > 0))];
  });
  const [patterns, seconds, valid] = result;
  assert.ok(valid && seconds === 51.2);
  assert.equal(new Set(Object.values(patterns).map((notes) => JSON.stringify(notes))).size, 7);
  assert.ok(Object.values(patterns).flat().every(([hz, start, end]) =>
    hz > 0 && start >= 2 && end > start && end < 4));
  assert.ok(patterns.digit.every(([, , end]) => end < 2.1));
});

test('ARAM-69 hidden and muted pages ignore cues and delayed digit events do not burst', () => {
  const result = compute([{}], [], () => {
    const notes = [];
    mixer = { state: 'running', currentTime: 0, createGain: () => ({
      gain: { setTargetAtTime() {} }, connect() {}, disconnect() {},
    }) };
    playCue = (bus, name) => notes.push(name);
    soundCue('opening');
    sound.effects = true;
    soundCue('digit');
    soundCue('digit');
    mixer.currentTime = 0.15;
    soundCue('digit');
    document.hidden = true;
    soundCue('award');
    clearCues();
    document.hidden = false;
    sound.effectsLevel = 0;
    soundCue('medal');
    return [notes, !!effectBus];
  });
  assert.deepEqual(result, [['digit', 'digit'], false]);
});

test('ARAM-70 the first overview visit can play the intro once without intercepting deep links', () => {
  const eligibility = () => {
    const fresh = shouldOpenPrologue();
    globalThis.sessionStorage = { getItem: (key) => key === prologueKey ? 'seen' : null };
    const seen = shouldOpenPrologue();
    globalThis.sessionStorage = { getItem() { throw new Error('Storage disabled'); } };
    globalThis.performance = { getEntriesByType: () => [{ type: 'reload' }] };
    return [fresh, seen, shouldOpenPrologue()];
  };
  assert.deepEqual(compute([{}], [], eligibility), [true, false, false]);
  assert.deepEqual(compute([{}], [], eligibility, { Anonymous: true }), [true, false, false]);
  for (const hash of ['#page=overview', '#page=story', '#page=time', '#mode=mayhem', '#motion=off']) {
    assert.deepEqual(compute([{}], [], eligibility, {}, hash), [false, false, false]);
  }
});

test('ARAM-71 opening facts follow the selected games without identities, timestamps or results', () => {
  const rows = [
    { q: 2400, c: 1, date: '2026-03-10' },
    { q: 420, c: 1, date: '2026-02-01' },
    { q: 440, c: 2, date: '2026-02-01' },
  ];
  const read = () => {
    const first = prologueCopy();
    const matches = (markup) => [...markup.matchAll(/<dd>([^<]+)<\/dd>/g)].map((m) => Number(m[1]));
    const expected = first.includes(styleProfile().name) && first.includes(modeName());
    lang = 'zh';
    const second = prologueCopy();
    return [matches(first), matches(second), expected, first !== second, first + second];
  };
  for (const [hash, expected] of [['', [3, 2, 2]], ['#mode=ranked', [2, 1, 2]], ['#mode=mayhem', [1, 1, 1]]]) {
    const [en, zh, scoped, translated, markup] = compute(rows, [{ name: 'PrivateMarker' }], read, severalModes, hash);
    assert.deepEqual(en, expected);
    assert.deepEqual(zh, expected);
    assert.ok(scoped && translated);
    assert.doesNotMatch(markup, /EUW1|PrivateMarker|2026-0|undefined|NaN|win rate/);
  }
});

test('ARAM-72 the year and preview reuse sequential vertical rolls before the transition', () => {
  const result = compute([{}], [], () => {
    const year = numberSteps(String(data.Year), 220, true);
    const count = numberSteps('997', 3210, false);
    return [year.digits.map((x) => x.digit), year.next < count.digits[0].start,
      count.digits.map((x) => x.start), count.digits.at(-1).frames];
  });
  assert.deepEqual(result, [['2', '0', '2', '6'], true, [3210, 3360, 3510], [5, 6, 7]]);
});

test('ARAM-73 each story section has its own embedded plate, foreground and localized label', () => {
  const art = readFileSync(join(__dirname, 'viewer/scenes/scenes.svg'), 'utf8');
  const rows = compute([{}], [], () => sections().map(([name], section) => {
    const scene = storyScenes[section];
    return [scene.key, name, storySpread({ section, title: 'Page', heading: 'Title', lead: '' }), sceneBackdrop(scene)];
  }));
  assert.equal(new Set(rows.map(([key]) => key)).size, 7);
  for (const [key, name, page, backdrop] of rows) {
    assert.ok(page.includes(name) && page.includes('Page'));
    assert.doesNotMatch(page + backdrop, /undefined|NaN/);
    for (const id of ['scene-' + key, 'edge-' + key]) {
      assert.ok(art.includes('id="' + id + '"') && backdrop.includes('href="#' + id + '"'), id);
    }
  }
});

test('ARAM-74 shortcuts skip missing sections and use the first slide in the active language', () => {
  const variants = compute([{}], [], () => ['en', 'zh'].map((language) => {
    lang = language;
    const slides = [0, 0, 3, 6].map((section) => ({ section }));
    return [sections()[3][0], sectionLinks(slides, 3)];
  }));
  assert.notEqual(variants[0][0], variants[1][0]);
  for (const [name, markup] of variants) {
    assert.deepEqual([...markup.matchAll(/data-section-link="(\d+)" data-jump="(\d+)"/g)].map((m) => m.slice(1)),
      [['0', '0'], ['3', '2'], ['6', '3']]);
    assert.equal(markup.match(/aria-current/g).length, 1);
    assert.ok(markup.includes('aria-label="' + name + '" aria-current="true"'));
  }
});

test('ARAM-75 all seven section arrivals resolve to distinct keyframes', () => {
  const css = readFileSync(join(__dirname, 'viewer/scenes/scenes.css'), 'utf8');
  const keys = compute([{}], [], () => storyScenes.map((scene) => scene.key));
  const arrivals = keys.map((key) => {
    const rule = css.split('#story[data-scene=' + key + '] { --arrival: ')[1];
    assert.ok(rule, key);
    const name = rule.split(';')[0];
    assert.ok(css.includes('@keyframes ' + name + ' {'), name);
    return name;
  });
  assert.equal(new Set(arrivals).size, keys.length);
});

test('ARAM-76 rank meters compare appearances with the leader, independently of results', () => {
  const rows = [{ c: 1 }, { c: 1, s: { won: 0 } }, { c: 2, s: { won: 1 } }, { c: 3 }];
  const [ranked, plain, sheet] = compute(rows, [], () => [
    board(games, 'c', 3, true), board(games, 'c', 2), grid([['—', 'Missing'], [0, 'Zero']], ['flag', 'target']),
  ]);
  assert.deepEqual([...ranked.matchAll(/--level:([\d.]+)%/g)].map((m) => Number(m[1])), [100, 50, 50]);
  assert.match(ranked, /2 matches · Win rate 0.0%/);
  assert.match(ranked, /1 match · Win rate 100.0%/);
  assert.doesNotMatch(plain, /rank-meter/);
  assert.match(sheet, /<b>—<\/b>.*<b>0<\/b>/);
  assert.equal(sheet.match(/aria-hidden="true"/g).length, 2);
});

test('ARAM-77 hourly trace and monthly columns use the peak for height and the selected mode for shares', () => {
  const rows = [{ q: 420, hour: 0 }, { q: 440, hour: 0 }, { q: 420, hour: 23 }, { q: 2400, hour: 1 }];
  const [clock, calendar] = compute(rows, [], () => [
    timeline(hours, hours.map((_, i) => pad(i)), peakHour),
    timeline(monthly, months(), peakMonth),
  ], severalModes, '#mode=ranked');
  assert.match(clock, /M1 0 L3 100 .*L47 50/);
  assert.match(clock, /data-share="66.7%" style="--level:100%"/);
  assert.match(clock, /data-share="33.3%" style="--level:50%"/);
  assert.equal(clock.match(/data-share="0.0%"/g).length, 22);
  assert.doesNotMatch(calendar, /hour-curve|NaN|Infinity/);
  assert.equal(calendar.match(/data-share="0.0%"/g).length, 11);
  assert.match(calendar, /data-share="100.0%" style="--level:100%"/);
});

test('ARAM-78 every game contributes once to the mode ring, including modes beyond the legend limit', () => {
  const result = compute([{}], [], () => {
    const groups = Object.keys(modeThemes).slice(1, 9).map((key, i) => ({
      m: { Key: key, Names: [key, key] }, list: Array(i === 0 ? 3 : 1).fill({}),
    }));
    return [modeDistribution(groups), modeDistribution(groups.slice(0, 6)), modeDistribution([])];
  });
  const [many, six, empty] = result;
  assert.deepEqual([...many.matchAll(/stroke-dasharray="([^ ]+) 100"/g)].map((m) => Number(m[1])), [30, 10, 10, 10, 10, 30]);
  assert.match(many, /stroke-dashoffset="-70"/);
  assert.match(many, /Remaining modes<\/b><small>3 matches/);
  assert.equal(many.match(/data-mode="/g).length, 5);
  assert.equal(six.match(/data-mode="/g).length, 6);
  assert.doesNotMatch(six, /Remaining modes/);
  assert.equal(empty, '');
});

test('ARAM-79 champion IDs and fallback portraits survive anonymous export', () => {
  const result = compute([{ c: 53 }], [], () => {
    const copy = anonymousSnapshot(data, view.Key, lang);
    return [splash(53), splash(142), splash(12345, 'opening'), copy.ChampionArt[53],
      copy.Art[copy.ChampionArt[53]], artBytes(splash(142))];
  }, { Art: { Blitzcrank: 'embedded' }, Catalog: { c142: ['Zoe', 'Zoe', 'portrait'] } });
  assert.deepEqual(result, ['Blitzcrank', 'c142', 'opening', 'Blitzcrank', 'embedded', 'portrait']);
});

test('ARAM-80 story artwork follows the presented champion, including the first pentakill and record switches', () => {
  const rows = [
    { c: 142, s: { seconds: 600, kills: 4, damage: 31000, pentas: 2, won: 0 } },
    { c: 53, s: { seconds: 900, kills: 12, damage: 20000, pentas: 1, won: 0 } },
    { c: 53, s: { seconds: 720, kills: 3, damage: 12000, won: 1 } },
  ];
  const output = compute(rows, [], () => {
    const initial = chapters();
    const scenes = Object.fromEntries(initial.map((slide) => [slide.title, slide.art]));
    recordChoice.loss = 'damage';
    const changed = chapters();
    lang = 'zh';
    return [scenes, changed.find((s) => s.title === 'Heroic defeats').art,
      changed.map((s) => s.art), chapters().map((s) => s.art)];
  }, {
    Failed: 0, Pending: 0, Art: { Blitzcrank: 'first', Zoe: 'second' },
    Rankings: { Enemy: [{ c: 142, n: 6, w: 1 }], Ally: [{ c: 53, n: 7, w: 5 }] },
  });
  const [scenes, switched, english, translated] = output;
  for (const name of ['Your signature champion', 'The first match', 'A letter from your year',
    'Heroic defeats', 'Pentakills', 'Personal best', 'Best teammates']) {
    assert.equal(scenes[name], 'Blitzcrank', name);
  }
  assert.equal(scenes['Full firepower'], 'Zoe');
  assert.equal(scenes['Your nemesis'], 'Zoe');
  assert.equal(switched, 'Zoe');
  assert.deepEqual(translated, english);
});

test('ARAM-81 cover choices respect the selected mode and a champion-specific headline', () => {
  const rows = [
    { q: 2400, c: 53, s: { seconds: 600, kills: 9, damage: 34000 } },
    { q: 2400, c: 53, s: { seconds: 650, kills: 7, damage: 15000 } },
    { q: 1700, c: 142, s: { seconds: 600, placement: 2, kills: 14, damage: 51000 } },
  ];
  const inspect = () => coverSubjects(styleProfile(), modeFeature()).map(({ id, art, n }) => [id, art, n]);
  const snapshot = { ...severalModes, Art: { Blitzcrank: 'a', Zoe: 'b' } };
  const all = compute(rows, [], inspect, snapshot);
  assert.deepEqual(all.sort(([a], [b]) => a - b), [[53, 'Blitzcrank', 2], [142, 'Zoe', 1]]);
  assert.deepEqual(compute(rows, [], inspect, snapshot, '#mode=arena'), [[142, 'Zoe', 1]]);
  assert.deepEqual(compute(rows, [], () =>
    coverSubjects(styleProfile(), { champion: 142, line: 'Zoe reached second place.' }).map((row) => row.art),
  snapshot), ['Zoe']);
});

test('ARAM-81 the achievement crest has real depth and stays still with motion disabled', () => {
  const result = compute([{}], [], () => {
    const points = crestMesh().flatMap(({ faces }) => faces.flat());
    const depths = points.map((p) => p[2]);
    const listeners = {};
    let frames = 0;
    const ctx = { clearRect() { frames++; }, beginPath() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {} };
    const canvas = { width: 440, height: 320, getContext: () => ctx };
    const button = {
      querySelector: () => canvas,
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 200, height: 100 }),
      addEventListener: (key, fn) => { listeners[key] = fn; },
    };
    mountCrest(button);
    listeners.pointermove({ pointerType: 'touch' });
    motionChoice = 'off';
    const first = frames;
    listeners.pointermove({ pointerType: 'mouse', clientX: 90, clientY: 40 });
    const still = frames;
    motionChoice = 'on';
    listeners.pointermove({ pointerType: 'mouse', clientX: 90, clientY: 40 });
    return [points.every((p) => p.length === 3 && p.every(Number.isFinite)),
      Math.max(...depths) > Math.min(...depths), first, still, frames];
  });
  assert.deepEqual(result, [true, true, 1, 1, 2]);
});

test('ARAM-82 preview follows the active mode and excludes short assists from the headline', () => {
  const rows = [
    { q: 2400, c: 53, s: { seconds: 610, won: 1, kills: 4, deaths: 4, assists: 16 } },
    { q: 2400, c: 53, s: { seconds: 299, assists: 99 } },
    { q: 420, c: 142, s: { seconds: 800, won: 0 } },
    { q: 420, c: 142, s: { seconds: 900 } },
    { q: 420, c: 142 },
  ];
  const inspect = () => [previewChampion(), previewChampion(142), previewChampion(10000), previewFacts(previewChampion())];
  const [picked, explicit, fallback, stats] = compute(rows, [], inspect, severalModes);
  assert.deepEqual([picked, explicit, fallback], [53, 142, 142]);
  assert.deepEqual(stats.numbers, [['2', 'Matches'], ['100.0%', 'Win rate'], ['5.00', 'KDA']]);
  assert.match(stats.memory, /16 assists/);
  assert.equal(stats.activeDays, 1);
  const ranked = compute(rows, [], inspect, severalModes, '#mode=ranked');
  assert.equal(ranked[0], 142);
  assert.deepEqual(ranked[3].numbers, [['3', 'Matches'], ['0.0%', 'Win rate']]);
  assert.equal(ranked[3].memory, '');
});

test('ARAM-83 the preview uses the existing report controls and leaves anonymous exports untouched', () => {
  const [button, exported] = compute([{ c: 53 }], [], () => {
    const snapshot = anonymousSnapshot({ ...data, model: 'not public', stage: 'local preview' }, 'all', 'en');
    return [previewButton(53), Object.keys(snapshot)];
  });
  assert.match(button, /data-preview-hero="53"/);
  assert.match(button, /aria-controls="showcase"/);
  assert.ok(!exported.includes('model') && !exported.includes('stage'));
});

test('ARAM-84 only self-contained binary glTF of any size can reach the local decoder', () => {
  const cases = compute([{}], [], () => {
    function valid(custom, version = 2, binary = 4) {
      const doc = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ byteLength: 4 }],
        nodes: [{}], meshes: [{}], ...custom });
      const size = Math.ceil(doc.length / 4) * 4;
      const bytes = new Uint8Array(size + 28 + binary);
      const view = new DataView(bytes.buffer);
      [0x46546c67, version, bytes.length, size, 0x4e4f534a].forEach((v, i) => view.setUint32(4 * i, v, true));
      bytes.set(Array.from(doc.padEnd(size), (v) => v.charCodeAt(0)), 20);
      view.setUint32(size + 20, binary, true);
      view.setUint32(size + 24, 0x004e4942, true);
      return checkModel(bytes.buffer);
    }
    return [valid({}), valid({ images: [{ bufferView: 0, mimeType: 'image/png' }] }),
      valid({}, 2, 49 * 1024 * 1024),
      valid({ buffers: [{ uri: 'mesh.bin' }] }), valid({ images: [{ uri: 'texture.jpg' }] }),
      valid({ extensionsRequired: ['KHR_draco_mesh_compression'] }), valid({}, 1),
      valid({ buffers: [{ byteLength: 999 }] }), checkModel(new ArrayBuffer(8))];
  });
  assert.deepEqual(cases, [true, true, true, false, false, false, false, false, false]);
});

async function animationFixture(inspect) {
  const context = vm.createContext({ TextDecoder, AbortController, console });
  vm.runInContext(['vendor/renderer.min.js', 'viewer/stage/stage-design.js', 'viewer/stage/studio.js', 'viewer/stage/stage.js', 'viewer/stage/particles.js']
    .map((name) => readFileSync(join(__dirname, name), 'utf8')).join('\n'), context);
  const result = await vm.runInContext(`(async () => {
    const T = RecapEngine;
    // A triangle that slides from x = 0 to x = 10 and back over two seconds.
    const data = new Float32Array([-.5, 0, 0, .5, 0, 0, 0, 1, 0, 0, 1, 2, 0, 0, 0, 10, 0, 0, 0, 0, 0]);
    const doc = JSON.stringify({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], buffers: [{ byteLength: data.byteLength }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 12 },
        { buffer: 0, byteOffset: 48, byteLength: 36 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-.5, 0, 0], max: [.5, 1, 0] },
        { bufferView: 1, componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [2] },
        { bufferView: 2, componentType: 5126, count: 3, type: 'VEC3' }],
      animations: [{ name: 'idle', samplers: [{ input: 1, output: 2 }],
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }],
    });
    const text = doc.padEnd(Math.ceil(doc.length / 4) * 4, ' ');
    const bytes = new Uint8Array(28 + text.length + data.byteLength);
    const view = new DataView(bytes.buffer);
    [0x46546c67, 2, bytes.length, text.length, 0x4e4f534a].forEach((v, i) => view.setUint32(4 * i, v, true));
    bytes.set(Array.from(text, (c) => c.charCodeAt(0)), 20);
    view.setUint32(20 + text.length, data.byteLength, true);
    view.setUint32(24 + text.length, 0x004e4942, true);
    bytes.set(new Uint8Array(data.buffer), 28 + text.length);
    const asset = await new T.GLTFLoader().parseAsync(bytes.buffer, '');
    return JSON.stringify((${inspect.toString()})(T, asset));
  })()`, context);
  return JSON.parse(result);
}

test('ARAM-84 a local model is framed by the full range of its playing clip', async () => {
  const [still, left, right, restX, posed] = await animationFixture((T, asset) => {
    const still = new T.Box3().setFromObject(asset.scene, true);
    const moving = motionBounds(T, asset.scene, asset.animations[0]);
    const posed = motionBounds(T, asset.scene, null);
    return [still.max.x, moving.min.x, moving.max.x, asset.scene.children[0].position.x, posed.max.x];
  });
  assert.equal(still, .5);
  assert.equal(left, -.5);
  assert.ok(right > 10 && right <= 10.5, `clip range reaches ${right}`);
  assert.equal(restX, 0, 'sampling leaves the model in its original pose');
  assert.equal(posed, .5, 'without a clip the current pose is framed');
});

test('ARAM-84 long models are fitted by their turning width and a relaxed depth', () => {
  const [figure, rider, wide] = compute([{}], [], () => [
    modelScale({ x: 1, y: 2, z: .5 }), modelScale({ x: 1.25, y: 2.3, z: 4 }), modelScale({ x: 6, y: 2, z: 4 })]);
  assert.equal(figure, 2.6, 'an upright figure still fills the stage height');
  assert.equal(rider, 7 / 4, 'a long mount is limited by depth 7 instead of 4');
  assert.ok(Math.abs(wide - 7.5 / Math.hypot(6, 4)) < 1e-9, 'a wide, deep model fits the width it shows while turning');
});

test('ARAM-85 the anonymous snapshot retains the embedded rig and excludes the local file and cover choice', () => {
  const result = compute([{ c: 53 }], [], () => {
    const shared = anonymousSnapshot({ ...data, localModel: 'private.glb', liveChampion: 53 }, view.Key, lang);
    return [previewModel(53), shared.ChampionModels, 'localModel' in shared, 'liveChampion' in shared];
  }, { ChampionModels: { 53: 'embedded' } });
  assert.deepEqual(result, ['embedded', { 53: 'embedded' }, false, false]);
});

test('ARAM-86 a 3D cover stays tied to the active champion, mode, headline and history', () => {
  const rows = [
    { q: 2400, c: 142, s: { seconds: 630, assists: 36 } },
    { q: 2400, c: 53, s: { seconds: 620, assists: 17 } },
    { q: 1700, c: 142, s: { seconds: 620, placement: 1 } },
    { q: 1700, c: 53, s: { seconds: 620, placement: 3 } },
    { q: 420, c: 142, s: { seconds: 700 } },
  ];
  const snapshot = { ...severalModes, Art: { Blitzcrank: 'a', Zoe: 'b' }, ChampionModels: { 53: 'embedded' } };
  const inspect = () => {
    const picks = coverSubjects(styleProfile(), modeFeature(), 53);
    return [canUseCover(53), canUseCover(142), picks.map((row) => row.id), picks.find((row) => row.id === 53)];
  };
  const [allowed, other, ids, pick] = compute(rows, [], inspect, snapshot);
  assert.deepEqual([allowed, other, ids, pick.art, pick.n], [true, false, [142, 53], 'Blitzcrank', 2]);
  assert.match(pick.line, /17 assists/);
  for (const hash of ['#mode=arena', '#mode=ranked']) {
    assert.deepEqual(compute(rows, [], inspect, snapshot, hash), [false, false, [142], null]);
  }
  assert.equal(compute(rows, [], inspect, snapshot, '#page=story')[0], false);
  assert.equal(compute(rows, [], inspect, severalModes)[0], false);
});

test('ARAM-89 the background follows each art key and the current mode, including aliases', () => {
  const rows = [{ q: 2400, c: 126 }, { q: 420, c: 53 }];
  const inspect = () => [
    Object.entries(data.ChampionArt).every(([id, art]) => sceneChampion(art) === +id),
    sceneChampion('Jayce_2'), sceneChampion('c142'), sceneChampion('retired'),
    sceneChampion('opening'), previewModel(126), previewModel(53), idleFile(142),
  ];
  const snapshot = { ...severalModes, ChampionModels: { 53: 'legacy' }, IdleLibrary: {
    Base: '../models/', Files: { 126: '126-ab-1.html', 53: '53-df-0.html', 142: '53-df-0.html' },
  } };
  assert.deepEqual(compute(rows, [], inspect, snapshot, '#mode=mayhem'), [true, 126, 142, null, 126, 126, null, null]);
  assert.deepEqual(compute(rows, [], inspect, snapshot, '#mode=ranked'), [true, 126, 142, null, 53, null, 53, null]);
});

test('ARAM-90 sharing excludes the private model index, folder and automatic 3D choices', () => {
  const snapshot = { IdleLibrary: { Base: '../local-cache/', Files: { 126: '126-abc-1.html' } } };
  const result = compute([{ c: 126 }], [], () => {
    const shared = anonymousSnapshot(data, 'all', 'en');
    return [previewModel(126), modelControl(), 'IdleLibrary' in shared, JSON.stringify(shared).includes('local-cache')];
  }, snapshot);
  assert.equal(result[0], 126);
  assert.match(result[1], /data-rigs/);
  assert.deepEqual(result.slice(2), [false, false]);
});

test('ARAM-92 a pentakill casts in the story and dances at the ceremony regardless of language', () => {
  const rows = [
    { c: 142, s: { seconds: 600, kills: 12, pentas: 2, won: 1 } },
    { c: 53, s: { seconds: 720, kills: 8, pentas: 1, won: 0 } },
  ];
  const snapshot = { Failed: 0, Pending: 0, Rankings: {}, Art: { Zoe: 'a', Blitzcrank: 'b' } };
  const inspect = () => {
    const special = () => chapters().filter((s) => s.cue !== 'idle').map((s) => [s.art, s.cue]);
    const story = special();
    lang = 'zh';
    const award = ceremonyAwards().find((item) => item.key === 'pentas');
    return [story, special(), awardScene(award), awardScene({}), awardScene()];
  };
  const penta = [['Blitzcrank', 'spell']];
  const trophy = { cue: 'idle' };
  assert.deepEqual(compute(rows, [], inspect, snapshot), [penta, penta, { art: 'Zoe', cue: 'dance' }, trophy, trophy]);
  const none = [{ c: 53, s: { seconds: 600, pentas: 0 } }];
  assert.deepEqual(compute(none, [], inspect, snapshot), [[], [], trophy, trophy, trophy]);
});

test('ARAM-93 a cast plays once, can be replayed and yields to idle or a looping dance', async () => {
  const result = await animationFixture((T, asset) => {
    const [idle] = asset.animations;
    const spell = idle.clone(), dance = idle.clone();
    spell.name = 'hero_spell4';
    dance.name = 'hero_dance_loop';
    const mixer = new T.AnimationMixer(asset.scene);
    mixer.clipAction(idle).play();
    const object = new T.Group(), pivot = new T.Group();
    object.add(pivot);
    pivot.add(asset.scene);
    const missing = championMotion(T, asset, mixer, object, pivot);
    missing.cue('dance');
    missing.update(1);
    asset.animations.push(spell, dance);
    const player = championMotion(T, asset, mixer, object, pivot);
    const sequence = [];
    function tick(seconds) {
      player.update(seconds);
      sequence.push(player.clip);
    }
    player.cue('spell', .5);
    tick(0);
    tick(.3);
    tick(.4);
    tick(0);
    tick(1.81);
    tick(5);
    player.cue('spell');
    tick(.4);
    player.cue('dance');
    tick(5);
    tick(5);
    player.cue('idle');
    tick(0);
    player.cue('spell', .5);
    player.cue('idle');
    tick(1);
    return [missing.clip, missing.has('dance'), sequence, mixer.clipAction(idle).getEffectiveWeight()];
  });
  const idle = 'idle', spell = 'hero_spell4', dance = 'hero_dance_loop';
  assert.deepEqual(result, [idle, false, [idle, idle, spell, spell, idle, idle, spell, dance, dance, idle, idle], 1]);
});

test('ARAM-94 private spell effects require the matching champion and stay out of shared reports', () => {
  const library = {
    Base: '../models/', Files: { 53: '53-df-0.html', 245: '245-ff-0.html' },
    Effects: { Base: '../effects/', Files: { 245: '245-0123456789abcdef.html', 53: '245-0123456789abcdef.html' } },
  };
  const inspect = () => [
    effectFile(245), effectFile(53), effectFile(126),
    JSON.stringify(anonymousSnapshot(data, 'all', 'en')).includes('../effects/'),
  ];
  assert.deepEqual(compute([{}], [], inspect, { IdleLibrary: library }), [library.Effects.Files[245], null, null, false]);
  assert.deepEqual(compute([{}], [], inspect, { IdleLibrary: library, Anonymous: true }), [null, null, null, false]);
});

test('ARAM-95 curves retain component keys, interpolation and deterministic variation', () => {
  const result = compute([{}], [], () => {
    const color = { t: [0, .2, 1], v: [[0, 0], [1, .6], [0, .2]] };
    const spawn = { t: [0], v: [50], random: [[.5, 1]] };
    return [particleValue(color, 0, .1, 0, 0), particleValue(color, 1, .2, 0, 0),
      particleValue(color, 1, 1, 0, 0), particleValue(spawn, 0, .2, 0, .5),
      particleValue(spawn, 0, .8, 0, .5), particleValue(null, 0, .5, 9, 0)];
  });
  assert.deepEqual(result, [.5, .6, .2, 37.5, 37.5, 9]);
});

test('ARAM-95 cast clock drives the original mesh, texture atlas and emitter lifetime', async () => {
  const result = await animationFixture((T, asset) => {
    const source = new Float32Array([0,0,0,0,0, 1,0,0,1,0, 0,1,0,0,1]);
    const geometry = particleMesh(T, source.buffer);
    const model = { object: new T.Group(), motion: { cast: asset.animations[0] } };
    const pack = { system: 'test', start: .5, emitters: [
      { mesh: 0, texture: 0, lifetime: 1, particleLifetime: 1, isSingleParticle: 1, texDiv: [2, 2],
        frameRate: 4, color: { t: [0, 1], v: [[0, 0, 0, 1], [1, 0, 0, 1]] } },
    ] };
    let freed = false;
    const fx = spellLayer(T, model, { pack, meshes: [geometry], images: [{}], dispose() { freed = true; } });
    const group = model.object.children[0];
    fx.update(.1);
    const waiting = !group.visible;
    fx.update(.625);
    const particle = group.children[0];
    const frame = () => [particle.material.map.offset.toArray(), particle.material.color.r, group.children.length];
    const before = frame();
    fx.update(.625);
    const held = frame();
    fx.update(-1);
    const stopped = !group.visible;
    fx.dispose();
    return [waiting, geometry.getAttribute('uv').count, before, held, stopped, freed, model.object.children.length];
  });
  assert.deepEqual(result, [true, 3, [[0, 0], .5, 1], [[0, 0], .5, 1], true, true, 0]);
});

test('ARAM-96 effects load only for a running cast and discard cancelled or mismatched packs', async () => {
  const pending = [], cues = [];
  const context = {
    AbortController, data: { IdleLibrary: { Effects: { Base: '../effects/' } } },
    readStagePage(base, file, signal) {
      return new Promise((resolve) => pending.push({ base, file, signal, resolve }));
    },
  };
  const makePlayer = vm.runInNewContext(readFileSync(join(__dirname, 'viewer/stage/particles.js'), 'utf8') + '\nspellPlayer', context);
  const motion = { cast: { name: 'hero_spell2' }, cue: (name) => cues.push(name) };
  const player = makePlayer({}, { motion }, 'pack.html', { dataset: {} });
  player.cue('dance');
  player.advance(.05);
  player.cue('spell');
  player.advance(0);
  assert.equal(pending.length, 0);
  player.advance(.05);
  player.advance(.05);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].base + pending[0].file, '../effects/pack.html');
  player.cue('idle');
  assert.ok(pending[0].signal.aborted);
  player.cue('spell');
  player.advance(.05);
  pending[0].resolve('stale');
  await new Promise(setImmediate);
  player.advance(.05);
  assert.deepEqual(cues, ['dance', 'idle', 'idle', 'idle']);
  pending[1].resolve('{"clip":"hero_spell3"}');
  await new Promise(setImmediate);
  player.advance(0);
  assert.equal(cues.at(-1), 'idle');
  player.advance(.05);
  player.cue('spell');
  assert.deepEqual(cues.slice(-2), ['spell', 'spell']);
  assert.equal(pending.length, 2);
  player.dispose();
});

test('ARAM-96 texture limits release partial decodes before falling back to the cast', async () => {
  const header = Buffer.alloc(24);
  header.writeUInt32BE(2048, 16);
  header.writeUInt32BE(2048, 20);
  let decoded = 0, closed = 0;
  const read = vm.runInNewContext(readFileSync(join(__dirname, 'viewer/stage/particles.js'), 'utf8') + '\nspellAssets', {
    modelBlob: () => new Blob([header]),
    createImageBitmap() { decoded++; return { close() { closed++; } }; },
  });
  const raw = JSON.stringify({ clip: 'cast', system: 'test', emitters: [{ texture: 0 }],
    meshes: [], textures: Array(3).fill('iVBORw0KGgo') });
  await assert.rejects(read({}, raw, { name: 'cast' }, new AbortController().signal), /Invalid effect dimensions/);
  assert.equal(decoded, 2);
  assert.equal(closed, decoded);
});

test('ARAM-97 underground ice stays out of the portrait without clipping other rigs', async () => {
  const result = await animationFixture((T, asset) => {
    const root = asset.scene, mesh = root.children[0];
    const position = mesh.geometry.getAttribute('position');
    position.setXYZ(0, -20, -8, 0);
    position.setXYZ(1, 1, .2, 0);
    const size = (bounds) => [bounds.min.x, bounds.min.y, bounds.max.x, bounds.max.y];
    const full = size(motionBounds(T, root, null));
    const onStage = size(motionBounds(T, root, null, { ground: 0 }));
    const original = size(motionBounds(T, root, null));
    const shader = { vertexShader: '#include <skinning_vertex>', fragmentShader: '#include <clipping_planes_fragment>' };
    iceGround(shader);
    return [full, onStage, original, shader.vertexShader, shader.fragmentShader];
  });
  assert.deepEqual(result[0], [-20, -8, 1, 1]);
  assert.deepEqual(result[1], [0, 0, 1, 1]);
  assert.deepEqual(result[2], result[0]);
  assert.match(result[3], /<skinning_vertex>\s+iceHeight = transformed.y/);
  assert.match(result[4], /if \(iceHeight < 0\.0\) discard/);
});

test('ARAM-98 an older Vex GLB reuses the hidden atlas before decoding the body', () => {
  const results = compute([{}], [], () => {
    function inspect(bone, available, bodyIndex) {
      const def = (name, index) => ({ name, pbrMetallicRoughness: { baseColorTexture: { index, texCoord: 1 } } });
      const body = def('Body', bodyIndex), shadow = def('Shadow', 2);
      const doc = { nodes: [{ name: bone }], materials: [shadow, def('EyeDefault', 1), body],
        textures: available ? [{}, {}, {}] : [{}, {}] };
      restoreVexAtlas(doc);
      return body.pbrMetallicRoughness.baseColorTexture;
    }
    return [inspect('VFXUlt_Head', true, 0), inspect('VFXUlt_Head', true, 2),
      inspect('Head', true, 0), inspect('VFXUlt_Head', false, 0)];
  });
  const fixed = { index: 2, texCoord: 1 }, original = { index: 0, texCoord: 1 };
  assert.deepEqual(results, [fixed, fixed, original, original]);
});

test('ARAM-109 highlights and full report share ordered ids, links and exact page counts', () => {
  const games = Array.from({ length: 42 }, (_, i) => ({
    c: i % 3 + 1, date: '2026-03-' + String(21 - Math.floor(i / 2)).padStart(2, '0'),
    a: [101, 102], s: { seconds: 650, won: +(i % 7 < 5), kills: i, assists: 28, damage: 30000 - i },
    r: { a: [0], e: [] },
  }));
  const inspect = () => {
    const home = annualOverview();
    const read = () => {
      const { full, highlights } = storyEditions();
      return {
        all: full.map((s) => s.id), picked: highlights.map((s) => s.id),
        sections: highlights.map((s) => s.section),
        links: sectionLinks(highlights, 0), same: highlights.every((s) => full.includes(s)),
        sizes: storySizes,
      };
    };
    const first = read();
    lang = 'zh';
    hiddenNames = true;
    recordChoice.loss = 'damage';
    return [home, first, read(), storyEdition];
  };
  const [home, a, b, edition] = compute(games, [{ name: 'Nick', friend: true }], inspect);
  assert.equal(edition, 'highlights');
  assert.equal(a.same, true);
  assert.equal(a.all.length, new Set(a.all).size);
  assert.deepEqual(a.picked, a.all.filter((id) => a.picked.includes(id)));
  assert.deepEqual(a.picked.slice(0, 2), ['cover', 'letter']);
  assert.equal(a.picked.at(-1), 'card');
  assert.deepEqual(a.picked, b.picked);
  assert.deepEqual(a.all, b.all);
  assert.deepEqual(a.sizes, { highlights: a.picked.length, full: a.all.length });
  assert.equal(a.sizes.highlights, 13);
  assert.ok(a.all.length > a.picked.length);
  for (const n of Object.values(a.sizes)) assert.ok(home.includes(n + ' pages'));
  const jumps = [...a.links.matchAll(/data-jump="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(jumps, [...new Set(a.sections)].map((group) => a.sections.indexOf(group)));
  const shared = compute(games, [{ friend: true }], inspect, { Anonymous: true }, '#edition=full');
  assert.equal(shared[3], 'full');
  assert.deepEqual(shared[1].picked, a.picked);
});

test('ARAM-110 sparse modes omit empty friend pages, false favourites and weak comparisons', () => {
  const inspect = () => {
    const { full, highlights } = storyEditions();
    return [full.map((s) => s.id), highlights.map((s) => s.id), highlights.at(-1).detail];
  };
  const lone = compute([{ r: { a: [], e: [] } }], [], inspect);
  assert.deepEqual(lone[1], ['cover', 'letter', 'card']);
  assert.doesNotMatch(lone[2], /Signature champion/);
  const sparse = [
    { c: 1, a: [101, 102], s: { seconds: 299, won: 1, kills: 90 }, r: { a: [], e: [] } },
    { c: 2, a: [], s: { won: 0 }, r: { a: [], e: [] } },
    { c: 3, a: [], r: { a: [], e: [] } },
  ];
  const [full, picked] = compute(sparse, [], inspect);
  for (const key of ['pentas', 'streak', 'kills', 'damage', 'signature', 'lab', 'partners', 'golden',
    'trouble', 'rivals', 'network', 'solo', 'versus', 'friends']) assert.ok(!full.includes(key), key);
  assert.ok(picked.length <= 4);
  const rival = compute(sparse.map((g) => ({ ...g, r: { a: [], e: [0] } })), [{}], inspect);
  assert.ok(rival[0].includes('rivals'));
  assert.ok(!rival[0].includes('partners'));
  const sizes = compute([{}], [], () => [1, 3, 4, 9, 15, 22, 42, 60, 120, 996].map(highlightLimit));
  assert.deepEqual(sizes, [3, 4, 5, 6, 8, 10, 13, 16, 18, 21]);
});

test('ARAM-111 first pentakill keeps its cast and displaces other records from the same match', () => {
  const inspect = () => {
    const { full, highlights } = storyEditions();
    return [full.map((s) => s.id), highlights.map((s) => s.id), highlights.find((s) => s.cue === 'spell')?.art];
  };
  const special = { c: 53, s: { seconds: 300, pentas: 1, kills: 32, damage: 99000, assists: 20 } };
  const solo = compute([special], [], inspect, { Art: { Blitzcrank: 'atlas' } });
  assert.deepEqual(solo[1], ['cover', 'letter', 'pentas', 'card']);
  assert.equal(solo[2], 'Blitzcrank');
  const more = Array.from({ length: 35 }, (_, i) => ({
    c: i + 1, s: { seconds: 600, kills: i % 10, damage: 12345, assists: 9 },
  }));
  const [all, picked] = compute([special, ...more], [], inspect);
  for (const id of ['kills', 'damage']) {
    assert.ok(all.includes(id));
    assert.ok(!picked.includes(id));
  }
  assert.ok(picked.includes('pentas'));
  assert.ok(!picked.includes('signature'));
});

test('ARAM-111 a single match cannot reappear through first game or switchable performance records', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    c: i + 1, date: i === 9 ? '2026-03-01' : '2026-03-02',
    s: { seconds: 600, won: 0, kills: 18 - i, damage: 25000 + i, pentas: +(i === 9) },
  }));
  const inspect = () => {
    const candidates = chapters().filter((s) => ['first', 'pentas', 'loss'].includes(s.id));
    const picked = () => selectHighlights(candidates).map((s) => s.id);
    const titles = candidates.map((s) => s.id);
    const before = picked();
    recordChoice.loss = 'damage';
    return [titles, before, picked()];
  };
  assert.deepEqual(compute(rows, [], inspect), [['first', 'loss', 'pentas'], ['pentas'], ['pentas']]);
  rows[9].s.pentas = 0;
  assert.deepEqual(compute(rows, [], inspect), [['first', 'loss'], ['loss'], ['loss']]);
});

test('ARAM-111 ARAM and Arena prioritise assists and actual placement in short stories', () => {
  const read = () => storyEditions().highlights.map((s) => [s.id, s.lead, s.art]);
  const aram = compute([35, 22, 30].map((assists, i) => ({
    q: 450, c: i ? i : 53, s: { seconds: 330, won: +(i !== 2), assists, damage: 29000, kills: 8 },
  })), [], read, {
    Modes: [named('aram')], Queues: { 450: { Mode: 'aram', Pace: 'aram' } }, Art: { Blitzcrank: 'atlas' },
  });
  assert.deepEqual(aram.map(([id]) => id), ['cover', 'letter', 'assists', 'card']);
  assert.match(aram[2][1], /35/);
  assert.equal(aram[2][2], 'Blitzcrank');
  const arena = compute([8, 6, 6, 5].map((placement, i) => ({
    q: 1700, c: i + 1, s: { seconds: 700, placement, kills: 5 + i },
  })), [], read, severalModes, '#mode=arena');
  assert.match(arena.find(([id]) => id === 'finish')[1], /5th/);
  assert.doesNotMatch(JSON.stringify(arena), /Victory|you won|straight wins/);
  assert.ok(arena.length <= 5);
});

test('ARAM-112 personal copy compares game counts within the selected mode and escapes champion names', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({
    c: i < 15 || i === 19 ? 1 : 2, q: i < 16 ? 2400 : 420,
    s: { seconds: i < 16 ? 400 : 3500, won: i % 2, pentas: +(i === 0 || i === 8) },
  }));
  const read = () => Object.fromEntries(chapters().map((s) => [s.id, s.lead]));
  const extra = {
    Modes: [named('ranked'), named('mayhem')], Queues: severalModes.Queues, Catalog: { c1: ['A <B>', 'Hero'] },
  };
  const all = compute(rows, [], read, extra);
  assert.match(all.modes, /16 matches.*mayhem.*80\.0%/);
  assert.match(all.signature, /16 matches.*A &lt;B&gt;.*15.*mayhem/);
  assert.match(all.pentas, /Every pentakill came in .*mayhem/);
  const single = compute(rows, [], read, extra, '#mode=mayhem');
  assert.equal(single.modes, undefined);
  assert.doesNotMatch(single.pentas, /Every pentakill/);
  rows[19].s.pentas = 1;
  assert.doesNotMatch(compute(rows, [], read, extra).pentas, /Every pentakill/);
});

test('ARAM-112 short letters follow pick order and save record numbers for the next page', () => {
  const inspect = () => {
    const { highlights } = storyEditions();
    return [highlights[1].detail, highlights.at(-1).lead];
  };
  const rows = [35, 22, 30].map((assists, i) => ({
    c: i + 1, q: 450, s: { seconds: 400 + i, assists },
  }));
  const [aram, end] = compute(rows, [], inspect, {
    Modes: [named('aram')], Queues: { 450: { Mode: 'aram', Pace: 'aram' } },
    Catalog: { c1: ['A <B>', 'Hero'], c2: ['Second', 'Hero'] },
  });
  assert.match(aram, /Second and A &lt;B&gt;.*87.*29.*Revisit this match/s);
  assert.doesNotMatch(aram, /Most assists|<B>/);
  assert.equal((end.match(/Mar 1/g) || []).length, 1);
  const [arena] = compute(rows.map((g, i) => ({
    ...g, q: 1700, s: { ...g.s, placement: i + 5 },
  })), [], inspect, severalModes, '#mode=arena');
  assert.match(arena, /longest Arena game.*6:42/);
  assert.doesNotMatch(arena, /5th|Best finish/);
});

test('ARAM-113 switching keeps shared chapters and takes the nearest earlier page on a tie', () => {
  const indexes = compute([{}], [], () => {
    const full = ['cover', 'letter', 'other', 'main', 'a', 'b', 'card'].map((id) => ({ id }));
    const short = [full[0], full[1], full[3], full[6]];
    return [full.map((s) => storyPosition(full, short, s.id)),
      short.map((s) => storyPosition(full, full, s.id)), storyEdition];
  }, {}, '#edition=unknown');
  assert.deepEqual(indexes, [[0, 1, 1, 2, 2, 3, 3], [0, 1, 3, 6], 'highlights']);
});

test('ARAM-118 private year navigation is localized and the shared copy has no other year totals', () => {
  const rows = [{ q: 2400 }];
  const inspect = () => {
    const english = archiveYear();
    lang = 'zh';
    const chinese = archiveYear();
    const copy = anonymousSnapshot(data, view.Key, lang);
    data.Anonymous = true;
    return [english, chinese, archiveYear(), copy.Years === undefined, copy.Year];
  };
  const extra = { ...severalModes, Years: [{ Year: 2026, Matches: 1 }, { Year: 2025, Matches: 149 }] };
  const [en, zh, hidden, privateOnly, year] = compute(rows, [], inspect, extra);
  assert.match(en, /data-years.*Choose year.*2026/);
  assert.match(zh, /data-years.*2026/);
  assert.notEqual(en, zh);
  assert.equal(hidden, 2026);
  assert.equal(privateOnly, true);
  assert.equal(year, 2026);
  assert.equal(compute(rows, [], () => archiveYear()), 2026);
});

test('ARAM-119 a portrait fit measures the moving silhouette in camera space', async () => {
  const [width, depth, fit, flying] = await animationFixture((T, asset) => {
    const basis = new T.Group().quaternion.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2);
    const size = motionBounds(T, asset.scene, asset.animations[0], { basis, samples: 25 }).getSize(new T.Vector3());
    return [size.x, size.z, portraitFit(size, portraitProfile(53)), portraitProfile(136).hover];
  });
  assert.ok(width < 1e-6 && Math.abs(depth - 11) < 1e-6);
  assert.ok(fit.scale > 0 && fit.depth <= 7.41 && fit.orbit < 1 && flying > 0);
});

test('ARAM-120 lit portraits preserve cutouts and the ice floor while varying surface response', async () => {
  const result = await animationFixture((T) => {
    const base = new T.MeshBasicMaterial({ transparent: true, opacity: .65, alphaTest: .3, depthWrite: false });
    const lit = portraitMaterial(T, base, 127, true);
    const shader = { vertexShader: '#include <skinning_vertex>', fragmentShader:
      '#include <clipping_planes_fragment>\n#include <opaque_fragment>' };
    lit.onBeforeCompile(shader);
    return [lit.transparent, lit.opacity, lit.alphaTest, lit.depthWrite, lit.isMeshStandardMaterial,
      shader.fragmentShader.includes('iceHeight'), shader.fragmentShader.includes('studioEdge'),
      surfaceFinish(53, 'body')[1] > surfaceFinish(53, 'cloth')[1]];
  });
  assert.deepEqual(result, [true, .65, .3, false, true, true, true, true]);
});

test('ARAM-121 full, close and orbit lenses can freeze and restore an imported model', async () => {
  const result = await animationFixture((T) => {
    const rig = new T.Group(), camera = new T.PerspectiveCamera();
    const lens = studioCamera(T, rig, camera);
    const info = { focus: new T.Vector3(.2, .88, 0), fit: { width: 3, orbit: .75 } };
    lens.resize(8.6, true);
    lens.update(info, 0, 0);
    const full = camera.position.z;
    lens.update(info, 6, 0);
    const push = camera.position.z;
    lens.select('close', '', true);
    lens.update(info, 0, 0);
    const close = camera.position.clone();
    lens.select('orbit', '', true);
    lens.update(info, 2, 0);
    const angle = rig.rotation.y;
    lens.update(info, 0, 0);
    const paused = angle === rig.rotation.y;
    lens.resize(8.6, false);
    lens.update(null, 2, 0);
    return [close.z < push && push < full, close.y, angle > 0, paused, camera.fov, rig.rotation.y];
  });
  assert.deepEqual(result, [true, .88, true, true, 35, 0]);
});

test('ARAM-122 cast light follows the world emitter and clears with the spell', async () => {
  const result = await animationFixture((T) => {
    const scene = new T.Group(), object = new T.Group();
    object.position.x = 2;
    const emitter = { position: new T.Vector3(1, 2, 3), color: new T.Color(0x71ccff) };
    const model = { object, effects: { emitter } };
    const paint = castGlow(T, scene, new T.Texture());
    const [light, trail] = scene.children;
    paint(model, .04, 1);
    emitter.position.x = 3;
    paint(model, .04, .8);
    const sample = [light.position.x, light.intensity > 0, trail.visible, trail.children[1].position.x];
    model.effects.emitter = null;
    paint(model, .04, .7);
    return [...sample, light.intensity, trail.visible];
  });
  assert.deepEqual(result, [5, true, true, 3, 0, false]);
});

test('ARAM-123 one cancellable warmup feeds a bounded cache and never runs in shared copies', async () => {
  const data = { IdleLibrary: { Files: {} } };
  for (let i = 1; i < 6; i++) data.IdleLibrary.Files[i] = i + '-abc-def.html';
  const timers = new Map(), reads = [];
  const ctx = { data, document: { hidden: false }, navigator: {}, location: { protocol: 'file:' },
    AbortController, setTimeout(fn) { timers.set(fn, fn); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    modelBlob: (raw) => raw, source(base, file) { reads.push(file); return Promise.resolve('Z2xURg' + file); } };
  const b = vm.runInNewContext(readFileSync(join(__dirname, 'viewer/stage/backgrounds.js'), 'utf8') +
    '\nreadStagePage = source; ({ warmNext, readIdle, recentRigs })', ctx);
  b.warmNext(1);
  b.warmNext(2);
  assert.equal(timers.size, 1);
  [...timers.keys()][0]();
  timers.clear();
  const controller = new AbortController();
  for (const id of [2, 3, 4, 2, 5]) await b.readIdle(id, controller.signal);
  assert.equal(reads.length, 4);
  assert.deepEqual([...b.recentRigs.keys()], [4, 2, 5]);
  data.Anonymous = true;
  b.warmNext(1);
  await assert.rejects(b.readIdle(2, controller.signal), /Missing local asset/);
  data.Anonymous = false;
  ctx.document.hidden = true;
  b.warmNext(1);
  assert.equal(timers.size, 0);
});

test('ARAM-124 next and previous shots approach from opposite sides and settle at the same lens', async () => {
  const values = await animationFixture((T) => {
    const rig = new T.Group(), camera = new T.PerspectiveCamera();
    const lens = studioCamera(T, rig, camera);
    const info = { focus: new T.Vector3(), fit: { width: 4, orbit: .85 } };
    lens.resize(8, true);
    return [-1, 1, 0].map((direction) => {
      lens.select('full', 'cover', true, direction);
      lens.update(info, 0, 0);
      const entry = rig.rotation.y;
      lens.update(info, 2, 0);
      return [entry, rig.rotation.y, camera.position.z];
    });
  });
  assert.ok(values[0][0] < 0 && values[1][0] > 0 && values[2][0] === 0);
  assert.deepEqual(values[0].slice(1), values[1].slice(1));
  assert.deepEqual(values[0].slice(1), values[2].slice(1));
});

test('ARAM-125 time sweeps, chords and autoplay from the running score, even across a loop', () => {
  const result = compute([{}], [], () => {
    const silent = [chapterTiming(true).strike, pageInterval()];
    sound.music = true;
    trackStart = 3;
    track = {};
    mixer = { state: 'running', currentTime: trackStart + barSeconds * musicBars.length - .32 };
    const position = scoreTime();
    const section = chapterTiming(true), page = chapterTiming(false);
    const interval = pageInterval();
    mixer.state = 'suspended';
    return [silent, position + section.strike, section.harmony, musicBars[0][1], page.harmony,
      interval, scoreTime(), pageInterval()];
  });
  const [silent, at, chord, first, ordinary, interval, suspended, pausedInterval] = result;
  assert.deepEqual(silent, [.36, 8500]);
  assert.ok(Math.abs(at - 51.2) < 1e-8);
  assert.deepEqual(chord, first);
  assert.equal(ordinary, null);
  assert.equal(interval, 8320);
  assert.equal(suspended, null);
  assert.equal(pausedInterval, 8500);
});

test('ARAM-125 a rapid turn fades the previous beat and effects stay opt-in', () => {
  const result = compute([{}], [], () => {
    const notes = [];
    let cancelled = 0;
    mixer = { state: 'running', currentTime: 9, createGain: () => ({
      gain: { setTargetAtTime() { cancelled++; } }, connect() {}, disconnect() {},
    }) };
    playCue = (bus, name, at, chord) => notes.push([name, at, chord]);
    soundCue('back', .25);
    sound.effects = true;
    soundCue('forward', .25, [45, 50, 57]);
    soundCue('back', .125);
    return [notes, cancelled];
  });
  assert.deepEqual(result, [[['forward', 9.25, [45, 50, 57]], ['back', 9.125, null]], 1]);
});

test('ARAM-126 atmosphere and actions follow the selected record, streak and chapter', () => {
  const rows = [
    { c: 126, s: { won: 1, seconds: 900, damage: 80000 } },
    { c: 53, s: { won: 1, seconds: 900, damage: 50000 } },
  ];
  const result = compute(rows, [], () => {
    const deck = chapters();
    const scenes = ['cover', 'signature', 'clock', 'damage', 'streak', 'pentas', 'card'].map((id) =>
      chapterAtmosphere({ id }).match(/atmosphere-(\w+)/)[1]);
    return [deck.filter((s) => ['damage', 'streak'].includes(s.id)).map((s) => [s.art, s.cue]), scenes,
      chapterAtmosphere({ id: 'modes' }), awardConfetti().includes('award-foil')];
  }, { Art: { Jayce: 'a', Jayce_2: 'b', Blitzcrank: 'c' }, Rankings: {} });
  assert.deepEqual(result, [[['Jayce_2', 'spell'], ['Blitzcrank', 'dance']],
    ['rays', 'rays', 'moon', 'burst', 'gold', 'burst', 'afterglow'], '', true]);
});

test('ARAM-127 a duo uses the most frequent complete pair, excluding opponents and identities', () => {
  const rows = [
    { c: 53, r: { a: [0], c: [142], e: [1] } },
    { c: 126, r: { a: [1, 0], c: [142, 53], e: [] } },
    { c: 126, r: { a: [0], c: [53], e: [] } },
  ];
  const names = [{ friend: true, name: 'Private nickname' }, { friend: true }];
  const extra = { Art: { Jayce: 'a', Blitzcrank: 'b', Zoe: 'c' } };
  const read = () => {
    const pair = duoScene('partners');
    const art = chapterAtmosphere(pair && { ...pair, id: 'partners' });
    return [pair, duoScene('friends'), duoScene('rivals'), art.includes('paired-art'), art.includes('Private nickname')];
  };
  const pair = { art: 'Jayce', partner: 53, second: 'Blitzcrank' };
  assert.deepEqual(compute(rows, names, read, extra), [pair, pair, {}, true, false]);
  assert.deepEqual(compute([{ c: 53, r: { a: [0], e: [] } }], names, read, extra), [{}, {}, {}, false, false]);
});

const reportModes = JSON.parse(readFileSync(join(__dirname, 'assets', 'modes.json'), 'utf8')).Modes;
function modeSample(entries, inspect, hash = '', people = []) {
  const Games = [], Queues = {}, Modes = [];
  for (const [key, list] of Object.entries(entries)) {
    const { Key, Label, Names, Short, Queues: map, Pace } = reportModes.find((m) => m.Key === key);
    const q = Number(Object.keys(map)[0]);
    Modes.push({ Key, Label, Names, Short, Rankings: {} });
    Queues[q] = { Mode: key, Names: map[q].Names, Pace };
    for (const g of list) Games.push({ ...g, q });
  }
  return compute(Games, people, inspect, { Modes, Queues, Rankings: {} }, hash);
}

test('ARAM-128 single, balanced, skewed and disjoint profiles keep their actual distributions', () => {
  const read = () => {
    const { played, tied, kind } = modeMix();
    const chapter = modeStory();
    return [view.Key, kind, tied.length, modeShareLine(played), crossoverChampions().map((h) => [h.id, h.modes.length]),
      chapter?.title, modeGallery(), hasSignature, chapters().map((s) => s.id)];
  };
  const solo = modeSample({ ranked: [{}] }, read);
  assert.equal(solo[0], 'ranked');
  assert.equal(solo[6], '');
  assert.ok(!solo[8].includes('modeStory') && !solo[8].includes('signature'));
  const tied = modeSample({ ranked: [{ c: 1 }], arena: [{ c: 2 }], aram: [{ c: 3 }] }, read);
  assert.equal(tied[1], 'close');
  assert.equal(tied[2], 3);
  assert.match(tied[3], /3<\/b> modes tied/);
  assert.equal(tied[5], 'Mode debuts');
  const even = modeSample({ normal: [{ c: 1 }, { c: 2 }], bots: [{ c: 2 }, { c: 1 }] }, read);
  assert.deepEqual(even[4], [[1, 2], [2, 2]]);
  assert.ok(!even[7] && !even[8].includes('signature'));
  const rare = modeSample({ arena: [{}], ranked: Array(3000).fill({}) }, read);
  assert.equal(rare[1], 'dominant');
  assert.match(rare[3], /99\.9%/);
  assert.match(rare[6], /&lt;0\.1%/);
  assert.deepEqual(rare[4], [[1, 2]]);
  const rotated = modeSample({ normal: Array(7).fill({}), ranked: [{}, {}, {}] }, read);
  assert.equal(rotated[1], 'mixed');
});

test('ARAM-129 every mode has its own opening, environment and localized ceremony', () => {
  const read = () => ['en', 'zh'].map((language) => {
    lang = language;
    return [modeOverture(), prologueCopy().includes(modeOverture()), ceremonyOpening(1), openingLine(), modeScenery()];
  });
  const s = { won: 1, seconds: 600, kills: 12, assists: 18, damage: 12000, placement: 1 };
  const sample = [{ s, a: [101, 102] }, { s, a: [102, 101] }];
  const views = [modeSample({ ranked: sample, normal: sample }, read),
    ...reportModes.map(({ Key }) => modeSample({ [Key]: sample }, read))];
  for (const language of [0, 1]) {
    for (const i of [0, 2, 4]) assert.equal(new Set(views.map((v) => v[language][i])).size, views.length);
    assert.ok(views.every((v) => v[language][1]));
  }
  const opening = (key) => views[1 + reportModes.findIndex((v) => v.Key === key)][0][3];
  assert.match(opening('mayhem'), /<b>1<\/b> augment combination/);
  assert.match(opening('aram'), /<b>60<\/b> takedowns/);
  assert.match(opening('arena'), /first place <b>2<\/b>/);
  assert.doesNotMatch(JSON.stringify(views), /undefined|NaN|Infinity/);
});

test('ARAM-131 ranked form, arena finishes and per-minute values only use eligible matches', () => {
  const read = () => {
    const report = modeStory();
    return [report?.text, report?.tape?.map((g) => g.s.won), report?.placements?.map((a) => [a[0].s.placement, a.length]),
      report?.rows.map((r) => [r.value, r.caption]), report && modeBoard(report).links.every((link) =>
        link.matches.length && link.matches.every((g) => games.includes(g)))];
  };
  const ranked = modeSample({ ranked: [{}, ...Array(20).fill({ s: { won: 0 } }), ...Array(5).fill({ s: { won: 1 } })] }, read);
  assert.match(ranked[0], /100\.0%.*5 games.*0\.0%.*20/);
  assert.deepEqual(ranked[1], Array(20).fill(0));
  const arena = modeSample({ arena: [null, 0, 2, 1, 5, 2].map((placement) => ({ s: { placement } })) }, read);
  assert.deepEqual(arena[2], [[1, 1], [2, 2], [5, 1]]);
  assert.match(arena[0], /1 first-place finish/);
  const aram = modeSample({ aram: [{ s: { seconds: 90, damage: 90000 } }, { s: { seconds: 600, damage: 12000 } },
    { s: { seconds: 300, damage: 3000 } }, { s: { seconds: 600 } }] }, read);
  assert.deepEqual(aram[3], [['1,000', '2 matches']]);
  assert.ok([ranked, arena, aram].every((r) => r[4]));
});

test('ARAM-132 render all queue families with sparse, missing, tied and mixed records', () => {
  const inspect = () => {
    const result = [];
    for (const language of ['zh', 'en']) {
      lang = language;
      const { full, highlights } = storyEditions();
      const report = modeStory();
      const markup = annualOverview() + full.map(storySpread).join('') + JSON.stringify(ceremonyAwards());
      result.push([full.map((s) => s.id), highlights.map((s) => s.id),
        /NaN|Infinity|undefined|\[object Object\]/.test(markup),
        !report || modeBoard(report).links.every((link) => link.matches.length && link.matches.every((g) => games.includes(g)))]);
    }
    return result;
  };
  const set = {};
  for (const { Key } of reportModes) {
    const list = Array.from({ length: 32 }, (_, i) => ({
      c: 1 + i % 4, date: '2026-03-' + String(1 + i % 25).padStart(2, '0'),
      s: i % 4 ? { won: i % 2, seconds: 600, kills: 10, damage: 13000, assists: 2,
        ...(Key === 'arena' ? { placement: i % 8 + 1 } : {}) } : undefined,
      a: Key === 'mayhem' ? [101, 102] : [],
    }));
    set[Key] = list;
    for (const size of [1, 2, 32]) {
      const result = modeSample({ [Key]: list.slice(0, size) }, inspect);
      assert.deepEqual(result[0], result[1], Key);
      assert.deepEqual(result[0].slice(2), [false, true], Key + size);
    }
  }
  for (const key of ['all', ...Object.keys(set)]) {
    const result = modeSample(set, inspect, '#mode=' + key);
    assert.deepEqual(result[0], result[1], key);
    assert.deepEqual(result[0].slice(2), [false, true], key);
  }
});

test('ARAM-132 combined medals and AP encounters follow the modes actually played', () => {
  const gamesByMode = { ranked: [{}], arena: [{}] };
  const killGoal = () => medals().find((medal) => medal.stat === 'kills').goal;
  assert.equal(modeSample(gamesByMode, killGoal), 20);
  assert.equal(modeSample(gamesByMode, killGoal, '#mode=arena'), 15);
  const aramOnly = modeSample({ aram: [{}, {}], ranked: [{}] }, () => {
    const source = modeList.find((m) => m.Key === 'aram');
    source.Builds = { 35: { Self: 0, SelfAP: 0, Ally: 2, AllyAP: 1, Enemy: 3, EnemyAP: 2 } };
    const chapter = chapters().find((c) => c.id === 'ap');
    return [chapter.section, chapter.title, chapter.detail.includes('3 / 5'), abyssExperiment().mode.Key];
  });
  assert.equal(aramOnly[0], 3);
  assert.match(aramOnly[1], /ARAM/);
  assert.deepEqual(aramOnly.slice(2), [true, 'aram']);
});

test('ARAM-133 combat pairs require overlap, coverage and complete pace evidence', () => {
  const values = { damage: 20000, deaths: 0, assists: 10, taken: 20000 };
  const names = ['Skirmisher', 'Catalyst', 'Vanguard', 'Sentinel', 'Bulwark', 'Warden'];
  const metrics = Object.keys(values);
  const read = () => {
    const p = styleProfile();
    return [p.role, p.lead, p.traits[0].matches.length, profileGame(p.lead)?.s.seconds];
  };
  for (let i = 0; i < metrics.length; i++) {
    for (let j = i + 1; j < metrics.length; j++) {
      const pair = { seconds: 600, [metrics[i]]: values[metrics[i]], [metrics[j]]: values[metrics[j]] };
      const list = Array.from({ length: 10 }, (_, c) => ({ c: c + 1, s: pair }));
      list.unshift({ s: { ...pair, seconds: 299 } });
      assert.deepEqual(compute(list, [], read), [names.shift(), i, 10, 600]);
    }
  }
  const split = Array.from({ length: 20 }, (_, i) => ({
    c: i + 1, s: { seconds: 600, damage: i < 10 ? 20000 : 0, assists: i >= 10 ? 10 : 0 },
  }));
  assert.deepEqual(compute(split, [], read), ['Blaster', 0, 10, 600]);
  const sparse = split.slice(0, 10).concat(Array.from({ length: 100 }, (_, i) => ({ c: 1 + i })));
  assert.deepEqual(compute(sparse, [], read), ['Collector', 0, 100, null]);
  const offPace = { c: 22, s: { seconds: 2500, damage: 21000 } };
  assert.deepEqual(compute([...split.slice(0, 10), offPace], [], read), ['Blaster', 0, 10, 600]);
});

test('ARAM-134 habit titles adapt to single, tied, social, mixed and sparse histories', () => {
  const list = Array.from({ length: 10 }, (_, i) => ({ c: 1 + i % 2, hour: i % 2 ? 11 : 13 }));
  const read = () => {
    const p = styleProfile();
    return [p.name, p.traits.map((x) => x.key), p.traits[0].matches.length];
  };
  assert.equal(modeSample({ ranked: list }, read)[0], 'Free-form Explorer');
  assert.equal(modeSample({ ranked: list.map(() => ({ c: 1 })) }, read)[0], 'Evening Specialist');
  assert.equal(modeSample({ ranked: list, arena: list }, read)[0], 'Free-form Switcher');
  assert.equal(modeSample({ ranked: list, aram: list, normal: list }, read)[0], 'Free-form Voyager');
  const podium = list.map((game, i) => ({ ...game, s: { won: 1, placement: i < 3 ? 1 : 2 } }));
  assert.deepEqual(modeSample({ arena: podium }, read).slice(0, 3), ['Free-form Champion', ['arena', 'streak'], 3]);
  const contacts = [{ friend: true, name: 'PrivateName' }];
  const together = (n) => list.map((game, i) => i >= n ? game : { ...game, r: { a: [0], e: [] } });
  assert.equal(modeSample({ clash: together(9) }, read, '', contacts)[0], 'Free-form Companion');
  assert.equal(modeSample({ clash: together(3) }, read, '', contacts)[0], 'Free-form Explorer');
  assert.equal(modeSample({ normal: list.slice(0, 9) }, read)[0], 'Afternoon Explorer');
  assert.deepEqual(modeSample({ bots: [{}] }, read), ['Evening Explorer', ['debut'], 1]);
  const easy = Array.from({ length: 3000 }, () => ({}));
  const result = modeSample({ ranked: easy, arena: [{ c: 2, s: { placement: 1 } }] }, read);
  assert.notEqual(result[0], 'Evening Champion');
  assert.equal(result[2], 3000);
});

test('ARAM-135 evidence links stay scoped, chronological, bilingual and free of private fields', () => {
  const games = Array.from({ length: 16 }, (_, i) => ({
    q: i < 12 ? 420 : 2400, c: 1 + i % 4, hour: 2, date: '2026-03-' + (31 - i),
    s: { won: 1, seconds: 600, damage: 17500, assists: 4, pentas: i === 3 ? 2 : 0 },
    r: { a: [0], e: [] },
  }));
  const inspect = () => ['zh', 'en'].map((language) => {
    lang = language;
    const profile = styleProfile();
    const card = chapters().find((s) => s.id === 'personality');
    const links = [...profile.traits, ...profile.axes.slice(0, 4)];
    for (const x of links) {
      if (!x.matches.every((g, i, rows) => games.includes(g) && (!i || games.indexOf(g) > games.indexOf(rows[i - 1])))) return null;
    }
    const penta = profile.traits.find((h) => h.key === 'penta');
    const f = posterFacts();
    const html = profileBody(profile) + storySpread(card) + personaOverview(profile);
    return [profile.traits.map((x) => x.key), card.heading === f.name, card.art === splash(profile.hero),
      penta.value, penta.matches.length, /PrivateName|undefined|NaN|Infinity|<script>/.test(html + JSON.stringify(f)),
      f.traits.map((item) => Object.keys(item)), /data-poster="profile"/.test(html),
      html.includes('data-axis="0"'), html.includes('data-axis="1"')];
  });
  const result = compute(games, [{ friend: true, name: 'PrivateName' }], inspect, severalModes, '#mode=ranked');
  assert.deepEqual(result[0][0], result[1][0]);
  assert.deepEqual(result[1].slice(1, 6), [true, true, '2 pentas', 1, false]);
  assert.deepEqual(result[1].slice(7), [true, true, false]);
  assert.ok(result[0][6].every((keys) => keys.join(',') === 'label,value'));
  assert.equal(result[0][0].length, 4);
});

test('ARAM-136 incomplete profiles keep unknown axes distinct from zero and escape the debut champion', () => {
  const sample = [{ s: { seconds: 600, damage: 0 } }];
  const read = () => {
    const p = styleProfile();
    const chart = personalityChart(p);
    return [chart.includes('No data'), chart.includes('Damage 0.0%'), chart.includes('class="dial-trace"><polygon'),
      profileBody(p), posterFacts().axes[1].share];
  };
  const result = compute(sample, [], read, { Catalog: { c1: ['A <script>', 'Hero'] } });
  assert.deepEqual(result.slice(0, 3), [true, true, false]);
  assert.match(result[3], /A &lt;script&gt;/);
  assert.doesNotMatch(result[3], /<script>|NaN|Infinity|data-axis=/);
  assert.equal(result[4], null);
});

test('ARAM-137 social timelines count distinct games, exact recurring lineups and monthly intersections', () => {
  const people = [{ friend: true }, { friend: true }, { friend: true }, {}, {}];
  const rows = [
    { date: '2026-03-19', r: { a: [1, 0], c: [55, 81], e: [2, 3] } },
    { date: '2026-03-17', r: { a: [0, 1, 2], c: [81, 55, 34], e: [3] } },
    { date: '2026-02-02', r: { a: [0, 1], c: [81, 55], e: [4] } },
    { date: '2026-01-03', r: { a: [], e: [] } }, { date: '2026-01-02' },
  ];
  const out = compute(rows, people, () => {
    const [allies, crews, opponents] = memoryTabs;
    const one = memorySlice(crews, 1);
    return [
      memoryTabs.map((t) => [t.key, t.games.length, memorySlice(t).items.length, t.months.slice(0, 3)]),
      memorySlice(allies, 2).items.map((item) => item.matches.length),
      one.matches.map((g) => g.date), one.items[0].matches[0] === games[2],
      memorySlice(opponents).items.map((row) => row.people[0].id), games[0].r.a,
      allyChampion(games[0], 0), memoryRoster(games[0], false), memorySummary(one),
    ];
  });
  assert.deepEqual(out[0], [['friends', 3, 3, [0, 1, 2]], ['crews', 2, 1, [0, 1, 1]], ['opponents', 2, 2, [0, 0, 2]]]);
  assert.deepEqual(out.slice(1, 7), [[2, 2, 1], ['2026-02-02'], true, [3, 2], [1, 0], 81]);
  assert.match(out[7], /Friend 02.*55.*Friend 01.*81/);
  assert.doesNotMatch(out[8], /%|NaN|undefined/);
});

test('ARAM-137 enemy-only and sparse views omit unrelated lists and inactive searches', () => {
  const read = () => [memoryTabs.map((s) => s.key), !!memoryOverview(), duoReports.size];
  assert.deepEqual(compute([{}, { r: { a: [], e: [] } }], [], read), [[], false, 0]);
  const enemy = { r: { a: [], e: [0] } };
  assert.deepEqual(compute([enemy], [{}], read), [[], false, 0]);
  assert.deepEqual(compute([enemy], [{ friend: true }], read), [['opponents'], true, 0]);
  assert.deepEqual(compute([enemy, enemy], [{}], read), [['opponents'], true, 0]);
  const ally = { r: { a: [0, 1], e: [] } };
  assert.deepEqual(compute([ally], [{ friend: true }, { friend: true }], read), [['friends'], true, 2]);
});

test('ARAM-138 annual aliases follow the same contact across mode switches and privacy changes', () => {
  const people = [{ name: 'Private <A>', friend: true }, { name: 'Private <A>', friend: true }];
  const a = { r: { a: [0], e: [] } }, b = { r: { a: [1], e: [] } };
  const views = { normal: [a, a, a, a, b], ranked: [b, b, a] };
  const inspect = () => {
    const slice = memorySlice(memoryTabs[0]);
    const markup = () => slice.items.map((row, i) => memoryRow(row, i, 'friends')).join('') +
      memoryRoster(games[0], false) + memoryOverview();
    const visible = markup();
    hiddenNames = true;
    return [social.partners.map(nameOf), markup(), visible, memoryOverview(), slice.matches.length];
  };
  const all = modeSample(views, inspect, '', people);
  const ranked = modeSample(views, inspect, '#mode=ranked', people);
  assert.deepEqual(all[0], ['Friend 01', 'Friend 02']);
  assert.deepEqual(ranked[0], ['Friend 02', 'Friend 01']);
  assert.equal(ranked[4], 3);
  assert.doesNotMatch(ranked[1] + ranked[3], /Private/);
  assert.doesNotMatch(ranked[2], /<A>/);
  assert.match(ranked[2], /Private &lt;A&gt;/);
});

test('ARAM-139 duo memories preserve event order, merge shared milestones and skip unrelated matches', () => {
  const entries = Array.from({ length: 10 }, (_, i) => ({
    date: i === 9 ? '2026-01-01' : '2026-02-' + String(10 - i).padStart(2, '0'),
    q: i < 9 ? 420 : 2400, s: { won: i === 9 ? 1 : undefined, seconds: i === 9 ? 299 : 300, pentas: +(i === 8 || i === 9) },
    r: { a: [0], e: [] },
  }));
  const inspect = () => {
    const d = duoReports.get(0);
    const list = duoMemories(d);
    return [list.map((m) => m.keys), list.map((m) => m.matches[0].date), duoMemoryPanel(d)];
  };
  const result = compute([{}, ...entries], [{ friend: true }], inspect, severalModes);
  assert.deepEqual(result[0], [['first', 'firstWin'], ['penta', 'return', 'mode'], ['milestone', 'last']]);
  assert.deepEqual(result[1], ['2026-01-01', '2026-02-02', '2026-02-10']);
  assert.match(result[2], /32 days later/);
  const single = compute([entries[9]], [{ friend: true }], inspect, severalModes);
  assert.deepEqual(single[0], [['first', 'firstWin']]);
  assert.doesNotMatch(single[2], /undefined|NaN|Most recent game|data-duo-stat="pairs"/);
});

test('ARAM-140 anonymous duo artwork uses verified pairs, hourly totals and known outcomes only', () => {
  const inspect = () => duoPosterFacts(duoReports.get(0));
  const people = [{ name: 'SecretName', friend: true }, { friend: true }];
  const first = { date: '2026-01-05', hour: 3, minute: 37, c: 53, r: { a: [1, 0], c: [22, 126], e: [] }, s: { won: 1 } };
  const last = { ...first, c: 85, s: undefined };
  const pair = compute([first, last], people, inspect, { Region: 'SecretRegion' });
  assert.deepEqual(pair.champions, [53, 126]);
  assert.equal(pair.pairLeader, false);
  assert.deepEqual([pair.known, pair.wins, pair.hours[3], pair.total], [1, 1, 2, 2]);
  assert.doesNotMatch(JSON.stringify(pair), /Secret|2026-01-05|minute|alias|nickname|userId/);
  const old = compute([{ c: 53, r: { a: [0], e: [] } }], people, inspect);
  assert.deepEqual([old.known, old.pairCount, old.champions], [0, 0, [53]]);
});
test('ARAM-141 story scope follows the featured group, individual opponent or all allied friends', () => {
  const people = [{ name: 'Same', friend: true }, { name: 'Same', friend: true }, { friend: true }];
  const games = [
    { date: '2026-03-05', r: { a: [0, 1], e: [] } },
    { date: '2026-03-04', r: { a: [1, 0], e: [] } },
    { date: '2026-03-03', r: { a: [1, 2], e: [] } },
    { date: '2026-02-01', r: { a: [2, 1], e: [] } },
    { date: '2026-01-03', r: { a: [1], e: [0] } },
  ];
  const inspect = () => {
    const focus = featuredMemory();
    return [focus.action, focus.games.length, focus.months.slice(0, 3), focus.people.map((p) => p.id),
      new Set(social.people.map(nameOf)).size];
  };
  assert.deepEqual(compute(games, people, inspect), ['crews', 2, [0, 0, 2], [1, 0], 3]);
  assert.deepEqual(compute([games[0], games[4]], people, inspect), ['opponents', 1, [1, 0, 0], [0], 3]);
  assert.deepEqual(compute(games.slice(0, 1), people, inspect), ['friends', 1, [0, 0, 1], [], 3]);
});

test('ARAM-142 single-game nominees retain each champion’s own peaks and all ties beyond the stage', () => {
  const rows = [
    [1, 2], [4, 99, 299], [3, 20], [2, 20], [1, 20], [2, 20], [4, 20],
    [5, 1], [6, 0], [7], [8, 10, 200],
  ].map(([c, kills, seconds = 300]) => ({ c, s: { seconds, kills } }));
  const read = () => {
    const award = ceremonyAwards().find((a) => a.key === 'kills');
    const indices = (item) => item.rows.map((g) => games.indexOf(g));
    return [
      award.portrait, indices(award), award.tied,
      award.nominees.map((n) => [n.portrait, n.metric, n.won, indices(n)]),
      award.joint.map((n) => [n.portrait, n.won, indices(n)]),
    ];
  };
  assert.deepEqual(compute(rows, [], read), [
    3, [2, 3, 4, 5, 6], 4,
    [[3, '20 kills', true, [2]], [2, '20 kills', true, [3, 5]], [1, '20 kills', true, [4]]],
    [[3, true, [2]], [2, true, [3, 5]], [1, true, [4]], [4, true, [6]]],
  ]);
  assert.deepEqual(compute(rows.slice(6), [], read), [
    4, [0], 1, [[4, '20 kills', true, [0]], [5, '1 kill', false, [1]]], [],
  ]);
});

test('ARAM-142 roster nominees require repeat picks and preserve escaped, distinct names and match references', () => {
  const rows = [1, 2, 1, 3, 2, 1].map((c) => ({ c }));
  const read = () => {
    const a = ceremonyAwards()[0];
    return [a.tied, a.nominees.map((n) => [n.winner, n.won, n.rows.map((g) => games.indexOf(g))]),
      a.joint.map((n) => n.portrait)];
  };
  const catalog = { Catalog: { c1: ['A <B>', 'A'], c2: ['C & D', 'B'] } };
  assert.deepEqual(compute(rows, [], read, catalog), [1,
    [['A &lt;B&gt;', true, [0, 2, 5]], ['C &amp; D', false, [1, 4]]], []]);
  assert.deepEqual(compute(rows.slice(0, 5), [], read, catalog), [2,
    [['A &lt;B&gt;', true, [0, 2]], ['C &amp; D', true, [1, 4]]], [1, 2]]);
});

test('ARAM-143 mode awards rank crossover breadth, disjoint modes, distinct augment games and Arena finishes', () => {
  const read = () => {
    const award = modeAward();
    return [award.tied, award.nominees.map((n) => [
      n.portrait || n.augment || n.winner, n.metric, n.won, n.rows.map((g) => games.indexOf(g)),
    ])];
  };
  const views = { ranked: [{ c: 2 }, { c: 1 }, { c: 1 }], normal: [{ c: 1 }, { c: 2 }], bots: [{ c: 4 }] };
  assert.deepEqual(modeSample(views, read), [2, [[1, '2 modes', true, [1, 2, 3]], [2, '2 modes', true, [0, 4]]]]);
  assert.deepEqual(modeSample({ ranked: [{ c: 1 }], normal: [{ c: 2 }] }, read),
    [2, [['Ranked', '1 match', true, [0]], ['Normal', '1 match', true, [1]]]]);
  const mayhem = [{ a: [101, 101, 102] }, { a: [102, 99] }];
  assert.deepEqual(modeSample({ ...views, mayhem }, read, '#mode=mayhem'), [1, [
    [102, '2 matches', true, [0, 1]], [101, '1 match', false, [0]], [99, '1 match', false, [1]],
  ]]);
  const arena = [[2, 4], [1, 1], [2, 1], [1, 1], [3, 5], [4, 0]].map(([c, placement]) => ({ c, s: { placement } }));
  assert.deepEqual(modeSample({ arena }, read), [2, [
    [1, '1st', true, [1, 3]], [2, '1st', true, [2]], [3, '5th', false, [4]],
  ]]);
});

test('ARAM-143 solo, collective and achievement awards have no invented contenders', () => {
  const read = () => {
    const awards = ceremonyAwards();
    return [awards.every((a) => !a.nominees.length && !a.joint.length && a.tied === 1), awards.map((a) => a.title)];
  };
  assert.deepEqual(compute([{}], [], read), [true, ['Opening game']]);
  const wins = Array.from({ length: 10 }, () => ({ c: 1, s: { seconds: 600, won: 1, pentas: 1 } }));
  const [solo, titles] = modeSample({ ranked: wins }, read);
  assert.ok(solo && titles.includes('Ranked momentum') && titles.includes('Pentakill spotlight') &&
    titles.includes('Achievement of the year'));
  const ally = { r: { a: [0], e: [] } };
  const clash = modeSample({ clash: [ally, ally] }, read, '', [{ friend: true }]);
  assert.ok(clash[0] && clash[1].includes('Better together'));
  const normal = modeSample({ normal: [{ c: 1 }, { c: 2 }] }, read);
  assert.ok(normal[0] && normal[1].includes('Roster explorer'));
});

test('ARAM-144 only awards with a shortlist get an unscored nomination step', () => {
  const read = () => {
    presentations = ceremonyAwards();
    awardSteps = ceremonySequence(presentations);
    const order = awardSteps.map(({ phase, number }) => [phase, number]);
    const markup = awardSteps.map((step) => presentationCopy(step, presentations[step.number - 1]));
    return [order, markup];
  };
  const [solo, keepsake] = compute([{}], [], read);
  assert.deepEqual(solo, [['opening', 0], ['winner', 1], ['honors', 2]]);
  assert.ok(keepsake[1].includes('data-evidence'));
  const [steps, markup] = compute([2, 1, 2, 1, 2].map((c) => ({ c })), [], read, {
    Catalog: { c2: ['Leader', 'Leader'], c1: ['Second <pick>', 'Second'] },
  });
  assert.deepEqual(steps.slice(0, 3), [['opening', 0], ['nominees', 1], ['winner', 1]]);
  assert.match(markup[1], /Second &lt;pick&gt;[\s\S]*Leader/);
  assert.doesNotMatch(markup[1], /3 matches|2 matches|prize-stat|data-evidence|data-joint|<pick>/);
  assert.match(markup[2], /<h2>Leader<\/h2>[\s\S]*<span>3<\/span> matches/);
  assert.match(markup.at(-1), /data-present="2"/);
});

test('ARAM-145 each co-winner gets their own scene, citation and records, including offstage ties', () => {
  const games = [1, 2, 3, 4, 4, 5].map((c, i) => ({
    c, date: '2026-03-0' + (8 - i), s: { seconds: 600, assists: c === 5 ? 7 : 12 },
  }));
  const read = () => {
    const item = ceremonyAwards().find((a) => a.key === 'assists');
    const chosen = winnerSpotlight(item, 3);
    const list = awardChoices(item);
    const en = [chosen.winner, chosen.speech, awardScene(chosen), chosen.rows.length, item.rows.length,
      list.map((c) => c.rows.length), list[3].rows === chosen.rows, list.at(-1).rows === item.rows];
    lang = 'zh';
    const local = ceremonyAwards().find((a) => a.key === 'assists');
    return [en, winnerSpotlight(local, 3).speech, sharedPodium(local, 3), awardScene(winnerSpotlight(local, 3))];
  };
  const [en, zh, buttons, scene] = compute(games, [], read, { Catalog: { c4: ['Fourth', 'Four', 'sample'] } });
  assert.equal(en[0], 'Fourth');
  assert.match(en[1], /Fourth on Mar 5/);
  assert.deepEqual(en[2], { art: 'c4', cue: 'dance' });
  assert.deepEqual(en.slice(3), [2, 5, [1, 1, 1, 2, 5], true, true]);
  assert.match(zh, /Four/);
  assert.match(buttons, /data-joint="-1"[\s\S]*04 \/ 04[\s\S]*data-joint="1"/);
  assert.deepEqual(scene, en[2]);
});

test('ARAM-145 Arena co-winners and other nominees keep their best placements separate', () => {
  const arena = [[1, 1], [1, 1], [2, 2], [3, 1]].map(([c, placement]) => ({ c, s: { placement } }));
  const result = modeSample({ arena }, () => {
    const a = modeAward();
    const winner = winnerSpotlight(a, 1);
    return [winner.portrait, winner.metric, awardChoices(a).map((c) => [c.metric, c.rows.map((g) => g.c)])];
  });
  assert.deepEqual(result, [3, '1st', [['1st', [1, 1]], ['1st', [3]], ['2nd', [2]], ['3 matches', [1, 1, 3]]]]);
});

test('ARAM-146 honors and the poster credit ties without exporting identity or evidence', () => {
  const read = () => {
    presentations = ceremonyAwards();
    awardSteps = ceremonySequence(presentations);
    const wall = presentationCopy(awardSteps.at(-1));
    const facts = posterFacts().awards[0];
    return [wall.includes(awardResult(presentations[0].winner, 2)), facts];
  };
  const [shared, copy] = compute([1, 2, 1, 2].map((c) => ({ c })), [{ name: 'Private alias' }], read,
    { Catalog: { c1: ['A & B', 'A'], c2: ['C', 'D'] } });
  assert.ok(shared);
  assert.match(copy.winner, /2-way tie/);
  assert.deepEqual(Object.keys(copy).sort(), ['icon', 'title', 'winner']);
  assert.doesNotMatch(JSON.stringify(copy), /Private alias|&amp;|2026-/);
});

test('ARAM-148 champion memoir metrics use independent evidence within the selected mode', () => {
  const views = {
    ranked: [
      { c: 2, s: { won: 1, kills: 4, deaths: 0, assists: 2 } },
      { c: 3, s: { won: 1, kills: 30, deaths: 1, assists: 90 } },
      { c: 2, s: { assists: 0 } }, { c: 2, s: { won: 0, assists: 5 } }, { c: 2 },
    ],
    aram: [{ c: 2, s: { won: 1, assists: 40 } }],
  };
  const read = () => {
    const a = memoirFacts(2);
    return [a.title, a.metrics.map((m) => [m.label, m.value, m.rows.map((g) => games.indexOf(g))])];
  };
  assert.deepEqual(modeSample(views, read, '#mode=ranked')[1], [
    ['Games', '4', [0, 2, 3, 4]], ['Win rate', '50.0%', [0, 3]], ['Total assists', '7', [0, 2, 3]], ['KDA', '6.00', [0]],
  ]);
  assert.equal(modeSample(views, read)[0], 'World traveler');
  assert.deepEqual(modeSample(views, read, '#mode=aram')[1].at(-1), ['Total assists', '40', [0]]);
});

test('ARAM-148 a sparse debut has no invented results or contacts and the level follows appearances', () => {
  const read = () => {
    const a = memoirFacts(1);
    lang = 'zh';
    const b = memoirFacts(1);
    return [memoirFacts(0), memoirFacts(3), a.title, a.line, b.title, b.line, a.metrics.length, a.highlights.length,
      a.milestones.map((m) => m.value), a.level];
  };
  const solo = compute([{ c: 1, r: { a: [0], e: [] } }], [{ name: 'Private alias' }], read);
  assert.deepEqual(solo.slice(0, 2), [null, null]);
  assert.notEqual(solo[2], solo[4]);
  assert.notEqual(solo[3], solo[5]);
  assert.doesNotMatch(JSON.stringify(solo), /Private alias|won|win|NaN|undefined|21:00/);
  assert.deepEqual(solo.slice(6), [1, 0, ['Mar 1'], 1]);
  const sizes = [4, 5, 9, 10, 24, 25, 49, 50];
  const rows = sizes.flatMap((length, i) => Array.from({ length }, () => ({ c: i + 1 })));
  assert.deepEqual(compute(rows, [], () => Array.from({ length: 8 }, (_, i) => memoirFacts(i + 1).level)),
    [1, 2, 2, 3, 3, 4, 4, 5]);
});

test('ARAM-149 full games preserve all record ties and interrupt streaks at short or unknown games', () => {
  const rows = [1, 1, 1, 1, 1, undefined, 1].map((won, i) => ({
    s: { won, seconds: i === 2 ? 299 : 300, pentas: i === 2 ? 3 : Number(i % 3 === 0), deaths: i % 2, assists: i === 2 ? 90 : 17 },
  }));
  const read = () => {
    const a = memoirFacts(1);
    return [a.title, Object.fromEntries(a.highlights.map((h) => [h.key, [h.value, h.rows.map((g) => games.indexOf(g))]]))];
  };
  const [title, records] = compute(rows, [], read);
  assert.equal(title, 'Pentakill hero');
  assert.deepEqual(records.pentas, ['1', [0, 3, 6]]);
  assert.deepEqual(records.assists, ['17', [0, 1, 3, 4, 5, 6]]);
  assert.deepEqual(records.deaths, ['3', [0, 4, 6]]);
  assert.deepEqual(records.streak, ['2', [0, 1, 3, 4]]);
  assert.deepEqual(compute(rows.map(({ s }) => ({ s: { ...s, pentas: 0 } })), [], read)[0], 'Untouchable');
});

test('ARAM-149 milestones merge events on one match and link all games in tied peak months', () => {
  const rows = ['05-07', '05-02', '04-20', '04-07', '02-03'].map((day, i) => ({
    date: '2026-' + day, s: { seconds: i === 4 ? 299 : 300, topDamage: Number(i >= 1), won: Number(i <= 2), pentas: Number(i <= 2) },
  }));
  const moments = compute(rows, [], () => memoirFacts(1).milestones.map((m) => [m.label, m.value, m.rows.map((g) => games.indexOf(g))]));
  assert.deepEqual(moments, [
    ['Debut', 'Feb 3', [4]], ['Busiest months', 'Apr · May', [0, 1, 2, 3]], ['First top damage', 'Apr 7', [3]],
    ['First win · First pentakill', 'Apr 20', [2]], ['Latest game', 'May 7', [0]],
  ]);
});

test('ARAM-149 Arena placements require a positive finish in Arena and work without duration', () => {
  const views = {
    arena: [1, 0, 1, 4].map((placement) => ({ s: { placement } })),
    ranked: [{ s: { placement: 1 } }],
  };
  const read = () => {
    const a = memoirFacts(1);
    return [a.title, a.highlights.map((h) => [h.value, h.rows.map((g) => games.indexOf(g))]),
      a.milestones.filter((m) => m.key === 'placement').map((m) => games.indexOf(m.rows[0]))];
  };
  assert.deepEqual(modeSample(views, read), ['Arena champion', [['1st', [0, 2]]], [2]]);
  assert.deepEqual(modeSample(views, read, '#mode=ranked'), ['First encounter', [], []]);
});

test('ARAM-150 cross-mode memoirs compare only that pick and preserve separate result samples', () => {
  const view = {
    arena: [{ s: { placement: 3 } }, { s: { placement: 1, won: 1 } }, { s: { won: 0 } }],
    ranked: [{ s: { won: 0 } }, { c: 2, s: { won: 1 } }],
    aram: [{ c: 3 }],
  };
  const read = () => memoirPlay(memoirFacts(1)).map(({ id, entries }) =>
    [id, entries.map((e) => [e.mode, e.rows.length, e.wins, e.known, e.best])]);
  assert.deepEqual(modeSample(view, read), [['modes', [['arena', 3, 1, 2, 1], ['ranked', 1, 0, 1, null]]]]);
  const placements = () => memoirPlay(memoirFacts(1)).find((s) => s.id === 'placements').entries.map((e) => e.label);
  assert.deepEqual(modeSample(view, placements, '#mode=arena'), ['1st', '3rd']);
});

test('ARAM-150 ranked memoirs use known result windows and weight pace by eligible minutes', () => {
  const ranked = Array.from({ length: 26 }, (_, i) => ({
    s: { won: i === 1 ? undefined : +(i % 2 === 0),
      seconds: i === 0 ? 300 : i === 1 ? 600 : 299, damage: i === 0 ? 1000 : i === 1 ? 500 : 80000 },
  }));
  const read = () => {
    const sections = Object.fromEntries(memoirPlay(memoirFacts(1)).map(({ id, entries }) => [id, entries]));
    return [sections.ranked.map(({ tape }) => tape), sections.pace.map(({ key, value, rows }) => [key, value, rows.length])];
  };
  const [tapes, pace] = modeSample({ ranked }, read, '#mode=ranked');
  assert.deepEqual(tapes, [ranked.slice(0, 21), ranked.slice(21)].map((rows) =>
    rows.map((g) => g.s.won).filter((won) => won !== undefined).reverse()));
  assert.deepEqual(pace, [['damage', '100', 2]]);
  assert.equal(modeSample({ ranked: ranked.slice(1) }, read, '#mode=ranked')[0].length, 1);
});

test('ARAM-150 a single hand shows its full inventory and repeated hands count once per game', () => {
  const hand = { a: [102, 101, 101], i: [200, 200, 100, 400, 500] };
  const read = () => Object.fromEntries(memoirPlay(memoirFacts(1)).map(({ id, entries }) =>
    [id, entries.map((e) => [e.ids, e.rows.length])]));
  const solo = modeSample({ mayhem: [hand] }, read, '#mode=mayhem');
  assert.deepEqual(Object.keys(solo), ['augments', 'items']);
  assert.deepEqual(solo.augments, [[[101], 1], [[102], 1]]);
  assert.deepEqual(solo.items, [200, 100, 400, 500].map((id) => [[id], 1]));
  const combo = modeSample({ mayhem: [hand, { c: 2, ...hand }, hand], arena: [hand] }, read, '#mode=mayhem');
  assert.deepEqual(combo.pairs, [[[101, 102], 2]]);
  assert.deepEqual(combo.builds, [[[100, 200], 2]]);
});

test('ARAM-151 collectible faces are limited to public champion labels and aggregate values', () => {
  const sample = [{ date: '2026-04-15', r: { a: [0], e: [] }, s: { seconds: 899, won: 1, assists: 9, damage: 20000 } }];
  const read = () => {
    const a = memoirCardFacts(memoirFacts(1));
    hiddenNames = true;
    return [a, memoirCardFacts(memoirFacts(1)), memoirCardMarkup(memoirFacts(1))];
  };
  const [card, anonymous, html] = compute(sample, [{ name: 'Private alias' }], read, { Catalog: { c1: ['A & B', 'C'] } });
  assert.deepEqual(anonymous, card);
  assert.deepEqual(Object.keys(card).sort(), ['champion', 'highlights', 'level', 'metrics', 'mode', 'title', 'year']);
  assert.equal(card.champion, 'A & B');
  assert.equal(card.highlights.length, 2);
  for (const entry of [...card.highlights, ...card.metrics]) assert.deepEqual(Object.keys(entry).sort(), ['label', 'value']);
  assert.doesNotMatch(JSON.stringify(card) + html, /Private alias|EUW1|Apr 15|2026-04|21:00|14:59|memoir-games/);
  assert.equal(html.match(/width="1080" height="1600"/g).length, 2);
  assert.match(html, /data-card-flip/);
  assert.match(html, /data-card-save/);
});

test('ARAM-152 the cover opens a scoped memoir and every visible data link has matching evidence', () => {
  const read = () => {
    const facts = memoirFacts(1);
    const links = [];
    const linked = (rows) => { links.push(rows.map((g) => games.indexOf(g))); return 'data-test'; };
    const tabs = memoirTabs(facts).map(([id]) => id);
    const html = tabs.map((tab) => memoirPanel(facts, tab, linked)).join('');
    return [annualOverview().includes('data-memoir="1"'), tabs, html.match(/data-test/g).length,
      links, html.includes('memoir-seal'), html.includes('undefined')];
  };
  const [cover, tabs, buttons, links, fallback, missing] = modeSample(
    { ranked: [{}, { c: 2 }, { s: { seconds: 400, damage: 800 } }], aram: [{}] }, read, '#mode=ranked');
  assert.ok(cover && fallback && !missing);
  assert.deepEqual(tabs, ['profile', 'highlights', 'play', 'timeline', 'card']);
  assert.equal(links.length, buttons);
  assert.ok(links.every((list) => list.length && list.every((index) => index === 0 || index === 2)));
  assert.deepEqual(modeSample({ aram: [{}] }, read)[1], ['profile', 'play', 'timeline', 'card']);
});

test('ARAM-153 periods keep the active mode, known results, original row identities and gaps', () => {
  const view = {
    ranked: [{ date: '2026-03-22', s: { won: 0 } }, { date: '2026-01-29', s: { won: 1 } }, { date: '2026-01-03' }],
    aram: [{ date: '2026-02-20', c: 2, s: { won: 0, seconds: 600, kills: 99 } }],
  };
  const read = () => {
    const { periods, active, annual } = chronicleFacts();
    const events = [...annual.events, ...active.flatMap((p) => p.events.concat(p.dates))];
    return [periods.length, active.map((p) => [p.index, p.rows.length, p.rate, p.active]), annual.rate,
      annual.events.flatMap((e) => [e, ...e.also]).filter((e) => e.kind === 'gap').map((e) => e.title),
      events.every((e) => e.rows.includes(e.anchor) && e.rows.every((g) => games.includes(g) && g.c === 1)),
      annual.events.map((e) => games.indexOf(e.anchor))];
  };
  assert.deepEqual(modeSample(view, read, '#mode=ranked'),
    [12, [[0, 2, '100.0%', 2], [2, 1, '0.0%', 1]], '50.0%', ['Back after 26 days', 'Back after 52 days'], true, [2, 1, 0]]);
});

test('ARAM-153 a single sparse game still has one story, day and milestone without synthetic outcomes', () => {
  const read = () => {
    const { active, annual } = chronicleFacts();
    const p = active[0];
    const stage = chronicleStage(p.events[0]);
    return [active.length, p.events.length, p.dates.length, annual.events.length, annual.rate,
      p.events[0].also.length, stage.includes('chronicle-monogram'), stage + chronicleHeading(p)];
  };
  const facts = compute([{}], [], read);
  assert.deepEqual(facts.slice(0, -1), [1, 1, 1, 1, '', 0, true]);
  assert.doesNotMatch(facts.at(-1), /win rate|victory|first win|undefined|NaN|Infinity/i);
});

test('ARAM-154 events on a single game merge and use only eligible combat and Arena facts', () => {
  const inspect = () => {
    const { annual, active } = chronicleFacts();
    return [annual, active[0]].map((period) => period.events.map((e) =>
      [e.kind, e.also.map((extra) => extra.kind), e.cue, e.rows.length]));
  };
  const game = { s: { won: 1, placement: 1, seconds: 300, pentas: 1, deaths: 0 } };
  const expected = [['first', ['win', 'clean', 'arena', 'pentas'], 'spell', 1]];
  assert.deepEqual(modeSample({ arena: [game] }, inspect), [expected, expected]);
  const short = { s: { ...game.s, seconds: 299 } };
  const minimal = [['first', ['win'], 'dance', 1]];
  assert.deepEqual(modeSample({ ranked: [short] }, inspect), [minimal, minimal]);
  assert.deepEqual(modeSample({ arena: [{ s: { placement: 0 } }] }, inspect)[0][0][1], []);
});

test('ARAM-154 record ties, broken runs and cross-month streaks retain the complete evidence', () => {
  const rows = ['04-08', '04-07', '04-06', '04-01', '03-31', '03-30'].map((suffix, index) => ({
    date: '2026-' + suffix, s: { won: [1, 1, undefined, 1, 1, 0][index],
      damage: [40, 100, 4, 8, 40, 100][index], seconds: index === 1 ? 299 : 300, assists: index < 3 ? 5 : 6 },
  }));
  const read = () => {
    const data = chronicleFacts();
    const matches = data.annual.events.flatMap((e) => [e, ...e.also]);
    const inspect = (kind) => matches.find((e) => e.kind === kind).rows.map((g) => games.indexOf(g));
    return [inspect('run'), inspect('damage'), inspect('assists'),
      data.active.every((p) => p.events.every((e) => e.rows.every((g) => monthOf(g) === p.index)))];
  };
  assert.deepEqual(compute(rows, [], read), [[0, 1, 3, 4], [5], [3, 4, 5], true]);
});

test('ARAM-154 match and champion thresholds count chronologically, including same-minute games', () => {
  const row = (i) => ({ c: 1 + (i % 12) });
  const result = compute(Array.from({ length: 51 }, (_, i) => row(50 - i)), [], () => {
    const { annual } = chronicleFacts();
    return annual.events.map(({ title, also, anchor }) => [title, also.map((e) => e.title), games.indexOf(anchor)]);
  });
  assert.deepEqual(result, [['The first match', [], 50], ['Match 10', ['Champion 10'], 41],
    ['Match 50', [], 1], ['Latest match', [], 0]]);
});

test('ARAM-155 changes of main champion require two unique leaders and tied busy dates stay together', () => {
  const rows = [2, 1, 2, 2, 1, 1].map((c, i) => ({ c, date: i < 2 ? '2026-05-04' : i < 4 ? '2026-05-02' : '2026-03-03' }));
  const inspect = () => {
    const data = chronicleFacts();
    const entries = data.periods[4].events;
    const favorite = entries.find((e) => e.kind === 'favorite');
    const busy = entries.find((e) => e.kind === 'busy');
    return [favorite?.title, favorite?.rows.map((g) => games.indexOf(g)), busy.rows.map((g) => games.indexOf(g))];
  };
  assert.deepEqual(compute(rows, [], inspect), ['A new favorite', [0, 2, 3], [0, 1, 2, 3]]);
  assert.equal(compute(rows.map((g, i) => i === 5 ? { ...g, c: 3 } : g), [], inspect)[0], 'Most played');
  assert.equal(compute(rows.map((g, i) => i === 3 ? { ...g, c: 1 } : g), [], inspect)[0], null);
});

test('ARAM-155 friend events count games once and never put private names on the timeline', () => {
  const contacts = [{ friend: true, name: 'Private alias' }, { friend: true, name: 'Other alias' }];
  const games = [{ r: { a: [0, 1], e: [] } }, { r: { a: [], e: [0] } }, { r: { a: [1], e: [] } }, {}];
  const inspect = () => {
    const entries = chronicleFacts().active[0].events;
    const together = entries.find((e) => e.kind === 'friends');
    return [together.rows.map((g) => games.indexOf(g)), together.line, chronicleList(entries) + chronicleStage(together)];
  };
  const [indices, line, markup] = compute(games, contacts, inspect);
  assert.deepEqual(indices, [0, 2]);
  assert.match(line, /2 friends across 2 matches/);
  assert.doesNotMatch(markup, /Private alias|Other alias/);
});

test('ARAM-156 leap days and DST dates use the recorded local day and a Monday-first grid', () => {
  const rows = ['03-31', '03-17', '02-29', '02-29', '02-01'].map((suffix) => ({ date: '2024-' + suffix }));
  const inspect = () => {
    const { periods, annual } = chronicleFacts();
    return [chronicleCalendar(periods[1]), periods[1].dates.map((d) => [d.title, d.rows.length]),
      chronicleRail(periods), annual.events.flatMap((e) => [e, ...e.also]).filter((e) => e.kind === 'gap').map((e) => e.title)];
  };
  const [month, dates, rail, gaps] = compute(rows, [], inspect, { Year: 2024 });
  assert.deepEqual(dates, [['Feb 1', 1], ['Feb 29', 2]]);
  assert.match(month, /grid-column:4/);
  assert.match(month, /data-chronicle-pick="1" aria-label="Feb 29 · 2 matches · Back after 28 days"/);
  assert.equal(month.match(/data-chronicle-pick=/g).length, 2);
  assert.equal(rail.match(/data-chronicle-month=/g).length, 12);
  assert.equal(rail.match(/data-chronicle-month="\d+" disabled/g).length, 10);
  assert.deepEqual(gaps, ['Back after 28 days', 'Back after 17 days', 'Back after 14 days']);
});

test('ARAM-156 keyboard steps skip empty months and traverse each sequence exactly once', () => {
  const rows = ['04-02', '04-01', '03-31', '03-28', '01-19', '01-19'].map((day) => ({ date: '2026-' + day }));
  const inspect = () => {
    chronicleData = chronicleFacts();
    return chronicleTabs().map(([tab]) => {
      chronicleTab = tab;
      let event = chronicleEvents(0)[0];
      const dates = [];
      while (event && dates.length < 20) {
        const next = chronicleStep(event, 1);
        dates.push(event.anchor.date);
        if (next && chronicleStep(next, -1) !== event) return false;
        event = next;
      }
      return !event && dates.every((d, i) => i === 0 || dates[i - 1] <= d) &&
        new Set(dates.map((date) => date.slice(5, 7))).size === 3;
    });
  };
  assert.deepEqual(compute(rows, [], inspect), [true, true, true]);
});

test('ARAM-157 overview and story link to the timeline and shared copies preserve only safe display data', () => {
  const rows = [{ c: 1, minute: 47, date: '2026-07-26' }, { c: 1, minute: 51, date: '2026-07-18' }];
  const inspect = () => {
    const { annual } = chronicleFacts();
    const stage = chronicleStage(annual.events[0]);
    const multi = chronicleStage(chronicleMoment('friends', 'With friends', 'Two matches', games));
    return [stage, multi, annualOverview().includes('data-chronicle='),
      chapters().find((chapter) => chapter.id === 'calendar').detail.includes('data-chronicle=')];
  };
  const catalog = { Catalog: { c1: ['A & B <img>', 'Example'] } };
  const [privateStage, multi, cover, calendar] = compute(rows, [], inspect, catalog);
  assert.match(privateStage, /21:51/);
  assert.match(multi, /Jul 18 – Jul 26/);
  assert.ok(cover && calendar);
  const [sharedStage] = compute(rows, [], inspect, { ...catalog, Anonymous: true });
  assert.match(sharedStage, /A &amp; B &lt;img&gt;/);
  assert.doesNotMatch(sharedStage, /21:51|EUW1|undefined/);
});

test('ARAM-158 the calendar links the first milestone on its day and keeps all day matches', () => {
  const games = [
    { date: '2026-03-08', s: { won: 0 } },
    { date: '2026-03-08', s: { won: 1 } },
    { date: '2026-03-08', s: { won: 0 } },
    { date: '2026-03-07' },
    { date: '2026-03-06' },
  ];
  const read = () => {
    const { periods, annual } = chronicleFacts();
    const [opening, quiet, marked] = periods[2].dates;
    return [opening.milestone.kind, quiet.milestone, marked.milestone.kind, marked.rows.length,
      marked.anchor === games[1], annual.events.includes(marked.milestone),
      chronicleStage(marked).includes('data-chronicle-milestone'),
      chronicleStage(quiet).includes('data-chronicle-milestone')];
  };
  assert.deepEqual(compute(games, [], read), ['first', null, 'win', 3, true, true, true, false]);
});

test('ARAM-159 nights count time played across midnight, retain ties and never sum partial durations', () => {
  const games = [
    { date: '2026-03-30', hour: 5, s: { seconds: 9999 } },
    { date: '2026-03-30', hour: 4, minute: 59, s: { seconds: 1800, won: 0 } },
    { date: '2026-03-29', hour: 18, s: { seconds: 1800, won: 1 } },
    { date: '2026-03-29', hour: 17, s: { seconds: 9999, won: 1 } },
    { date: '2026-03-29', hour: 4, minute: 40, s: { seconds: 1800 } },
    { date: '2026-03-29', hour: 4, minute: 2, s: { seconds: 600 } },
    { date: '2026-03-28', hour: 23, s: { seconds: 1200 } },
    { date: '2026-03-26', hour: 23, s: { seconds: 4000 } },
    { date: '2026-03-26', hour: 20 },
    { date: '2026-03-25', hour: 19, s: { seconds: 6000 } },
  ];
  const inspect = () => Object.fromEntries(galleryFacts().map((book) =>
    [book.kind, book.scenes.map(({ rows }) => rows.map((g) => games.indexOf(g)))]));
  const result = compute(games, [], inspect);
  assert.deepEqual(result.night, [[4, 5, 6], [1, 2]]);
  assert.deepEqual(result.dawn, [[1, 4]]);
  assert.deepEqual(result.busy, [[2, 3, 4, 5]]);
  assert.deepEqual(result.win, [[2]]);
  const tied = compute([{}, {}, { date: '2026-02-28' }, { date: '2026-02-28' }], [], inspect);
  assert.deepEqual(tied, { busy: [[0, 1], [2, 3]] });
});

test('ARAM-160 returns use successive appearances, civil days and only the active mode', () => {
  const ranked = [
    { c: 1, date: '2024-06-29' }, { c: 1, date: '2024-04-30' },
    { c: 2, date: '2024-03-01' }, { c: 1, date: '2024-03-01' },
    { c: 3, date: '2024-02-29' }, { c: 2, date: '2024-01-02' }, { c: 1, date: '2024-01-01' },
  ];
  const inspect = () => galleryFacts().map(({ kind, scenes }) =>
    [kind, scenes.map(({ rows, gap }) => [gap || 0, ...rows.map((g) => games.indexOf(g))])]);
  const result = modeSample({ ranked, aram: [{ c: 3, s: { won: 1 } }] }, inspect, '#mode=ranked');
  assert.deepEqual(result, [['return', [[60, 0, 1], [60, 1, 3], [60, 3, 6]]], ['once', [[0, 4]]], ['busy', [[0, 2, 3]]]]);
  assert.deepEqual(compute([{ hour: 4, s: { won: 1 } }], [], inspect), [['first', [[0, 0]]]]);
  assert.deepEqual(compute([{}, { date: '2026-02-28' }], [], inspect), [['first', [[0, 1]]]]);
});

test('ARAM-162 exact visitors share maximal runs, missing rosters break them and friends never count as strangers', () => {
  const r = { a: [0], e: [1] };
  const people = [{ name: 'SameName', friend: true }, { name: 'SameName' }];
  const games = [
    { r, guests: [1, -2] }, { r, guests: [-1, -2] }, { r, guests: [1, 2] },
    { guests: [-1, -2] }, { r }, { r }, { r: { a: [0], e: [] } }, { r },
  ];
  const inspect = () => galleryMeetings().repeats.map(({ rows, people }) =>
    [people.length, ...rows.map((g) => games.indexOf(g))]);
  assert.deepEqual(compute(games, people, inspect), [[2, 0, 1, 2], [1, 4, 5]]);
  assert.deepEqual(compute([{ r }, {}, { r }], people, inspect), []);
});

test('ARAM-162 switching sides requires a verified opposite team on the previous calendar date', () => {
  const people = [{ name: 'SameName', friend: true }, { name: 'SameName', friend: true }];
  const ally = { date: '2026-04-01', r: { a: [0], e: [] }, guests: [9] };
  const rival = { date: '2026-03-31', r: { a: [], e: [0] }, guests: [-9] };
  const inspect = () => galleryMeetings().switches.map(({ rows, people }) =>
    [people.length, ...rows.map((g) => games.indexOf(g))]);
  assert.deepEqual(compute([ally, ally, rival, rival], people, inspect), [[2, 1, 2]]);
  assert.deepEqual(compute([ally, { ...rival, date: '2026-03-30' }], people, inspect), []);
  assert.deepEqual(compute([ally, { ...rival, date: ally.date }], people, inspect), []);
  assert.deepEqual(compute([ally, { ...rival, r: { a: [], e: [1] }, guests: [] }], people, inspect), []);
  assert.deepEqual(compute([ally, { ...rival, guests: [] }], people, inspect), [[1, 0, 1]]);
});

test('ARAM-163 covers, filmstrip and detail actions survive sharing without raw names or minute values', () => {
  const rows = [
    { c: 1, date: '2026-07-26', minute: 47, r: { a: [0], e: [] }, guests: [9], s: { won: 1 } },
    { c: 2, date: '2026-07-25', minute: 32, r: { a: [], e: [0] }, guests: [-8], s: { seconds: 600, pentas: 1 } },
  ];
  const inspect = () => {
    const b = galleryFacts().find((b) => b.kind === 'sides');
    const scene = b.scenes[0];
    const cover = galleryCover(b, 0), reel = galleryReel(b, scene, 0);
    return [annualOverview().includes('data-gallery'), cover, reel, galleryStage(b, scene, 0), galleryStage(b, scene, 1)];
  };
  const people = [{ friend: true, name: 'PrivateName <img>' }];
  const extra = { Catalog: { c1: ['A & B <img>', 'Example'] } };
  const [entry, cover, reel, current, previous] = compute(rows, people, inspect, extra);
  assert.ok(entry);
  assert.match(cover, /data-gallery-open="sides"/);
  assert.ok(reel.indexOf('data-gallery-match="1"') < reel.indexOf('data-gallery-match="0"'));
  assert.match(current, /PrivateName &lt;img&gt;/);
  assert.match(current, /data-cue="dance"/);
  assert.match(previous, /data-cue="spell"/);
  const shared = compute(rows, people, () => anonymousSnapshot(data, 'mayhem', 'en'), extra);
  assert.deepEqual(shared.Games.map((g) => g.guests), [[9], [-8]]);
  const rendered = compute([], [], inspect, shared).join(' ');
  assert.match(rendered, /Friend 01/);
  assert.match(rendered, /21:xx/);
  assert.match(rendered, /A &amp; B &lt;img&gt;/);
  assert.match(rendered, /data-gallery-record="all"/);
  assert.doesNotMatch(rendered + JSON.stringify(shared), /PrivateName|21:47|21:32|EUW1|undefined/);
});

test('ARAM-165 rolling results keep complete windows, chronological positions and exact mode evidence', () => {
  const ranked = [1, 0, undefined, 1, 0, 0, 1, 1].map((won) => ({ s: { won } }));
  const inspect = () => {
    const s = analysisSeries(games, 'won', 3);
    return [s.size, s.points, s.low, s.high, s.value, s.points.map((_, i) =>
      analysisWindow(s, i).rows.map((g) => games.indexOf(g)))];
  };
  const [size, points, low, high, year, slices] = modeSample({ aram: [{ s: { won: 1 } }], ranked }, inspect, '#mode=ranked');
  assert.equal(size, 3);
  assert.deepEqual(points, [200 / 3, 100 / 3, 100 / 3, 100 / 3, 200 / 3]);
  assert.deepEqual([low, high, year], [3, 4, 400 / 7]);
  assert.deepEqual(slices, [[5, 6, 7], [4, 5, 6], [3, 4, 5], [1, 3, 4], [0, 1, 3]]);
});

test('ARAM-165 per-minute rates weight play time and keep valid zeros, short results and KDA separate', () => {
  const rows = [
    { s: { seconds: 299, won: 1, damage: 90000, kills: 12, assists: 20, deaths: 0 } },
    { s: { seconds: 300, won: 0, damage: 0, kills: 2, assists: 3, deaths: 0 } },
    { s: { seconds: 900, damage: 24000, kills: 4, assists: 5, deaths: 2 } },
    { s: { seconds: 300, damage: 6000, assists: 1 } },
    { s: { damage: 1800 } }, {},
  ];
  const inspect = () => ['won', 'damage', 'kda', 'gold'].map((key) => {
    const s = analysisSeries(games, key, 3);
    return s && [s.value, s.points, s.rows.map((g) => games.indexOf(g))];
  });
  assert.deepEqual(compute(rows, [], inspect), [
    [50, [0, 100], [0, 1]], [1200, [1200], [1, 2, 3]], [7, [4.5, 5], [1, 2]], null,
  ]);
});

test('ARAM-165 each rolling point agrees with recalculating the indicated rows for every metric', () => {
  const ranked = Array.from({ length: 132 }, (_, i) => ({
    c: i % 9 + 1,
    s: { won: i % 4 ? i % 2 : undefined, seconds: i % 13 ? 450 + i : 170, kills: i % 8,
      assists: i % 15, deaths: i % 9, damage: i * 19, taken: i * 12, gold: i * 7 },
  }));
  const inspect = () => analysisKeys(games).every((key) =>
    [5, 10, 20, 50, 100].every((n) => {
      const s = analysisSeries(games, key, n);
      return s.points.every((v, i) => {
        const window = analysisWindow(s, i);
        return window.rows.length === s.size && analysisSample(window.rows, key).value === v;
      });
    }));
  assert.ok(modeSample({ ranked }, inspect));
});

test('ARAM-166 consistency uses per-game quartiles, positive medians and five samples', () => {
  const games = [[1, [1, 2, 3, 4, 100]], [2, [0, 0, 0, 0, 1]], [3, [2, 2, 2, 2]],
    [4, [10, 11, 12, 13, 14, 15]]].flatMap(([c, values]) => values.map((damage) => ({
      c, s: { seconds: 600, damage: damage * 10 },
    })));
  games.push({ c: 3, s: { seconds: 299, damage: 2200 } });
  const result = compute(games, [], () => {
    const all = analysisHeroes('damage');
    return [all.map((r) => [r.id, r.rows.length, r.lower, r.value, r.upper, r.spread]),
      analysisHeroes('damage', 5, 'matches').map((r) => r.id)];
  });
  assert.deepEqual(result[0], [[4, 6, 11.25, 12.5, 13.75, 20], [1, 5, 2, 3, 4, 200 / 3],
    [2, 5, 0, 0, 0, null], [3, 4, null, 2, null, null]]);
  assert.deepEqual(result[1], [4, 1, 2]);
});

test('ARAM-167 recorded Berlin hours and calendar weekdays preserve zero and empty cells across DST', () => {
  const rows = [
    { date: '2026-03-30', hour: 0, s: { won: 0 } },
    { date: '2026-03-29', hour: 23, s: { won: 1 } },
    { date: '2026-03-29', hour: 4, s: { won: 0 } },
    { date: '2026-03-29', hour: 3 },
  ];
  const inspect = () => [false, true].map((days) => analysisPeriods(games, 'won', days)
    .map((r) => [r.value, ...r.rows.map((g) => games.indexOf(g))]));
  const [hours, week] = compute(rows, [], inspect);
  assert.deepEqual(hours, [[0, 0], [0, 2], [null], [null], [null], [100, 1]]);
  assert.equal(week.length, 7);
  assert.deepEqual(week[0], [0, 0]);
  assert.deepEqual(week[6], [50, 1, 2]);
});

test('ARAM-168 equal ends never overlap or borrow missing outcomes from the middle', () => {
  const rows = [
    { c: 2, s: { won: 1, damage: 1000, seconds: 300 } }, { c: 2 },
    { c: 3, s: { won: 1, seconds: 500, damage: 50000 } },
    { c: 2, s: { won: 0 } }, { c: 1, s: { won: 1 } },
  ];
  const read = () => {
    const p = analysisGrowth(games, 50);
    return p && p.measures.map(({ key, first, last, delta }) => [key, delta,
      first.rows.map((g) => games.indexOf(g)), last.rows.map((g) => games.indexOf(g))]);
  };
  assert.deepEqual(compute(rows, [], read), [
    ['won', 50, [3, 4], [0]], ['damage', null, [], [0]], ['variety', -1, [3, 4], [0, 1]],
  ]);
  assert.equal(compute([{}], [], read), null);
});

test('ARAM-169 Arena placements stay in Arena and sparse histories never invent a curve or a comparison', () => {
  const arena = [1, 5, 0, 3].map((placement) => ({ s: { placement } }));
  const inspect = () => [analysisKeys(games)[0], analysisSample(games, 'placement').value];
  assert.deepEqual(modeSample({ arena, ranked: [{ s: { placement: 7 } }] }, inspect, '#mode=arena'), ['placement', 3]);
  assert.deepEqual(modeSample({ arena, ranked: [{ s: { placement: 7 } }] }, inspect, '#mode=ranked'), ['variety', null]);
  const sparse = compute([{}], [], () => [analysisCurve({ champion: 0 }), analysisTabs(), analysisPeriods(games, 'matches', false)[5].value]);
  assert.match(sparse[0], /analysis-single/);
  assert.doesNotMatch(sparse[0], /data-analysis-range|NaN|undefined|Infinity/);
  assert.ok(!sparse[1].growth);
  assert.equal(sparse[2], 1);
});

test('ARAM-170 anonymous analysis uses the same samples and escapes labels without exact minutes', () => {
  const rows = [{ minute: 47, s: { won: 1, seconds: 600, damage: 5000 } }];
  const other = { Catalog: { c1: ['A & B <img>', 'Example'] } };
  const shared = compute(rows, [{ name: 'PrivateMarker' }], () => anonymousSnapshot(data, 'mayhem', 'en'), other);
  const inspect = () => [analysisCurve({ champion: 0 }), analysisSeries(games, 'won').points,
    annualOverview().includes('data-analysis="curve"'), analysisPreview()];
  const before = compute(rows, [], inspect, other);
  const after = compute([], [], inspect, shared);
  assert.match(before[0], /21:47/);
  assert.match(after[0], /21:xx/);
  assert.match(after[0], /A &amp; B &lt;img&gt;/);
  assert.doesNotMatch(JSON.stringify(after), /21:47|PrivateMarker|EUW1/);
  assert.deepEqual(before.slice(1), after.slice(1));
  assert.ok(after[2]);
});

test('ARAM-165 a previous window follows the cursor, never overlaps and requires a complete earlier sample', () => {
  const rows = [1, 0, 1, 1, 0, 0, 0, undefined, 1].map((won) => ({ s: { won } }));
  const read = () => {
    const s = analysisSeries(games, 'won', 3);
    return s.points.map((value, i) => {
      const earlier = analysisPrevious(s, i);
      if (!earlier) return null;
      const current = analysisWindow(s, i);
      if (current.rows.some((g) => earlier.rows.includes(g))) throw Error('Overlapping evidence');
      return [earlier.rows.map((g) => games.indexOf(g)), analysisFormat(s.key, earlier.delta, true)];
    });
  };
  assert.deepEqual(compute(rows, [], read),
    [null, null, null, [[5, 6, 8], '+33.3 pp'], [[4, 5, 6], '+66.7 pp'], [[3, 4, 5], '+33.3 pp']]);
});

// Each month represents the same roster shared by the two available views.
function comparedYears() {
  const block = (n, stats) => ({
    Matches: n, Days: 1, Seconds: 0, Timed: 0, Wins: 0, Known: 0, Covered: 0, Together: 0,
    Hours: [0, 0, 0, 0, 0, n], Weekdays: [0, 0, 0, 0, 0, 0, n], ...stats,
  });
  const result = (Matches, Known = 0, Wins = 0) => ({ Matches, Known, Wins });
  const metric = (Total, Weight, Count = 1) => ({ Total, Weight, Count });
  const earlier = { 7: block(1, { Champions: { 3: result(1) } }) };
  const last = {
    1: block(1, {
      Champions: { 1: result(1, 1, 1) }, Wins: 1, Known: 1, Seconds: 300, Timed: 1, Covered: 1, Together: 1,
      Partners: { 2: result(1, 1, 1) }, Metrics: { damage: metric(90000, 300), kda: metric(9, 0) },
    }),
    3: block(4, {
      Champions: { 1: result(1, 1), 2: result(2, 1), 3: result(1, 1) }, Known: 3, Seconds: 1200, Timed: 3,
      Covered: 2, Together: 1, Partners: { 0: result(1), 1: result(1) },
      Metrics: { damage: metric(0, 900, 2), kda: metric(8, 2, 2) },
    }),
  };
  return {
    Years: [{ Year: 2026 }, { Year: 2024 }, { Year: 2021 }],
    Comparison: {
      Modes: { aram: ['ARAM', 'ARAM'], mayhem: ['Mayhem', 'Mayhem'] },
      Periods: { 2021: { all: earlier, aram: earlier }, 2024: { all: earlier, aram: earlier },
        2026: { all: last, mayhem: last } },
      Friends: ['Twin', 'Twin', 'A"<i>'], Art: { historical: 'private' },
    },
    ComparisonRefs: { 2: 0, 0: 1, 1: 2 },
  };
}

test('ARAM-174 aggregate periods from raw weights and retain missing outcomes, zeroes and ties', () => {
  const result = compute([{}], [], () => {
    const year = comparisonTotals(2026, 'all', 0);
    const early = comparisonTotals(2026, 'mayhem', -2);
    const later = comparisonTotals(2026, 'mayhem', 3);
    const empty = comparisonTotals(2026, 'aram', 0);
    const prior = comparisonTotals(2024, 'all', 0);
    return [
      year.Matches, year.Months, year.Days, year.Timed, year.Modes, year.Weekdays[6], year.Hours[5],
      ...['damage', 'kda', 'won', 'variety', 'hours', 'gold', 'together'].map((key) => comparisonValue(year, key)),
      comparisonFavorites(year), comparisonRoster([prior, year], 'Champions', 'both'),
      comparisonRoster([prior, year], 'Champions', 'later'),
      comparisonValue(early, 'kda'), comparisonValue(later, 'damage'), comparisonValue(empty, 'matches'),
      comparisonValue(prior, 'won'), comparisonValue(prior, 'hours'), comparisonValue(prior, 'together'),
      comparisonDelta(null, 0), comparisonDelta(0, 0), comparisonFormat('won', 4.12, true),
      comparisonSummary({ years: [2024, 2026], mode: 'aram', period: 0 }, [prior, empty]).includes('NaN'),
      comparisonPerformance([prior, year]).includes('Infinity'),
    ];
  }, comparedYears());
  assert.deepEqual(result, [
    5, [1, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0], 2, 4, { mayhem: 5 }, 5, 5,
    75, 8.5, 25, 3, 1500 / 3600, null, 200 / 3, [1, 2], [3], [1, 2],
    9, 0, null, null, null, null, null, 0, '+4.1 pp', false, false,
  ]);
});

test('ARAM-174 compare available years in order, ignore invalid links and keep one-sided modes', () => {
  const observed = compute([{}], [], () => {
    const select = (query) => comparisonSelection(new URLSearchParams(query));
    const a = select('compare=2021,2021&tab=__proto__&period=42&scope=custom');
    const b = select('compare=2026,2021&tab=stats&scope=aram&period=-6');
    const c = select('compare=2021,2024&tab=friends&group=both&scope=mayhem&period=8');
    data.Year = 2021;
    return [a.years, a.mode, a.tab, a.period, b.years, b.mode, b.period, b.tab, c.years, c.mode, c.period,
      c.group, select('').years, comparisonModes(c.years)];
  }, comparedYears());
  assert.deepEqual(observed, [[2024, 2026], 'all', 'summary', 0, [2021, 2026], 'aram', -6, 'stats',
    [2021, 2024], 'all', 8, 'both', [2021, 2024], ['aram']]);
});

test('ARAM-175 exact evidence uses local contacts, Berlin dates, eligible samples and active modes', () => {
  const observed = compute([
    { c: 2, r: { a: [0], e: [] }, s: { seconds: 300, damage: 0, won: 0 } },
    { date: '2026-03-02', hour: 5, r: { a: [1], e: [] }, s: { seconds: 299, damage: 17 } },
    { date: '2026-04-04', r: { a: [0], e: [] }, s: { seconds: 900, damage: 3 } },
  ], [{ friend: true }, { friend: true }], () => {
    const state = { period: -3, mode: 'mayhem' };
    const indexes = (kind, key) => comparisonGames(state, kind, key).map((g) => data.Games.indexOf(g));
    const scopes = [indexes('friend', '2'), indexes('friend', '0'), indexes('friend', '55'), indexes('metric', 'damage'),
      indexes('metric', 'won'), indexes('hour', '1'), indexes('weekday', '6'), indexes('hero', '2'), indexes('mode', 'mayhem')];
    state.mode = 'aram';
    return [...scopes, indexes('metric', 'days')];
  }, comparedYears());
  assert.deepEqual(observed, [[0], [1], [], [0], [0], [1], [0], [0], [0, 1], []]);
});

test('ARAM-175 names are escaped and distinguished, masked throughout and excluded from shared HTML', () => {
  const observed = compute([{}], [], () => {
    const pair = [2024, 2026].map((year) => comparisonTotals(year, 'all', 0));
    const names = [0, 1, 2].map(comparisonFriend);
    hiddenNames = true;
    const markup = comparisonPeople({ group: 'all' }, pair, true);
    const shared = anonymousSnapshot(data, 'all', 'en');
    return [names, markup.includes('Friend 01'), markup.includes('Twin'), markup.includes('&lt;i&gt;'),
      ['Comparison', 'ComparisonRefs', 'Years'].some((key) => key in shared), shared.Art.historical || null];
  }, comparedYears());
  assert.deepEqual(observed, [['Twin · 01', 'Twin · 02', 'A&quot;&lt;i&gt;'], true, false, false, false, null]);
  for (const extra of [{}, { ...comparedYears(), Anonymous: true }]) {
    assert.equal(compute([{}], [], () => compareLink(), extra), '');
  }
});

test('ARAM-177 honor sources retain distinct records, scoped co-winners and eligible rows', () => {
  const games = [
    { c: 1, s: { seconds: 299, assists: 400, damage: 90000 } },
    { c: 1, s: { seconds: 600, assists: 19, won: 1, damage: 9500 } },
    { c: 2, s: { seconds: 300, assists: 19, won: 0, damage: 8700 } },
    { c: 1, s: { seconds: 500, assists: 19, won: 0, damage: 7100 } },
  ];
  const actual = compute(games, [], () => {
    const book = vaultCollection();
    const indexes = (rows) => rows.map((g) => games.indexOf(g));
    const cup = book.byId.get('a-assists');
    const card = book.byId.get('c-1');
    return [book.byId.size, book.medals.length + book.cups.length + book.records.length + book.cards.length,
      indexes(book.byId.get('r-damage').rows), indexes(book.byId.get('r-damage-loss').rows),
      indexes(book.byId.get('r-seconds-win').rows), indexes(book.byId.get('r-seconds').rows),
      indexes(book.byId.get('r-assists').rows), cup.award.tied,
      ...[0, 1].map((i) => indexes(vaultSubject(cup, i).rows)), indexes(card.rows), card.level,
      book.byId.has('r-pentas'), book.byId.has('r-clean')];
  });
  assert.equal(actual[0], actual[1]);
  assert.deepEqual(actual.slice(2), [[1], [2], [1], [1], [1, 2, 3], 2, [1, 3], [2], [0, 1, 3], 1, false, false]);
});

test('ARAM-177 every mode supports a sparse cabinet and an isolated hero roster', () => {
  const read = () => {
    const book = vaultCollection();
    return [book.medals.length, book.unlocked.length, book.cups[0].title,
      book.picks.length, book.cards.map((e) => e.hero), [...book.byId.values()].every((e) => e.rows.every((g) => games.includes(g))),
      book.picks.every((key) => book.byId.get(key).earned), book.records.map((e) => e.id)];
  };
  for (const { Key } of reportModes) {
    const entries = { [Key]: [{ c: 7 }] };
    assert.deepEqual(modeSample(entries, read), [16, 0, 'Opening game', 3, [7], true, true, ['r-day']]);
    entries[Key === 'ranked' ? 'aram' : 'ranked'] = [{ c: 11, s: { kills: 99, seconds: 700 } }];
    assert.deepEqual(modeSample(entries, read, '#mode=' + Key),
      [16, 0, 'Opening game', 3, [7], true, true, ['r-day']]);
  }
});

test('ARAM-178 distinguish the unlocking game from a later best day, streak or repeated peak', () => {
  const rows = Array.from({ length: 22 }, (_, i) => ({
    date: i < 10 ? '2026-03-01' : '2026-03-02', c: i % 4 + 1,
    s: { won: i === 3 ? 0 : 1, seconds: 350, kills: i === 6 || i === 15 ? 50 : 2 },
    a: i === 2 ? [1, 2, 3, 4, 5, 6] : [],
  }));
  delete rows[8].s.won;
  const result = compute(rows.reverse(), [], () => {
    const book = vaultCollection();
    const sequence = [...games].reverse();
    const unlock = (id) => sequence.indexOf(book.medals[id].milestone);
    return [[0, 1, 2, 3, 14, 15].map(unlock), book.medals[1].rows.length,
      book.medals[2].rows.length, book.medals.every((entry) => Boolean(entry.milestone) === entry.earned),
      games[0].date, book.byId.get('m-15').rows.length];
  });
  assert.deepEqual(result, [[11, 9, 2, 2, 18, 6], 12, 13, true, '2026-03-02', 2]);
});

test('ARAM-178 count unique champions, calendar days and the simultaneous win-rate condition', () => {
  const games = Array.from({ length: 126 }, (_, i) => ({
    c: i < 2 ? 1 : i,
    date: new Date(Date.UTC(2026, 0, Math.max(i, 1))).toISOString().slice(0, 10),
    s: { pentas: 2, won: 1, seconds: 600 },
  })).reverse();
  const actual = modeSample({ ranked: games }, () => {
    const book = vaultCollection();
    return [5, 12, 13].map((i) => [...games].reverse().indexOf(book.medals[i].milestone));
  });
  assert.deepEqual(actual, [100, 10, 125]);
  const attempts = Array.from({ length: 28 }, (_, i) => ({ c: 2, s: { won: +(i < 10) } })).reverse();
  assert.equal(compute(attempts, [], () => [...games].reverse().indexOf(vaultCollection().medals[7].milestone)), 25);
});

test('ARAM-179 select varied exhibits and validate stored choices, search and missing progress', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    c: 1 + i % 10, s: { seconds: 500, won: 1, damage: i + 1, pentas: 1 },
  }));
  const r = compute(rows, [], () => {
    const book = vaultCollection();
    const ids = vaultSelection(book, ['bad', 'm-4', 'c-2', 'c-2', 'c-1', 'c-3', 'c-4', 'c-5']);
    const next = vaultEntries({ book, tab: 'medals', filter: 'next' });
    const cards = vaultEntries({ book, tab: 'cards', search: ' 2 ', filter: '1' });
    return [book.picks.map((id) => book.byId.get(id).kind), book.picks.slice(0, 3), ids, vaultSelection(book, []),
      vaultSelection(book, ['invalid']).join() === book.picks.join(), cards.map((e) => e.id),
      next.every(({ medal: m }, i) => !m.earned && m.value !== null &&
        (!i || m.value / m.goal <= next[i - 1].medal.value / next[i - 1].medal.goal))];
  });
  assert.deepEqual(r, [['medals', 'cups', 'records', 'cards'], ['m-12', 'a-damage', 'r-day'], ['c-2', 'c-1', 'c-3', 'c-4'], [], true, ['c-2'], true]);
});

test('ARAM-180 locked items stay off display and filter tabs follow available data', () => {
  const result = compute([{}], [], () => {
    const book = vaultCollection();
    const state = { book, pins: book.picks, tab: 'medals', filter: 'locked', winners: new Map() };
    state.entries = vaultEntries(state);
    const first = book.medals[0];
    const html = vaultStage(first, state);
    return [state.entries.length, html.includes('No data'), html.includes('data-vault-pin'),
      html.includes('data-vault-evidence'), vaultGrid(state).includes('data-locked'),
      vaultHeader(state).includes('Hall of Honors'), annualOverview().includes('data-vault="case"')];
  });
  assert.deepEqual(result, [16, true, false, false, true, true, true]);
});

test('ARAM-181 print and anonymous shell keep display data only', () => {
  const rows = [{ c: 1, minute: 37, date: '2026-11-30', r: { a: [0], e: [] } }];
  const actual = compute(rows, [{ name: 'PrivatePlayerMarker', friend: true }], () => {
    const book = vaultCollection();
    const facts = vaultPrintFacts({ book, pins: book.picks, winners: new Map() });
    const allowed = facts.items.every((item) => Object.keys(item).sort().join() === 'caption,category,image,title' &&
      item.image.startsWith('data:image/svg+xml;'));
    const shared = anonymousSnapshot({ ...data, Vault: book.picks, Winners: [1] }, 'all', 'en');
    return [facts.items.length, allowed, /PrivatePlayerMarker|2026-11-30|minute|EUW1|file:|rows/.test(JSON.stringify(facts)),
      'Vault' in shared, 'Winners' in shared];
  });
  assert.deepEqual(actual, [3, true, false, false, false]);
});

test('ARAM-183 the lobby is a personal index for every mode, even with one game', () => {
  const inspect = () => {
    const facts = lobbyFacts();
    const html = annualOverview();
    return [facts.world.Key, facts.picks.map((entry) => entry.key),
      [...html.matchAll(/data-wing="([a-z]+)"/g)].map((m) => m[1]),
      ['data-chronicle', 'data-gallery', 'data-analysis="curve"', 'data-vault="case"', 'data-ceremony',
        'data-edition="full"', 'data-edition="highlights"', 'data-memoir="1"'].every((mark) => html.includes(mark)),
      /data-compare|data-memories|data-duo|undefined|NaN|Infinity/.test(html)];
  };
  for (const { Key } of reportModes) {
    const r = modeSample({ [Key]: [{ c: 1 }] }, inspect);
    assert.deepEqual(r, [Key, ['first'], ['journey', 'memories', 'honors', 'data'], true, false]);
  }
});

test('ARAM-184 choose a landscape by actual mode mix and scope each recommendation', () => {
  const inspect = () => {
    const { world, picks } = lobbyFacts();
    return [world.Key, picks.map((p) => p.key),
      picks.map((p) => p.rows?.map((g) => games.indexOf(g))), picks.every((p) => p.action || p.rows?.length)];
  };
  const shared = { c: 2, s: { seconds: 600, kills: 12 } };
  const mayhem = Array.from({ length: 8 }, (_, i) =>
    ({ c: 1, a: [101, 101], s: { seconds: 500, kills: 8, pentas: +(i === 0) } }));
  const two = { mayhem, ranked: [shared, shared] };
  const result = modeSample(two, inspect);
  assert.deepEqual(result, ['mayhem', ['pentas', 'augment', 'kills'], [[0], [0, 1, 2, 3, 4, 5, 6, 7], [8, 9]], true]);
  const ranked = modeSample(two, inspect, '#mode=ranked');
  assert.equal(ranked[0], 'ranked');
  assert.deepEqual(ranked[1], ['ranked-hero', 'first']);
  assert.deepEqual(ranked[2], [[0, 1], [1]]);
  const close = { mayhem, ranked: [...mayhem.slice(0, 7).map(() => shared), { c: 1 }] };
  const mixed = modeSample(close, inspect);
  assert.deepEqual(mixed.slice(0, 2), ['all', ['crossover', 'pentas', 'kills']]);
  assert.deepEqual(mixed[2][0], [0, 1, 2, 3, 4, 5, 6, 7, 15]);
  assert.equal(modeSample({ mayhem, ranked: [shared] }, inspect)[0], 'all');
});

test('ARAM-184 recommendations point to distinct samples and keep record ties and the five-minute rule', () => {
  const inspect = () => lobbyFacts().picks.map((p) => [p.key, p.rows.map((g) => games.indexOf(g))]);
  const rows = [
    { s: { seconds: 299, pentas: 2, kills: 40 } },
    { s: { seconds: 300, pentas: 1, kills: 20 } },
    { s: { seconds: 500, kills: 20 } },
  ];
  assert.deepEqual(compute(rows, [], inspect), [['pentas', [1]], ['kills', [1, 2]], ['first', [2]]]);
  assert.deepEqual(compute([rows[1]], [], inspect), [['pentas', [0]]]);
  const placements = [1, 0, 2, 1].map((placement) => ({ s: { placement } }));
  assert.deepEqual(modeSample({ arena: placements }, inspect), [['first', [3]], ['arena', [0, 3]]]);
});

test('ARAM-185 ranked progress needs two valid groups and follows the analysis panel', () => {
  const matches = Array.from({ length: 10 }, (_, i) => ({ c: i % 2 + 1, s: { won: +(i < 5) } }));
  const inspect = () => lobbyFacts().picks.map((p) => [p.key, p.caption, p.rows?.map((g) => games.indexOf(g))]);
  const result = modeSample({ ranked: matches }, inspect);
  assert.deepEqual(result[0], ['growth', '0.0% → 100.0%', null]);
  assert.deepEqual(result[1][2], [0, 1, 2, 3, 4]);
  delete matches[0].s.won;
  assert.ok(!modeSample({ ranked: matches }, inspect).some(([key]) => key === 'growth'));
});

test('ARAM-186 summarize social history without putting names into the lobby or counting groups twice', () => {
  const people = ['FirstSecret', 'SecondSecret'].map((name) => ({ name, friend: true }));
  const rows = Array.from({ length: 12 }, (_, c) => ({ c: c + 1, hour: 3, r: { a: [0, 1], e: [] } }));
  const inspect = () => {
    const profile = styleProfile();
    const first = lobbyFacts().picks[0];
    const html = annualOverview();
    return [first.key, first.rows.length, first.title, /FirstSecret|SecondSecret/.test(html),
      html.includes('data-memories="friends"'), lobbyGreeting(profile, null)];
  };
  const result = modeSample({ ranked: rows.slice(0, 6), aram: rows.slice(6) }, inspect, '', people);
  assert.deepEqual(result.slice(0, 5), ['duo', 12, 'Side by side', false, true]);
  assert.match(result[5], /12 matches/);
});

test('ARAM-187 compare the nearest available years and keep the anonymous lobby year-local', () => {
  const inspect = () => [lobbyYearPair(), lobbyFacts().picks[0].key, annualOverview().includes('data-compare')];
  const real = comparedYears();
  assert.deepEqual(compute([{}], [], inspect, real), [{ years: [2024, 2026], totals: [1, 5], delta: 4 }, 'years', true]);
  assert.deepEqual(compute([{}], [], inspect, { ...real, Anonymous: true }), [null, 'first', false]);
  const oneSide = compute([{ q: 2400 }], [], () => lobbyYearPair(), { ...severalModes, ...real }, '#mode=mayhem');
  assert.deepEqual(oneSide, { years: [2024, 2026], totals: [0, 5], delta: null });
});

test('ARAM-189 move strong themes forward without changing the section ids, vocabulary or page set', () => {
  const inspect = () => {
    const { full, highlights } = storyEditions();
    return [storyFocus(), storyGroups(full).map((g) => g.section), full.map((s) => s.id).sort(),
      chapters().map((s) => s.id).sort(), highlights.map((s) => s.id), full[0].heading];
  };
  const rows = Array.from({ length: 20 }, (_, i) => ({
    c: i % 4 + 1, a: [101, 102], s: { seconds: 600, kills: i, won: i % 2, damage: 200 - i },
    r: { a: i < 10 ? [0, 1] : [], e: [] },
  }));
  const people = [{ friend: true }, { friend: true }];
  const team = compute(rows, people, inspect);
  assert.deepEqual(team[1].slice(0, 2), [0, 4]);
  assert.match(team[5], /together/);
  rows[9].r.a = [];
  const builds = compute(rows, people, inspect);
  assert.deepEqual(builds[1].slice(0, 2), [0, 2]);
  const main = compute(rows.map((g, i) => i < 10 ? { ...g, c: 1 } : g), people, inspect);
  assert.deepEqual(main[1].slice(0, 2), [0, 1]);
  const brief = compute(rows.slice(0, 4), people, inspect);
  assert.deepEqual([team[0], builds[0], main[0], brief[0]], ['team', 'augments', 'main', 'short']);
  for (const result of [team, builds, main, brief]) {
    assert.deepEqual(result[2], result[3]);
    assert.deepEqual(result[1].slice(-2), [5, 6]);
    assert.deepEqual(result[4].slice(0, 2), ['cover', 'letter']);
    assert.equal(result[4].at(-1), 'card');
  }
});

test('ARAM-190 fold related subjects and follow the retained page in either edition', () => {
  const inspect = () => {
    const { highlights, full, related } = storyEditions();
    const pairs = [...related].map(([id, owner]) => [
      id, owner, highlights[storyPosition(full, highlights, id, related)].id,
      full[storyPosition(full, full, id, related)].id,
      highlights.find((s) => s.id === owner).extras.some((v) => v.id === id),
    ]);
    return [highlights.map((s) => s.id), pairs];
  };
  const matches = Array.from({ length: 16 }, (_, i) => ({
    c: i < 10 ? 1 : i + 2, s: { seconds: 600, won: i % 2, kills: i, damage: i, pentas: +(i === 15) },
  }));
  const [picked, pairs] = modeSample({ ranked: matches, aram: matches.slice(0, 5) }, inspect);
  assert.ok(picked.includes('modeStory') && picked.includes('pentas'));
  assert.ok(!picked.includes('signature') && !picked.includes('damage') && !picked.includes('kills'));
  for (const [other, winner] of [['signature', 'modeStory'], ['damage', 'pentas'], ['kills', 'pentas']])
    assert.deepEqual(pairs.find(([id]) => id === other), [other, winner, winner, other, true]);
  const [ranked, ties] = modeSample({ ranked: matches }, inspect);
  assert.ok(ranked.includes('modeStory') && !ranked.includes('score'));
  assert.ok(ties.some(([id, owner]) => id === 'score' && owner === 'modeStory'));
  const [arena] = modeSample({ arena: [4, 2, 1, 3].map((placement) => ({ s: { placement } })) }, inspect);
  assert.ok(arena.includes('finish') && !arena.includes('modeStory'));
  const disjoint = modeSample({ ranked: matches, aram: [{ c: 72 }, { c: 73 }, { c: 74 }] }, inspect);
  assert.equal(disjoint[0].filter((id) => ['modeStory', 'modes'].includes(id)).length, 1);
});

test('ARAM-191 read dated records in order and compute transitions from visible neighbors', () => {
  const inspect = () => {
    const { full, highlights } = storyEditions();
    const dated = full.filter((s) => s.section === 5 && storyAnchor(s.id));
    const read = (set) => set.map((s, i) => [s.id, storyPage(set, i).title]);
    return [read(dated), read(dated.filter((s) => s.id !== 'damage')), highlights.map((s) => s.id)];
  };
  const rows = [
    { date: '2026-03-16', s: { seconds: 600, kills: 18, damage: 18 } },
    { date: '2026-03-16', s: { seconds: 600, kills: 2, damage: 99 } },
    { date: '2026-03-02', s: { seconds: 600, kills: 10, damage: 8, pentas: 1 } },
  ];
  const [dated, skip] = compute(rows, [], inspect);
  assert.deepEqual(dated.map((r) => r[0]), ['pentas', 'damage', 'kills']);
  assert.match(dated[1][1], /14 days later/);
  assert.match(dated[2][1], /Same day/);
  assert.match(skip[1][1], /14 days later/);
  rows[0].s.damage = 100;
  const [shared] = compute(rows, [], inspect);
  assert.match(shared[2][1], /Same game/);
  const run = [...'000111'].reverse().map((won) => ({ s: { won: Number(won) } }));
  const turns = compute(run, [], inspect);
  assert.equal(turns[2].filter((id) => ['streak', 'recovery'].includes(id)).length, 1);
});

test('ARAM-192 trace a returning champion to the letter, preserve the two endpoints and drop repeated titles', () => {
  const rows = [1, 3, 1, 2, 1, 2, 1].map((c, i) => ({ c, minute: 47, date: '2026-03-0' + (7 - i) }));
  const inspect = () => {
    const { full } = storyEditions();
    const end = storyPage(full, full.length - 1);
    return [full[1].detail, games.indexOf(letterMemory().game), end.heading, end.lead, full.at(-2).heading];
  };
  const actual = compute(rows, [], inspect, { Catalog: { c1: ['A <B>', 'Hero'] } });
  assert.match(actual[0], /A &lt;B&gt;.*Mar 7/s);
  assert.doesNotMatch(actual[0], /<B>/);
  assert.equal(actual[1], 0);
  assert.notEqual(actual[2], actual[4]);
  assert.match(actual[3], /data-bookend="first".*Mar 1.*data-bookend="last".*Mar 7/s);
  assert.doesNotMatch(actual[3], /data-trait/);
  const anonymous = compute(rows, [], inspect, { Anonymous: true });
  assert.doesNotMatch(anonymous[0] + anonymous[3], /21:47/);
  assert.match(anonymous[3], /21:xx/);
  assert.doesNotMatch(compute([{}], [], inspect)[3], /data-bookend/);
});

test('ARAM-193 index and forward destinations cover all modes, editions and languages in reading order', () => {
  const inspect = () => {
    const snapshot = () => {
      const editions = storyEditions();
      return ['full', 'highlights'].map((key) => {
        deck = editions[key];
        const groups = storyGroups(deck);
        const nav = storySectionNav(groups, 0);
        const pages = groups.map((_, i) => storySectionPages(groups, i)).join('');
        const next = deck.slice(1).map((s, i) => storyForward(deck, i)).join('');
        return [deck.map((s) => s.id), [...pages.matchAll(/data-destination="(\d+)"/g)].map((m) => Number(m[1])),
          /undefined|NaN|Infinity|\[object Object\]|Secret/.test(pages + next + nav),
          (pages.match(/aria-current="step"/g) || []).length, (nav.match(/aria-pressed="true"/g) || []).length];
      });
    };
    hiddenNames = true;
    const en = snapshot();
    lang = 'zh';
    return [en, snapshot()];
  };
  for (const { Key } of reportModes) {
    const list = Array.from({ length: 10 }, (_, i) => ({ c: 1 + i % 3, a: Key === 'mayhem' ? [101, 102] : [],
      s: { seconds: 600, won: i % 2, kills: i, damage: 210 + i, ...(Key === 'arena' ? { placement: i + 1 } : {}) },
      r: { a: [0], e: [] },
    }));
    const [en, zh] = modeSample({ [Key]: list }, inspect, '', [{ name: 'Secret', friend: true }]);
    assert.deepEqual(en, zh, Key);
    for (const [ids, indices, invalid, current, picked] of en) {
      assert.deepEqual(indices, ids.map((_, i) => i), Key);
      assert.deepEqual([invalid, current, picked], [false, 1, 1], Key);
    }
  }
});

test('ARAM-195 lighting follows the chapter before the mode and preserves paired portraits', () => {
  const values = compute([{}], [], () => {
    const subjects = ['damage', 'pentas', 'friends', 'awards', 'clock', 'letter', 'signature', 'unknown'];
    return [
      subjects.map((topic) => stageLightFor(topic, 'ranked', false)),
      ['all', 'ranked', 'arena', 'mayhem', 'aram', 'brawl'].map((key) => stageLightFor('cover', key, false)),
      stageLightFor('lobby', 'ranked', true),
      Object.keys(stageLights).every((key) => stagePalette().includes('data-lighting-choice="' + key + '"')),
    ];
  });
  assert.deepEqual(values, [
    ['flare', 'flare', 'dusk', 'gold', 'moon', 'moon', 'dawn', 'dawn'],
    ['dawn', 'gold', 'gold', 'dusk', 'moon', 'flare'], 'dusk', true,
  ]);
});

test('ARAM-196 camera fits narrow, offset, hovering and paired silhouettes on one ground plane', () => {
  const result = compute([{}], [], () => {
    const actors = [[136, 8, 2, 6], [17, 1, 3, 1]].map(([id, x, y, z]) => {
      const profile = portraitProfile(id);
      return { fit: portraitFit({ x, y, z }, profile), profile };
    });
    const [a, b] = actors;
    const poses = pairBlocking(a, b);
    const feet = poses.map(({ y, scale }, i) => y + scale * (actors[i].fit.floor + actors[i].profile.y));
    const edges = poses.map(({ x, scale }, i) =>
      x + scale * (actors[i].profile.x + (i ? -.5 : .5) * actors[i].fit.width));
    const frame = (w, h, p, pair = false) => stageFrame(w, h, p, a, pair).height;
    return [
      feet.every((y) => Math.abs(y + 2.04) < 1e-6), edges[0] < edges[1],
      poses[0].scale < poses[1].scale, frame(270, 360, .5) > frame(600, 360, .5),
      frame(480, 480, .68) > frame(480, 480, .5), frame(320, 320, .5, true) > frame(320, 320, .5),
      stageFrame(900, 360, .5, b).height > -2 * (b.fit.floor + b.profile.y),
    ];
  });
  assert.deepEqual(result, Array(7).fill(true));
});

test('ARAM-197 the camera follows the head while paused and settles after a directional entrance', async () => {
  const values = await animationFixture((T) => {
    const rig = new T.Group(), camera = new T.PerspectiveCamera();
    const lens = studioCamera(T, rig, camera);
    const info = { focus: new T.Vector3(.2, .88, .6), fit: { width: 3, orbit: .75 } };
    lens.resize(7, true);
    lens.select('close', '', true);
    lens.rotate(Math.PI / 2);
    lens.rotate(NaN);
    lens.update(info, 0, 0);
    const tracked = Math.abs(camera.position.x + .6) < 1e-6;
    lens.select('full', 'cover', true, -1);
    lens.update(info, 0, 0);
    const back = [lens.arrival, rig.rotation.y, camera.position.z];
    lens.select('full', 'cover', true, 1);
    lens.update(info, 0, 0);
    const mirror = back[0] === -1 && lens.arrival === 1 && back[1] === -rig.rotation.y;
    lens.update(info, 1.2, 0);
    const settled = lens.arrival === 0 && camera.position.z < back[2];
    lens.select('full', 'pentas', true);
    lens.update(info, 0, 0);
    const rest = camera.position.z;
    lens.update(info, 0, 1);
    return [tracked, mirror, settled, camera.position.z > rest, rig.rotation.y === 0];
  });
  assert.deepEqual(values, Array(5).fill(true));
});

test('ARAM-198 scenery reuses merged facets and clears both layers for imported and compact scenes', async () => {
  const values = await animationFixture((T) => {
    const scene = new T.Scene(), rig = new T.Group();
    scene.add(rig);
    const draw = stageSet(T, scene, rig, new T.Texture());
    const [base] = scene.children.slice(1), [arch] = rig.children;
    const info = { fit: { floor: -2.4, width: 3 }, profile: { y: .2 } };
    const pieces = () => [...base.children, ...arch.children].filter((part) => part.isMesh);
    const resources = pieces().map((part) => part.geometry);
    let disposed = 0;
    for (const resource of resources) resource.addEventListener('dispose', () => disposed++);
    draw({ key: 'dawn' }, info, false, 1, 0, 0, 0);
    const solo = base.position.y, width = base.scale.x;
    const count = () => pieces().filter((node) => node.visible).length;
    const ordinary = count();
    draw({ key: 'gold' }, info, true, 2, 1, 0, 0);
    const paired = base.position.y > solo && base.scale.x > width && count() > ordinary;
    draw({ key: 'moon', clock: true }, info, false, 3, 0, 0, 0);
    const clock = base.visible && !arch.visible;
    draw({ key: 'dawn', compact: true }, info, false, 3, 0, 1, 0);
    const compact = !base.visible && !arch.visible;
    draw({ key: 'flare' }, null, false, 4, 0, 0, 0);
    const hidden = !base.visible && !arch.visible;
    const reused = !disposed && pieces().every((part, i) => part.geometry === resources[i]);
    releaseModel(scene);
    return [paired, clock, compact, hidden, reused, resources.length === disposed];
  });
  assert.deepEqual(values, Array(6).fill(true));
});

test('ARAM-199 drag and keyboard preview use a single reversible angle and reject other pointers', () => {
  const values = compute([{}], [], () => {
    const events = {}, attrs = {}, samples = [];
    let angle = 0;
    const dial = {
      clientWidth: 360, setPointerCapture() {}, classList: { add() {}, remove() {} },
      setAttribute: (name, value) => { attrs[name] = value; },
    };
    const reset = connectTurntable(dial, (_, type, handler) => { events[type] = handler; },
      (delta) => { angle += delta; });
    const key = (key) => events.keydown({ key, preventDefault() {}, stopPropagation() {} });
    const capture = () => samples.push([attrs['aria-valuenow'], Math.round(angle * 180 / Math.PI) || 0]);
    key('ArrowRight');
    events.pointerdown({ pointerId: 3, clientX: 60, button: 0, isPrimary: true });
    events.pointermove({ pointerId: 4, clientX: 180 });
    capture();
    events.pointermove({ pointerId: 3, clientX: 180 });
    events.lostpointercapture();
    events.pointermove({ pointerId: 3, clientX: 110 });
    capture();
    events.dblclick();
    capture();
    key('Home');
    key('ArrowLeft');
    capture();
    key('End');
    capture();
    reset();
    return [samples, attrs['aria-valuetext']];
  });
  assert.deepEqual(values, [[['15', 15], ['-105', -105], ['0', 0], ['-180', -180], ['180', 180]], '0°']);
});

test('ARAM-201 music follows the subject across section orders, dialog visits and sparse reports', () => {
  const values = compute([{}], [], () => {
    const ids = ['cover', 'signature', 'lab', 'ally', 'friends', 'wall', 'card'];
    const scores = ids.map((id, section) => chapterMusic({ id, section }));
    const special = ['letter', 'calendar', 'clock', 'damage', 'pentas', 'streak', 'awards']
      .map((id) => chapterMusic({ id, section: 0 }));
    page = 'story';
    deck = [{ id: 'friends', section: 4 }, { id: 'signature', section: 1 }];
    const order = [requestedScore()];
    musicDialogs.push({ id: 'memoir' }, { id: 'ceremony' });
    order.push(requestedScore());
    musicDialogs.pop();
    order.push(requestedScore());
    musicDialogs.pop();
    order.push(requestedScore());
    chapter = 1;
    order.push(requestedScore());
    page = 'home';
    order.push(requestedScore());
    return [scores, special, order, chapterMusic(), chapterMusic({ section: 100 }),
      chapterMusic({ section: 2, cue: 'spell' })];
  });
  assert.deepEqual(values, [
    ['theme', 'heroes', 'craft', 'play', 'friends', 'battle', 'farewell'],
    ['memory', 'memory', 'memory', 'battle', 'battle', 'honors', 'honors'],
    ['friends', 'honors', 'heroes', 'friends', 'heroes', 'theme'], 'theme', 'theme', 'battle',
  ]);
});

test('ARAM-204 only a validated local choice pins music and a link cannot enable playback', () => {
  const result = compute([{}], [], () => {
    const choices = [null, {}, 'constructor', '__proto__', ['heroes'], '', 'auto', 'battle']
      .map((score) => audioPreferences({ score }).score);
    const initial = [sound.score, soundOn(), !!mixer];
    sound.score = 'craft';
    musicDialogs.push({ id: 'vault' });
    const copy = anonymousSnapshot({ ...data, audio: sound, score: sound.score }, view.Key, lang);
    return [choices, initial, requestedScore(), otherScore('theme', -1), otherScore('farewell', 1),
      Object.hasOwn(copy, 'score') || Object.hasOwn(copy, 'audio')];
  }, {}, '#score=honors&soundtrack=1&music=1&effects=1');
  assert.deepEqual(result, [[...Array(7).fill('auto'), 'battle'], ['auto', false, false],
    'craft', 'farewell', 'theme', false]);
});

test('ARAM-205 a spell ducks music on impact and clearing a page cancels queued gain changes', () => {
  const values = compute([{}], [], () => {
    const changes = [];
    mixer = { state: 'running', currentTime: 9 };
    sound.music = true;
    trackStart = 6;
    track = {};
    musicDip = { gain: {
      setTargetAtTime: (level, at) => changes.push([level, at]),
      cancelScheduledValues: (time) => changes.push(['cancel', time]),
    } };
    dipMusic('digit', 9);
    dipMusic('impact', 9.2);
    clearCues();
    const timing = changes.map(([value, time]) => [value, Math.round(time * 100)]);
    const before = cueHarmony(.1) === musicBars[0][1], after = cueHarmony(.2) === musicBars[1][1];
    sound.music = false;
    return [timing, before, after, cueHarmony(0)];
  });
  assert.deepEqual(values, [[[.64, 920], [1, 965], ['cancel', 900], [1, 900]], true, true, null]);
});

test('ARAM-207 recent and calendar windows intersect queues, champions, builds and outcomes', () => {
  const rows = Array.from({ length: 28 }, (_, index) => ({
    minute: index, q: index % 2 ? 440 : 420, c: index % 3 ? 1 : 2,
    i: index % 5 ? [100, 100] : [], a: index % 7 ? [101] : [],
    date: index < 12 ? '2026-03-15' : '2026-02-28',
    s: index % 11 ? { won: index % 2 } : undefined,
  }));
  const result = compute(rows, [], () => {
    const f = { ...defaultBoardFilters(), queue: 'm-ranked', period: 'last-20', c: 1, i: 100, a: 101, result: 'win' };
    const recent = boardSelection(games, f);
    const select = changes => boardSelection(games, { ...f, ...changes }).rows.map(g => g.minute);
    return [select({}), select({ period: 'month-1' }), select({ queue: 'q420' }),
      select({ period: 'year', result: 'unknown' }), recent.allPeriods.length, recent.window.length,
      boardSelection(games, defaultBoardFilters()).rows === games, ranks.c[0][1], games[0].minute];
  }, severalModes);
  assert.deepEqual(result, [[1, 13, 17, 19], [13, 17, 19, 23], [], [11, 22], 5, 20, true, 18, 0]);
});

test('ARAM-208 missing results, partial scores, zero deaths and Arena placements keep exact denominators', () => {
  const rows = [
    { q: 1700, s: { placement: 2, seconds: 100, kills: 4, assists: 3, deaths: 0 } },
    { q: 1700, s: { placement: 6, kills: 18 } }, { q: 1700, s: { placement: 0 } },
    { q: 420, s: { won: 0, placement: 1, seconds: 0 } }, { q: 420, s: { won: 1 } }, { q: 420 },
  ];
  const result = compute(rows, [], () => {
    const mixed = boardSample(games);
    const arena = boardSample(games.slice(0, 3));
    const empty = boardSample([]);
    return [mixed.matches, mixed.unknown, mixed.rate, mixed.kda, mixed.arena,
      ['rate', 'kda', 'placement', 'time'].map(k => boardEvidence(mixed, k).length),
      arena.arena, arena.rate, arena.placement, arena.wins, arena.losses, empty.rate, empty.kda, empty.placement,
      analysisKeys(arena.rows)[0], analysisKeys(games)[0]];
  }, severalModes);
  assert.deepEqual(result, [6, 4, 50, 7, false, [2, 1, 2, 2], true, null, 4, 0, 0, null, null, null, 'placement', 'won']);
});

test('ARAM-209 calendar and recent bins preserve leap days, gaps and true zeroes', () => {
  const rows = [
    { date: '2024-04-04', s: { won: 1 } }, { date: '2024-03-01' },
    { date: '2024-02-29', s: { won: 0 } }, { date: '2024-02-28', s: { won: 0 } },
  ];
  const result = compute(rows, [], () => {
    const bins = changes => boardBuckets(boardSelection(games, { ...defaultBoardFilters(), ...changes }), data.Year);
    const annual = bins({});
    const feb = bins({ period: 'month-1' });
    const recent = bins({ period: 'last-3', result: 'win' });
    const line = boardSeries(annual, 'rate');
    return [annual.length, boardSeries(annual, 'matches').paths[0].length, line.peak,
      line.points.slice(0, 4).map(p => p && p.y), line.paths.map(path => path.length),
      feb.map(b => [b.from, b.to, b.matches]), recent.map(b => [b.from, b.matches]),
      boardEvidence(feb.at(-1), 'rate')[0].date];
  }, { Year: 2024 });
  assert.deepEqual(result, [12, 12, 3, [null, 100, null, 0], [1, 1],
    [[1, 7, 0], [8, 14, 0], [15, 21, 0], [22, 28, 1], [29, 29, 1]], [[3, 0], [2, 0], [1, 1]], '2024-02-29']);
});

test('ARAM-210 scoped ranks, days, drill-downs and stable sorts leave the annual indexes intact', () => {
  const rows = [
    { c: 2, minute: 0, i: [200], s: { damage: 900, won: 1 } },
    { c: 1, minute: 1, i: [100, 100], a: [101, 101], s: { damage: 0, won: 0 } },
    { c: 1, minute: 2, i: [100], a: [102] },
    { c: 2, minute: 3, i: [100], s: { damage: 200, won: 0 } },
  ];
  const result = compute(rows, [], () => {
    const scope = boardSelection(games, { ...defaultBoardFilters(), i: 100 }).rows;
    const all = pickRows('i');
    const ranked = rankedPicks('c', '', 1, 'matches', false, scope);
    const slots = historyMatches('i', 100, filterMatches(ranked[0].list, 'loss'));
    const keys = calendarDays(2026, new Map([['2026-03-01', scope.length]]));
    return [pickRows('i', scope).map(p => p.matches), pickRows('a', scope).map(p => p.matches), ranked[0].id,
      ranked[0].rate, rankedPicks('a', 'second', 1, 'rate', true, scope)[0].id,
      slots.map(g => g.minute), keys.find(d => d.n).n,
      ['damage','old','new'].map(k => boardSorted(scope, k).map(g => g.minute)),
      pickRows('i') === all, all.length, byDay.get('2026-03-01')];
  });
  assert.deepEqual(result, [[3], [1, 1], 1, 0, 102, [1], 3, [[3, 1, 2], [3, 2, 1], [1, 2, 3]], true, 2, 4]);
});

test('ARAM-211 analysis and single-game controls stay within the selection', () => {
  const result = compute([{ c: 2, s: { won: 0 } }, { c: 1, s: { won: 1 } }, { c: 1 }], [], () => {
    const scope = games.slice(1);
    const state = { scope, champion: 0, minimum: 1 };
    const chart = analysisCurve(state);
    const { series } = state;
    analysisChampionTable(state);
    analysisTime(state);
    analysisComparison(state);
    const single = games.slice(-1);
    return [series.value, series.rows.length, chart.includes('All champions'),
      state.heroes.map(r => r.id), state.periods.reduce((n, p) => n + p.rows.length, 0),
      state.growth.early[0].c, state.growth.late[0].c, Object.keys(analysisTabs(single)),
      analysisRange(scope), analysisRange(games), analysisPreview(single).includes('Champions')];
  });
  assert.deepEqual(result, [100, 1, false, [1], 2, 1, 1, ['curve', 'heroes', 'time'], 'Selection', 'Year', true]);
});
