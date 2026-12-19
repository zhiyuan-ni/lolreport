// Memoirs use the active year's mode and the same champion index as My data.
const memoir = $('#memoir');
const memoirExtra = $('#memoir-extra');
const memoirTitle = () => t('英雄回忆录', 'Champion memoirs');
const memoirName = (id) => data.Catalog['c' + id]?.[t(1, 0)]?.trim()
  ? label('c', id) : t('英雄', 'Champion') + ' #' + id;
const memoirMark = () => glyph('M12 6C9 4 5 4 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M6 9h2m8 0h2');
const memoirButton = (id) => `<button data-memoir="${id}" aria-haspopup="dialog" aria-controls="memoir">${memoirMark()}${memoirTitle()}</button>`;
const memoirClose = (name) => `<button class="memoir-close" aria-label="${name}">${glyph('M6 6l12 12M6 18 18 6')}</button>`;
let memoirCurrent, memoirLinks = [];

function memoirTabs(facts) {
  return [
    ['profile', t('档案', 'Profile')],
    ...(facts.highlights.length ? [['highlights', t('高光', 'Highlights')]] : []),
    ['play', t('玩法', 'Play style')],
    ['timeline', t('足迹', 'Timeline')],
    ['card', t('收藏卡', 'Card')],
  ];
}

function memoirProfile(facts, link) {
  const { rows, title, line, metrics, id } = facts;
  const first = rows.at(-1), last = rows[0];
  const art = splash(id, null);
  const name = memoirName(id);
  const longName = name.length > (lang === 'zh' ? 5 : 10);
  const mark = data.Roles?.[id] && albumTypes('c')[data.Roles[id]];
  const dates = first.date === last.date ? date(first.date) : date(first.date) + ' — ' + date(last.date);
  const actions = [
    ['idle', t('待机', 'Idle'), 'M5 5h4v14H5zM15 5h4v14h-4z'],
    ['spell', t('施法', 'Cast'), medalPaths.spark],
    ['dance', t('跳舞', 'Dance'), 'M9 17V5l11-2v12M9 17a3 3 0 1 1-3-3h3m11 1a3 3 0 1 1-3-3h3'],
  ];
  return `<div class="memoir-scene" ${art ? coverImage(art) : ''}>
    <div class="memoir-visual">
      ${modeScenery()}
      ${art ? '' : `<div class="memoir-seal" aria-hidden="true">${glyph(medalPaths.star)}<b>#${id}</b></div>`}
      <div class="memoir-actor" aria-hidden="true"></div>
      <div class="memoir-poses">${actions.map(([key, text, path]) =>
        `<button data-memoir-pose="${key}" hidden>${glyph(path)}${text}</button>`).join('')}</div>
    </div>
    <div class="memoir-copy">
      <div class="memoir-kicker">${data.Year}　/　${escapeText(modeName())}${mark ? '　/　' + mark : ''}</div>
      <h2${longName ? ' data-long' : ''}>${name}</h2>
      <h3>${glyph(medalPaths.star)} ${title}</h3>
      <p>${line}</p>
      <div class="memoir-metrics">${metrics.map((metric) =>
        `<button ${link(metric.rows)}><strong>${metric.value}</strong><span>${metric.label}</span></button>`).join('')}</div>
      <div class="memoir-links">
        <button class="memoir-log" ${link(rows)}>${t('全部对局', 'All matches')} ${nextArrow}</button>
        <button class="memoir-range" data-memoir-tab="timeline">${glyph(medalPaths.calendar)} ${dates}</button>
      </div>
    </div>
  </div>`;
}

function memoirRecords(facts, link) {
  const marks = { placement: 'crown', pentas: 'star', assists: 'shield', kills: 'target', taken: 'peak',
    damage: 'spark', seconds: 'moon', deaths: 'hex', streak: 'flame' };
  return `<div class="memoir-peaks">${facts.highlights.map(({ label, key, value, rows }) =>
    `<button ${link(rows, key)}>
      <span>${glyph(medalPaths[marks[key]])}${label}</span>
      <strong>${value}</strong>
      <small>${rows.length === 1 ? date(rows[0].date) : count(rows.length)} ${nextArrow}</small>
    </button>`).join('')}</div>`;
}

function memoirTimeline(facts, link) {
  const buckets = months().map(() => []);
  for (const g of facts.rows) buckets[monthOf(g)].push(g);
  const peak = Math.max(...buckets.map((rows) => rows.length));
  const chart = buckets.map((rows, i) => {
    const name = months()[i], n = rows.length;
    return `<button ${n ? link(rows) : 'disabled'} aria-label="${name} · ${count(n)}">
      <span><i style="height:${n * 100 / peak}%">${n ? `<b>${fmt(n)}</b>` : ''}</i></span>${name}</button>`;
  }).join('');
  return `<div class="memoir-timeline">
    <div class="memoir-chart"><h3>${t('每月出场', 'Monthly appearances')}</h3>
      <div>${chart}</div></div>
    <div class="memoir-dates">${facts.milestones.map(({ value, label, rows, key }) =>
      `<button ${link(rows, key)}><b>${value}</b><span>${label}</span>${nextArrow}</button>`).join('')}</div>
  </div>`;
}

function memoirPanel(facts, tab, link) {
  if (tab === 'profile') return memoirProfile(facts, link);
  const art = splash(facts.id, null);
  const render = { highlights: memoirRecords, play: memoirPlayMarkup, timeline: memoirTimeline, card: memoirCardMarkup }[tab];
  return `<div class="memoir-panel" ${art ? coverImage(art) : ''}>
    <div class="memoir-content">
      <div class="memoir-identity">${image('c', facts.id)}
        <h2>${memoirName(facts.id)}</h2>
        <small>${escapeText(modeName())} · ${count(facts.rows.length)}</small>
        <button ${link(facts.rows)}>${t('全部对局', 'All matches')} ${nextArrow}</button>
      </div>
      ${render(facts, link)}
    </div></div>`;
}

function memoirRail(id) {
  const roster = ranks.c;
  if (roster.length < 2) return '';
  const position = roster.findIndex(([c]) => c === id);
  const start = Math.max(0, Math.min(position - 4, roster.length - 9));
  const portraits = roster.slice(start, start + 9).map(([c, n]) => {
    const name = memoirName(c) + ' · ' + count(n);
    return `<button data-memoir-pick="${c}" ${id === c ? 'aria-current="true"' : ''} title="${name}" aria-label="${name}">${image('c', c)}</button>`;
  }).join('');
  return `<div class="memoir-rail">
    <button class="memoir-index" data-memoir-index aria-label="${t('全部英雄', 'Roster')} · ${roster.length}" aria-haspopup="dialog">${glyph(medalPaths.roster)}<span>${t('全部英雄', 'Roster')}</span>${roster.length}</button>
    <div class="memoir-choices">
      <button data-memoir-shift="-1" aria-label="${t('上一位英雄', 'Previous champion')}">${prevArrow}</button>
      <div class="memoir-faces">${portraits}</div>
      <button data-memoir-shift="1" aria-label="${t('下一位英雄', 'Next champion')}">${nextArrow}</button>
    </div>
    <span>${pad(position + 1)}　/　${pad(roster.length)}</span>
  </div>`;
}

function showMemoir(id, requested = 'profile', focus) {
  const facts = memoirCurrent?.id === id ? memoirCurrent : memoirFacts(id);
  if (!facts) return;
  stopPlay();
  memoirCurrent = facts;
  const tabs = memoirTabs(facts);
  const tab = tabs.some(([key]) => key === requested) ? requested : 'profile';
  const name = memoirName(id);
  memoirLinks = [];
  const link = (rows, key) => `data-memoir-games="${memoirLinks.push({ rows, key }) - 1}" aria-haspopup="dialog"`;
  memoir.dataset.section = tab;
  memoir.innerHTML = `<div class="memoir-head">
    <b id="memoir-title">${memoirMark()} ${memoirTitle()}</b>
    <div class="memoir-tabs">${tabs.map(([key, title]) =>
      `<button data-memoir-tab="${key}" ${tab === key ? 'aria-current="page"' : ''}>${title}</button>`).join('')}</div>
    <div class="memoir-tools">${motionControl()}${modelControl()}${memoirClose(t('关闭回忆录', 'Close memoir'))}</div>
    </div>
    <div class="memoir-page" role="region" aria-label="${name}">${memoirPanel(facts, tab, link)}</div>
    ${memoirRail(id)}`;
  if (!memoir.open) memoir.showModal();
  centerMemoirPick();
  const active = memoir.querySelector('.memoir-tabs [aria-current]');
  (focus && memoir.querySelector(focus) || active).focus({ preventScroll: true });
  if (tab === 'card') mountMemoirCard(memoir.querySelector('.memoir-page'), facts);
  if (motionEnabled()) {
    let delay = 160;
    for (const metric of memoir.querySelectorAll('.memoir-metrics strong')) delay = rollValue(metric, delay);
  }
}

function memoirOverlay(title, content) {
  memoirExtra.innerHTML = `<div class="memoir-extra-head"><h2 id="memoir-extra-title">${title}</h2>
    ${memoirClose(t('关闭', 'Close'))}</div>${content}`;
  if (!memoirExtra.open) memoirExtra.showModal();
  memoirExtra.scrollTop = 0;
}

function memoirIndex() {
  const hint = t('搜索英雄名称或 ID', 'Search by champion or ID');
  memoirOverlay(t('全部英雄', 'Roster'), `<div class="memoir-find">
    <input type="search" autocomplete="off" placeholder="${hint}" aria-label="${hint}">
    <span role="status"></span></div><div class="memoir-roster"></div>`);
  const input = memoirExtra.querySelector('input');
  function search() {
    const matches = rankedPicks('c', input.value, 1, 'matches', false);
    memoirExtra.querySelector('[role=status]').textContent = matches.length + ' / ' + ranks.c.length;
    memoirExtra.querySelector('.memoir-roster').innerHTML = matches.map(({ id, matches }) =>
      `<button data-memoir-pick="${id}" ${memoirCurrent.id === id ? 'aria-current="true"' : ''}>
        ${image('c', id)}<span>${memoirName(id)}<small>${count(matches)}</small></span></button>`).join('')
      || `<p>${t('没有找到英雄', 'No champions found')}</p>`;
    memoirExtra.scrollTop = 0;
  }
  input.addEventListener('input', search);
  search();
  input.focus();
}

// Reuse the report's game cards without disturbing the originating detail or guide.
function memoirEvidence(source, filter) {
  const { rows, key } = source;
  const list = filter ? historyMatches(filter.key, filter.id, rows) : rows;
  const back = filter ? `<button data-memoir-reset>${prevArrow} ${t('返回', 'Back')}</button>` : '';
  const pick = filter ? ' · ' + label(filter.key, filter.id) : '';
  memoirOverlay(`${back}${memoirName(memoirCurrent.id)}${pick} · ${count(list.length)}`,
    '<div class="highlight-list"></div><button class="social-more"></button>');
  const more = memoirExtra.querySelector('.social-more');
  const cards = memoirExtra.querySelector('.highlight-list');
  let shown = 0;
  function showNext() {
    const batch = list.slice(shown, shown + 12);
    cards.insertAdjacentHTML('beforeend', batch.map((g) => factCard(g, key)).join(''));
    shown += batch.length;
    more.hidden = shown === list.length;
    more.textContent = t('加载更多', 'Load more') + ' · ' + shown + ' / ' + list.length;
  }
  showNext();
  more.onclick = showNext;
  cards.onclick = (event) => {
    const button = event.target.closest('[data-key]');
    if (!button) return;
    event.stopPropagation();
    const { key, id } = button.dataset;
    memoirEvidence(source, key === 'c' ? undefined : { key, id: Number(id) });
  };
  if (filter) memoirExtra.querySelector('[data-memoir-reset]').onclick = () => memoirEvidence(source);
}

function centerMemoirPick() {
  const faces = memoir.querySelector('.memoir-faces');
  const current = faces?.querySelector('[aria-current]');
  if (current) faces.scrollLeft = current.offsetLeft - (faces.clientWidth - current.offsetWidth) / 2;
}
globalThis.addEventListener?.('resize', () => {
  if (memoir.open) centerMemoirPick();
});

function shiftMemoir(offset) {
  const index = ranks.c.findIndex(([id]) => id === memoirCurrent.id);
  const [id] = ranks.c[(index + offset + ranks.c.length) % ranks.c.length];
  showMemoir(id, memoir.dataset.section, `[data-memoir-shift="${offset}"]`);
}

document.addEventListener('click', (event) => {
  const entry = event.target.closest('[data-memoir]');
  if (entry) showMemoir(Number(entry.dataset.memoir));
});
memoir.addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (!b) return;
  const { memoirTab, memoirPick, memoirGames, memoirShift } = b.dataset;
  if (b.matches('.memoir-close')) memoir.close();
  if (b.hasAttribute('data-memoir-index')) memoirIndex();
  if (memoirGames !== undefined) memoirEvidence(memoirLinks[Number(memoirGames)]);
  if (memoirTab) showMemoir(memoirCurrent.id, memoirTab);
  if (memoirShift) shiftMemoir(Number(memoirShift));
  if (memoirPick) showMemoir(Number(memoirPick), memoir.dataset.section, '.memoir-faces [aria-current]');
});
memoir.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey || ranks.c.length < 2) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    shiftMemoir(event.key === 'ArrowLeft' ? -1 : 1);
  }
});
memoirExtra.addEventListener('click', (event) => {
  if (event.target.closest('.memoir-close')) memoirExtra.close();
  const pick = event.target.closest('[data-memoir-pick]');
  if (pick) {
    memoirExtra.close();
    showMemoir(Number(pick.dataset.memoirPick), memoir.dataset.section, '[data-memoir-index]');
  }
});
memoirExtra.addEventListener('close', () => {
  if (!memoirExtra.open) memoirExtra.replaceChildren();
});
memoir.addEventListener('close', () => {
  if (memoir.open) return;
  memoirLinks = [];
  memoirCurrent = null;
  memoir.replaceChildren();
});
