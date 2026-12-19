// Every series is scoped to the current year and mode. A game contributes at
// most once per series, even when several friends or opponents were present.
function memorySeries() {
  const crews = buckets(social.together.filter((g) => g.r.a.length > 1),
    (g) => [...g.r.a].sort((a, b) => a - b).join(',')).filter((rows) => rows.length >= 2);
  const crewGames = new Set(crews.flat());
  const opponents = social.people.filter((p) => p.enemy.length >= (p.friend ? 1 : 2));
  const across = new Set(opponents.flatMap((p) => p.enemy));
  const series = [
    { key: 'friends', games: social.together, people: social.partners },
    { key: 'crews', games: social.together.filter((g) => crewGames.has(g)), crews },
    { key: 'opponents', games: social.covered.filter((g) => across.has(g)), people: opponents },
  ];
  return series.filter((tab) => tab.games.length).map((tab) => ({
    ...tab, months: values(tab.games, 12, monthOf),
  }));
}
const memoryTabs = memorySeries();
const memoryTitle = () => t('社交回忆', 'Shared memories');
const memoryTabName = (key) => ({
  friends: t('同队好友', 'Teammates'),
  crews: t('常见组合', 'Groups'),
  opponents: t('对面相逢', 'Opponents'),
})[key];
const memoryLink = (key) => `<button class="text-action memory-link" data-memories="${key}" aria-haspopup="dialog">${memoryTitle()} →</button>`;

function memorySlice(tab, selected = -1) {
  const month = tab.months[selected] ? selected : -1;
  const filter = (list) => month < 0 ? list : list.filter((g) => monthOf(g) === month);
  const matches = filter(tab.games);
  const rows = tab.crews ? tab.crews.map((list) => ({
    // Keep the original roster untouched. Its order also indexes champion picks.
    people: list[0].r.a.map((id) => social.people[id]).sort((a, b) => a.alias - b.alias),
    matches: filter(list),
  })) : tab.people.map((p) => ({
    people: [p], matches: filter(tab.key === 'friends' ? p.ally : p.enemy),
  }));
  const items = rows.filter((row) => row.matches.length).sort((a, b) =>
    b.matches.length - a.matches.length || a.people[0].alias - b.people[0].alias);
  return { tab, month, matches, items };
}

function memoryLine({ tab, items, matches }) {
  const n = matches.length;
  const total = items.length;
  const active = days(matches).length;
  if (tab.key === 'opponents') {
    const friends = items.filter((r) => r.people[0].friend).length;
    return friends === total ?
      t(`<b>${total} 位好友</b>曾在 <b>${count(n)}</b>对局里站在你的对面。`,
        `You faced <b>${total} ${total === 1 ? 'friend' : 'friends'}</b> across <b>${count(n)}</b>.`) :
      t(`在 <b>${count(n)}</b>对局里，你和 <b>${total} 位熟面孔</b>分在了两边。`,
        `You faced <b>${total} familiar ${total === 1 ? 'opponent' : 'opponents'}</b> across <b>${count(n)}</b>.`);
  }
  if (tab.key === 'crews') return t(
    `<b>${total} 组</b>曾多次同队的好友，和你一起打了 <b>${count(n)}</b>。`,
    `You played <b>${count(n)}</b> with <b>${total} returning ${total === 1 ? 'group' : 'groups'}</b> of friends.`);
  if (n === 1) return t(`${date(matches[0].date)}，你和 <b>${total} 位好友</b>站在同一边。`,
    `On ${date(matches[0].date)}, <b>${total} ${total === 1 ? 'friend' : 'friends'}</b> played on your side.`);
  return t(`<b>${active} 天</b>，<b>${total} 位好友</b>，你们一起打了 <b>${count(n)}</b>。`,
    `You shared <b>${count(n)}</b> with <b>${total} ${total === 1 ? 'friend' : 'friends'}</b> over ${active} ${active === 1 ? 'day' : 'days'}.`);
}

// The SVG is decorative. All twelve columns have independent keyboard targets.
function memoryPlot(tab, selected = -1) {
  const peak = Math.max(...tab.months);
  const y = (n) => 76 - 64 * n / peak;
  const points = tab.months.map((n, i) => (i * 40 + 20) + ',' + y(n)).join(' ');
  const names = months();
  const bars = tab.months.map((n, i) => {
    const title = names[i] + ' · ' + count(n);
    return `<button ${tab.key === 'featured' ? 'data-memory-feature' : `data-memories="${tab.key}"`} data-memory-month="${i}" aria-label="${title}"
      title="${title}" aria-pressed="${selected === i}" ${n ? '' : 'disabled'} style="--level:${y(n)}%">
      ${n ? `<i class="${n === peak ? 'peak' : ''}"></i><b>${fmt(n)}</b>` : ''}<span>${i + 1}</span></button>`;
  }).join('');
  return `<div class="memory-plot" role="group" aria-label="${t('按月回顾', 'Explore by month')}">
    <svg viewBox="0 0 480 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="20,76 ${points} 460,76"/><polyline points="${points}"/>
    </svg>${bars}</div>`;
}

function memorySummary({ tab, items, matches }) {
  const n = items.length, active = days(matches).length;
  const units = tab.key === 'friends' ? t('位好友', n === 1 ? 'teammate' : 'teammates')
    : tab.key === 'crews' ? t('组好友', n === 1 ? 'returning group' : 'returning groups')
    : t('位对手', n === 1 ? 'opponent' : 'opponents');
  const end = active === 1 ? date(matches[0].date) : t(active + ' 天', active + ' different days');
  return `<b>${n} ${units}</b> · ${end}${rateLine(matches)}`;
}

function memoryOverview() {
  if (!memoryTabs.length) return '';
  const tab = memoryTabs[0];
  const title = tab.key === 'friends' ? t('并肩作战的日子', 'Days together') : t('对面的熟面孔', 'Familiar faces');
  const panel = tab.months.filter(Boolean).length > 1 ? memoryPlot(tab) : '';
  return `<section class="year-block memory-strip">
    <div><small>${memoryTitle()} · ${data.Year}</small><h2>${title}</h2><p>${memoryLine(memorySlice(tab))}</p></div>
    ${panel}
    <button class="year-link" data-memories aria-haspopup="dialog">${t('打开回忆册', 'Open memories')} ${nextArrow}</button>
  </section>`;
}

// The story chart belongs to the people in its sentence, not the whole tab.
function featuredMemory() {
  const crew = memoryTabs.find((s) => s.key === 'crews')?.crews[0];
  const opponent = social.versus.find((p) => p.ally.length);
  const games = crew || opponent?.enemy || social.together;
  const action = crew ? 'crews' : opponent ? 'opponents' : 'friends';
  const people = crew ? crew[0].r.a.map((id) => social.people[id]).sort((a, b) => a.alias - b.alias)
    : opponent ? [opponent] : [];
  return { action, people, games, key: 'featured', months: values(games, 12, monthOf) };
}

function addDuoChapter(add) {
  const best = social.partners[0];
  if (!best) return;
  const tab = memoryTabs[0];
  const chart = featuredMemory();
  const { action, people } = chart;
  const night = nightPartners.find((p) => p !== best && duoReports.get(p.id).dark.length >= 2);
  const link = (p, caption, value) =>
    `<button data-duo="${p.id}" class="duo-entry">${contactMark(p)}<span><small>${caption}</small><b>${nick(p)}</b></span><strong>${count(value)}</strong>${nextArrow}</button>`;
  const tied = best.ally.length === social.partners[1]?.ally.length;
  let headline = t('你们的这一年', 'Your year together');
  let words = memoryLine(memorySlice(tab));
  let label = memoryTabName(action);
  if (action === 'crews') {
    const first = chart.games;
    headline = t('又是这几位', 'Back together');
    label = t('这组好友', 'This group');
    const names = people.map(nick).join(' · ');
    words = t(`你和 <b>${names}</b> 以同样的好友阵容打了 <b>${count(first.length)}</b>。`,
      `You and <b>${names}</b> shared <b>${count(first.length)}</b> with the same group of friends.`);
  } else if (action === 'opponents') {
    const p = people[0];
    headline = t('有时也是对手', 'Across the map');
    label = t('与这位好友对阵', 'Facing this friend');
    words = t(`你和 <b>${nick(p)}</b> 同队 ${count(p.ally.length)}，也曾在 <b>${count(p.enemy.length)}</b>对局里分站两边。`,
      `You played <b>${count(p.ally.length)}</b> alongside <b>${nick(p)}</b> and faced each other in ${count(p.enemy.length)}.`);
  }
  const tiedLabel = tied ? t('并列最多同队', 'Tied for most games') : t('最常同队', 'Most games together');
  const byMonth = chart.months.filter(Boolean).length > 1;
  add('friends', splash(best.ally[0].c, 'Kled'), 'ranking', memoryTitle(), headline,
    line(words) + (people.length ? `<button class="text-action memory-link" data-memory-feature>${t('查看对局', 'View matches')} →</button>` : '') + memoryLink(action),
    `<div class="memory-chapter">${byMonth ? `<small>${label} · ${t('每月场次', 'Matches by month')}</small>${memoryPlot(chart)}` : ''}
      <div class="duo-leads">${link(best, tiedLabel, best.ally.length)}${night && !byMonth ? link(night, t('深夜同队', 'After midnight'), duoReports.get(night.id).dark.length) : ''}</div>
      <button class="album-link" data-duo-list>${t('双人报告', 'Duo recaps')}<span>${social.partners.length}</span>${nextArrow}</button></div>`);
}

// In an opponent row, a teammate link always leads to the separate annual
// allied recap. The row itself shows only games on the opposing side.
function memoryRow(item, index, key) {
  const { people, matches } = item;
  const p = people[0];
  const title = people.map(nick).join(' × ');
  const primary = matches[0], oldest = matches.at(-1);
  const range = oldest.date === primary.date ? date(primary.date) : date(oldest.date) + ' – ' + date(primary.date);
  const ally = key === 'friends';
  const hasDuo = people.length === 1 && p.ally.length > 0;
  const badge = key === 'opponents' && p.friend ? t('好友 · ', 'Friend · ') : '';
  const countModes = distinct(matches.map((g) => queueOf(g).Mode)).length;
  const description = countModes > 1 ? t(countModes + ' 种模式', countModes + ' modes') :
    modeName(modeList.find((m) => m.Key === queueOf(primary).Mode) || view);
  const faces = people.map(contactMark).join('');
  const duoLabel = ally ? t('双人报告', 'Duo recap') : t('同队回忆', 'As teammates');
  return `<div class="memory-row">
    <button class="memory-games" data-memory-index="${index}" title="${title}" aria-haspopup="dialog">
      <span class="memory-faces">${faces}</span>
      <span class="memory-name"><b>${title}</b><small>${badge}${description} · ${range}</small></span>
      <span class="memory-value"><b>${count(matches.length)}</b>${withStats(matches, 'won').length ?
        `<small>${t('我的胜率 ', 'My win rate ')}${rate(matches)}</small>` : ''}</span>${nextArrow}
    </button>
    ${hasDuo ? `<button data-duo="${p.id}" class="memory-duo" aria-label="${duoLabel} · ${title}">${duoLabel} ${nextArrow}</button>` : ''}
  </div>`;
}

function memoryRoster(g, opponents) {
  const ids = opponents ? g.r.e.filter((id) => {
    const p = social.people[id];
    return p.friend || p.enemy.length >= 2;
  }) : g.r.a;
  const roster = ids.map((id) => {
    const p = social.people[id];
    const c = !opponents && allyChampion(g, id);
    return `<span>${c ? image('c', c) : contactMark(p)}<b>${nick(p)}</b>${c ? ' · ' + label('c', c) : ''}</span>`;
  }).join('');
  return `<div class="memory-roster"><strong>${opponents ? t('对阵', 'Against') : t('同队', 'With')}</strong>${roster}</div>`;
}

// Preserve only the selected tab and month. Never retain a private search term.
let lastMemory;
guide.addEventListener('close', () => { if (!guide.open) lastMemory = null; });
function openMemories(key, selected = -1) {
  const tab = memoryTabs.find((s) => s.key === key) || memoryTabs[0];
  if (!tab) return;
  const slice = memorySlice(tab, selected);
  const { month, items, matches } = slice;
  lastMemory = { key: tab.key, month };
  const heading = month < 0 ? t('全年', 'Full year') : months()[month];
  const buttons = memoryTabs.map((s) =>
    `<button data-memories="${s.key}" data-memory-month="${month}" aria-pressed="${tab === s}">${memoryTabName(s.key)}</button>`).join('');
  const year = month < 0 ? '' :
    `<button data-memories="${tab.key}" class="memory-clear">${t('回到全年', 'Full year')} ×</button>`;
  const search = items.length > 6 ?
    `<input type="search" autocomplete="off" placeholder="${t('查找好友或对手', 'Find a player')}" aria-label="${t('查找好友或对手', 'Find a player')}">` : '';
  const tools = `<div class="memory-tabs">${buttons}${social.partners.length ?
    `<button data-net="all">${t('关系图', 'Network')} ${nextArrow}</button>` : ''}</div>`;
  const plot = tab.months.filter(Boolean).length > 1 ? memoryPlot(tab, month) : '';
  const body = `<section class="memory-book">
    <div class="memory-head">
      <div><small>${memoryTabName(tab.key)} · ${heading}</small><h3>${count(matches.length)}</h3>
        <p>${memorySummary(slice)}</p>${year}
      </div>${plot}
    </div>
    <div class="memory-find"><button data-memory-all>${t('查看对局', 'View matches')} ${nextArrow}</button>${search}</div>
    <div class="memory-list"></div><button class="social-more"></button>
  </section>`;
  showSocial(() => openMemories(tab.key, month), memoryTitle(), data.Year + ' · ' + modeName(), body, tools);
  const field = guide.querySelector('.memory-find input');
  const more = guide.querySelector('.social-more');
  const list = guide.querySelector('.memory-list');
  const draw = (limit) => {
    const term = field?.value.trim().toLowerCase();
    const results = items.map((item, index) => ({ item, index })).filter(({ item }) =>
      !term || item.people.some((p) => [socialAlias(p), nameOf(p)].some((s) => s.toLowerCase().includes(term))));
    list.innerHTML = results.slice(0, limit).map(({ item, index }) => memoryRow(item, index, tab.key)).join('') ||
      `<p>${t('没有匹配的玩家。', 'No matching players.')}</p>`;
    more.hidden = limit >= results.length;
    more.textContent = t('加载更多', 'Load more') + ' · ' + limit + ' / ' + results.length;
    more.onclick = () => draw(limit + 12);
  };
  field?.addEventListener('input', () => draw(12));
  draw(12);
  guide.querySelector('.memory-book').addEventListener('click', (e) => {
    const button = e.target.closest('[data-memory-index],[data-memory-all]');
    if (!button) return;
    const row = items[Number(button.dataset.memoryIndex)];
    const title = row ? row.people.map(nick).join(' × ') : memoryTabName(tab.key);
    detail('history', 0, row ? row.matches : matches, title + ' · ' + heading,
      (g) => memoryRoster(g, tab.key === 'opponents'));
  });
}

document.addEventListener('click', (event) => {
  const feature = event.target.closest('button[data-memory-feature]');
  if (feature) {
    const { games, action, people } = featuredMemory();
    const m = Number(feature.dataset.memoryMonth);
    const list = Number.isInteger(m) ? games.filter((g) => monthOf(g) === m) : games;
    if (!list.length) return;
    const label = people.map(nick).join(' × ') || memoryTabName(action);
    stopPlay();
    return detail('history', 0, list, label + ' · ' + (months()[m] || data.Year),
      (g) => memoryRoster(g, action === 'opponents'));
  }
  const b = event.target.closest('button[data-memories]');
  if (!b) return;
  const back = b.closest('#guide') && !b.dataset.memories && lastMemory;
  const month = back ? back.month : Number(b.dataset.memoryMonth);
  openMemories(back ? back.key : b.dataset.memories, month);
  if (month >= 0) guide.querySelector('.memory-plot [aria-pressed=true]')?.focus({ preventScroll: true });
});
