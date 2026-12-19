// The same localized pages drive the two reading lengths. Keep the selection
// independent of translated titles, player names, model availability and URLs.
let storyEdition = (pageOptions.get('edition') || data.Edition) === 'full' ? 'full' : 'highlights';
let storySizes;
const storyBookmarks = { highlights: 0, full: 0 };
const pentaGames = games.filter((g) => g.s?.pentas > 0);
const storyRecords = {
  first: firstGame,
  pentas: pentaGames.at(-1),
  finish: bestFinish,
  assists: record('assists', fullGames),
  kills: record('kills', fullGames),
  damage: record('damage', fullGames),
};

function highlightLimit(n) {
  if (n <= 1) return 3;
  if (n <= 3) return 4;
  if (n <= 5) return 5;
  if (n < 10) return 6;
  if (n < 20) return 8;
  if (n < 30) return 10;
  if (n < 60) return 13;
  if (n < 100) return 16;
  return n < 300 ? 18 : 21;
}

function selectHighlights(full, related = new Map()) {
  const n = games.length;
  const featured = new Set(['cover', 'letter', 'card']);
  const cap = highlightLimit(n);
  const partner = social.partners[0];
  const repeated = coreGames.length;
  const { lead, symbol } = styleProfile();
  const mix = combined && modeMix();
  const secondary = combined ? n - (mix.played[0]?.list.length || 0) : 0;
  // A single detour should not outweigh the player's sustained activity.
  const contrast = combined && mix.kind === 'dominant' && secondary < 3;
  const augmentFocus = !combined || augmentGames.length * 5 >= n;
  const best = storyRecords;
  // Rank observed events, not just chapter types. In a short run, save the
  // space for one distinctive game. A real pentakill always gets its own page.
  const weights = {
    pentas: 120,
    finish: 110,
    assists: view.Key === 'aram' ? 108 : lead === 2 ? 88 : 51,
    modes: contrast ? 44 : 99,
    modeStory: contrast ? 41 : 104,
    recovery: 94,
    streak: view.Key === 'ranked' || streak.length >= 5 ? 102 : 68,
    signature: n >= 5 && repeated >= 3 && repeated > (ranks.c[1]?.[1] || 0) && 96,
    friends: social.together.length >= 3 && (social.partners.length >= 2 || social.across.length) && 103,
    partners: partner?.ally.length >= 2 && (partner.ally.length >= 10 || view.Key === 'clash' ? 98 : 82),
    kills: view.Key === 'urf' || best.kills?.s.kills >= 20 ? 89 : 61,
    damage: view.Key === 'brawl' || lead === 0 || best.damage?.s.topDamage ? 90 : 76,
    augments: ranks.a[0]?.[1] >= 3 && (view.Key === 'mayhem' ? 99 : augmentFocus ? 81 : 44),
    pair: duo?.matches.length >= 3 && (augmentFocus ? 69 : 38),
    chance: (lab.rolls.length >= 3 || lab.peak >= 3) && (augmentFocus ? 74 : 40),
    lab: lab.withAug.length >= 10 && (augmentFocus ? 60 : 37),
    augmentAlbum: albums.a.lit >= 30 && 52,
    champions: albums.c.lit >= 30 && (albums.c.lit >= 100 ? 88 : 48),
    roster: ranks.c.length >= 3 && repeated >= 2 && 74,
    roles: n >= 20 && roleRanks.length >= 3 && 44,
    recent: n >= 30 && 46,
    personal: 49,
    first: n >= 6 && active.length >= 2 && 57,
    score: n >= 5 && known.length >= 3 && sum(known, 'won') > 0 && 78,
    clock: active.length >= 5 && hours[peakHour] >= 3 && 77,
    calendar: busyCount >= 2 && active.length >= 3 && (busyCount >= 6 ? 89 : 72),
    enemy: 58,
    ally: 56,
    ap: abyssExperiment()?.hits >= 3 && 67,
    loss: defeats.length >= 5 && 62,
    win: victories.length >= 5 && 43,
    golden: social.golden[0]?.wins >= 5 && 75,
    rivals: social.rivals.length >= 2 && 66,
    network: social.edges >= 2 && 71,
    versus: social.across.length >= 2 && 61,
    solo: social.sizes[0].length && social.together.length >= 5 && 45,
    awards: n >= 6 && medals().some((m) => m.earned) && 95,
    personality: n >= 10 && symbol !== 'explorer' && 106,
    moments: fullGames.length >= 8 && 64,
    wall: fullGames.length >= 12 && 63,
  };
  // Keep the winning page for each story thread, even when its counterpart
  // is outside the page budget. Switching editions can then follow the thread.
  const owners = new Map();
  const topics = new Map();
  const limits = [3, 3, augmentFocus ? 3 : 1, 2, 2, n < 60 ? 4 : 5, 1];
  const ranked = full.filter((s) => weights[s.id]).sort((a, b) => weights[b.id] - weights[a.id]);
  for (const slide of ranked) {
    const { id, section } = slide;
    const used = topics.get(section) || 0;
    if ((featured.size >= cap && id !== 'pentas') || used >= limits[section]) continue;
    const keys = storySubjects(slide);
    if (keys.some((key) => owners.has(key))) continue;
    for (const key of keys) owners.set(key, id);
    topics.set(section, used + 1);
    featured.add(id);
  }
  for (const slide of full) {
    if (featured.has(slide.id)) continue;
    const owner = storySubjects(slide).map((key) => owners.get(key)).find(Boolean);
    if (owner) related.set(slide.id, owner);
  }
  return full.filter((s) => featured.has(s.id));
}

function storyEditions() {
  const full = storyOrder(chapters());
  const related = new Map();
  const highlights = selectHighlights(full, related);
  for (const slide of highlights) {
    slide.extras = full.filter((s) => related.get(s.id) === slide.id).map(({ id, title }) => ({ id, title }));
  }
  storySizes = { highlights: highlights.length, full: full.length };
  return { highlights, full, related };
}

function editionTitle(edition) {
  return edition === 'full' ? t('完整报告', 'Full report') : t('精选回顾', 'Highlights');
}

function editionLabel(edition, resume = false) {
  if (!storySizes) storyEditions();
  const n = storySizes[edition];
  const saved = storyBookmarks[edition];
  const progress = resume && saved > 0
    ? `${pad(saved + 1)} / ${pad(n)}`
    : t(`${n} 页`, `${n} pages`);
  return `${editionTitle(edition)}<small>${progress}</small>`;
}

function editionPicker() {
  return `<div class="edition-picker" role="group" aria-label="${t('年度故事', 'Year story')}">
    ${['highlights', 'full'].map((key) =>
      `<button data-edition="${key}" aria-pressed="${storyEdition === key}">${editionLabel(key)}</button>`,
    ).join('')}
  </div>`;
}

// Follow a related highlight, then fall back to the closest page. Earlier
// pages win ties so a switch cannot skip an adjacent highlight.
function storyPosition(full, next, id, related) {
  if (related?.has(id) && !next.some((s) => s.id === id)) id = related.get(id);
  const current = full.findIndex((s) => s.id === id);
  const index = new Map(full.map((s, i) => [s.id, i]));
  const distance = (s) => Math.abs(index.get(s.id) - current);
  return next.reduce((at, s, i) => distance(s) < distance(next[at]) ? i : at, 0);
}

function switchStoryEdition(next, destination) {
  if (next === storyEdition || !['highlights', 'full'].includes(next)) return;
  stopPlay();
  const editions = storyEditions();
  const current = deck[chapter].id;
  storyEdition = next;
  deck = editions[next];
  const target = deck.findIndex((s) => s.id === destination);
  chapter = target >= 0 ? target : storyPosition(editions.full, deck, current, editions.related);
  drawChapter(0);
  window.scrollTo(0, 0);
  if (target >= 0) {
    guide.close();
    story.querySelector('[data-contents]').focus({ preventScroll: true });
    return;
  }
  openContents();
  guide.querySelector('[data-edition][aria-pressed=true]').focus({ preventScroll: true });
}
