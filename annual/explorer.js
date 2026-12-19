// Filtered indexes expire with their scope. Annual features keep their own stable index.
const pickIndex = new WeakMap();
function pickRows(key, scope = games) {
  if (!pickIndex.has(scope)) pickIndex.set(scope, new Map());
  const index = pickIndex.get(scope);
  if (index.has(key)) return index.get(key);
  const counts = scope === games ? ranks[key] : group(scope, key);
  const matches = new Map(counts.map(([id]) => [id, []]));
  for (const g of scope) {
    for (const id of distinct([].concat(g[key]))) matches.get(id)?.push(g);
  }
  const rows = [...matches].map(([id, list], index) => {
    const [en, zh, , alias] = data.Catalog[key + id] || [];
    const outcomes = withStats(list, 'won');
    const wins = sum(outcomes, 'won');
    return {
      id,
      index,
      list,
      matches: list.length,
      wins,
      losses: outcomes.length - wins,
      rate: outcomes.length ? wins / outcomes.length : null,
      ratio: kdaRatio(list),
      terms: [en, zh, alias, String(id)].filter(Boolean).map((s) => s.toLowerCase()),
    };
  });
  index.set(key, rows);
  return rows;
}

function rankedPicks(key, search, min, sort, ascending, scope = games) {
  const q = search.trim().toLowerCase();
  const rows = pickRows(key, scope).filter((r) => r.matches >= min && r.terms.some((term) => term.includes(q)));
  return rows.sort((a, b) => {
    if ((a[sort] == null) !== (b[sort] == null)) return a[sort] == null ? 1 : -1;
    return (ascending ? 1 : -1) * (a[sort] - b[sort]) || a.index - b.index;
  });
}

const pageSize = 25;
let rankSort = 'matches',
  ascending = false,
  minimum = 1,
  rankLimit = pageSize;
function resetRanking() {
  query = '';
  rankSort = 'matches';
  ascending = false;
  minimum = 1;
  rankLimit = pageSize;
}

const matchesLabel = () => t('对局场次', 'Matches');
const winLabel = () => t('胜率', 'Win rate');
const shortRate = (row) => (row.rate == null ? '—' : pct(row.wins, row.wins + row.losses));
const resultText = (wins, losses) =>
  t(`${fmt(wins)} 胜 · ${fmt(losses)} 负`, `${fmt(wins)}W · ${fmt(losses)}L`);
const hourBand = (i) => pad(i * 2) + ':00 – ' + pad(i * 2 + 2) + ':00';
const selectedMonth = (scope = games, index = month) => index < 0 ? scope : scope.filter(g => monthOf(g) === index);
const monthLabel = () => boardPeriodLabel(boardFilters.period);
const dataLink = (attr, name = t('查看全部', 'View all')) =>
  `<button class="year-link" ${attr}>${name} ${nextArrow}</button>`;

function explorerHeader(title, subtitle = '', links = '') {
  const hero = boardFilters.c || (dataBoard.rows.every(g => g.c === dataBoard.rows[0].c) && dataBoard.rows[0].c);
  const scene = hero || page === 'c' ? coverArt(hero || dataBoard.rows[0].c) : combined && { a: 'Ornn', i: 'Viktor', time: 'Ekko' }[page];
  return `<div class="explorer-head" ${coverImage(scene || modeTheme.art)}>
    <div class="year-kicker">${data.Year} &nbsp;/&nbsp; ${boardModeName()} &nbsp;·&nbsp; ${reportLabel()}</div>
    <h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}${links}
  </div>`;
}

function activityPlot(amounts, byMonth = true) {
  const max = Math.max(...amounts);
  const step = Math.max(1, Math.ceil(max / 4 / (max >= 100 ? 10 : 1)) * (max >= 100 ? 10 : 1));
  const names = months();
  const scale = Array.from(
    { length: 5 },
    (_, i) => `<span style="bottom:${i * 25}%"><i>${fmt(i * step)}</i></span>`,
  ).join('');
  return `<div class="plot"><div class="scale" aria-hidden="true">${scale}</div>${amounts
    .map((n, i) => {
      const chosen = byMonth && month === i;
      const attr = byMonth
        ? `data-month="${i}" aria-pressed="${chosen}"`
        : `data-band="${i}" ${n ? '' : 'disabled'}`;
      const title = (byMonth ? names[i] : hourBand(i)) + ' · ' + count(n);
      return `<button ${attr} class="column${n === max && n ? ' peak' : ''}" aria-label="${title}" title="${title}">
      <span class="bar" style="height:${(n * 25) / step}%"><b>${fmt(n)}</b></span>
      <span class="x">${byMonth ? names[i] : pad(i * 2)}</span></button>`;
    })
    .join('')}</div>`;
}

function ranking() {
  const entries = pickRows(page, dataBoard.rows);
  const links =
    (dataBoard.filtered ? '' : (page === 'i' || (page === 'a' && !mayhemGames.length) ? '' : collectionButton(page)) + labEntry(page)) +
    (page === 'c' ? analysisLink('heroes', analysisTabs().heroes) : '');
  const prompt = t('搜索名称或 ID', 'Search by name or ID');
  const minLabel = t('最低场次', 'Minimum games');
  main.innerHTML = `<div class="explorer">${boardToolbar()}
    ${explorerHeader(menu()[page] + ` <em>${entries.length}</em>`, '', links ? `<div class="album-tools">${links}</div>` : '')}
    <div class="rank-tools">
      <label class="find-pick">${glyph('M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0')}
        <input id="search" type="search" autocomplete="off" placeholder="${prompt}" aria-label="${prompt}"></label>
      <select id="minimum" aria-label="${minLabel}">${[1, 5, 10, 20, 50]
        .map(
          (n) =>
            `<option value="${n}" ${n === minimum ? 'selected' : ''}>${n === 1 ? t('全部场次', 'All games') : t(`至少 ${n} 场`, `${n}+ games`)}</option>`,
        )
        .join('')}</select>
      <span id="rank-total" role="status"></span>
    </div>
    <div class="rank-table">
      <div class="rank-head"><span>${menu()[page]}</span>${[
        ['matches', t('场次', 'Games')],
        ['rate', winLabel()],
        ['ratio', 'KDA'],
      ]
        .map(([key, title]) => `<button data-order="${key}">${title} <span></span></button>`)
        .join('')}
        <span>${page === 'c' ? t('常用装备', 'Top items') : t('常用英雄', 'Top champions')}</span></div>
      <div id="results"></div>
    </div></div>`;
  $('#search').value = query;
  $('#search').addEventListener('input', (e) => {
    query = e.target.value;
    results();
  });
  $('#minimum').addEventListener('change', (e) => {
    minimum = Number(e.target.value);
    results();
  });
  results(false);
}

function results(reset = true) {
  if (reset) rankLimit = pageSize;
  const rows = rankedPicks(page, query, minimum, rankSort, ascending, dataBoard.rows);
  if (page === 'c') setScene(main.querySelector('.explorer-head'), coverArt(rows[0]?.id || dataBoard.rows[0].c));
  const related = page === 'c' ? 'i' : 'c';
  const max = pickRows(page, dataBoard.rows)[0]?.matches || 1;
  const body = rows
    .slice(0, rankLimit)
    .map((r, i) => {
      const best = group(r.list, related).slice(0, 3);
      return `<div class="board-rank"><button class="rank" data-key="${page}" data-id="${r.id}" aria-haspopup="dialog">
      <span class="pick-name"><span class="order">${pad(i + 1)}</span>${image(page, r.id)}<b>${label(page, r.id)}</b></span>
      <span>${fmt(r.matches)}<span class="meter"><i style="width:${(r.matches * 100) / max}%"></i></span></span>
      <span>${shortRate(r)}${r.rate == null ? '' : `<small>${resultText(r.wins, r.losses)}</small>`}</span>
      <span>${r.ratio == null ? '—' : r.ratio.toFixed(2)}</span>
      <span class="peer-icons">${best.map(([id, n]) => `<span title="${label(related, id)} · ${count(n)}">${image(related, id)}</span>`).join('') || '—'}${nextArrow}</span>
    </button>${boardPickButton(page, r.id)}</div>`;
    })
    .join('');
  for (const b of main.querySelectorAll('[data-order]')) {
    const current = b.dataset.order === rankSort;
    b.setAttribute('aria-pressed', String(current));
    b.querySelector('span').textContent = current ? (ascending ? '↑' : '↓') : '↕';
  }
  $('#rank-total').textContent = t(`${rows.length} 项`, `${rows.length} results`);
  $('#results').innerHTML = body
    ? body + moreRows('rank', rankLimit, rows.length)
    : `<p class="empty">${t('没有匹配的记录。', 'No matching records.')}</p>`;
}

function moreRows(key, limit, total) {
  return limit < total
    ? `<button class="more-rows" data-more-rows="${key}">${t('加载更多', 'Load more')} · ${limit} / ${total}</button>`
    : '';
}

// The date keys already use Berlin local dates. UTC arithmetic keeps the grid independent of DST.
function calendarDays(year, counts = byDay) {
  const start = Date.UTC(year, 0, 1);
  const offset = (new Date(start).getUTCDay() + 6) % 7;
  const length = (Date.UTC(year + 1, 0, 1) - start) / 86400000;
  return Array.from({ length }, (_, i) => {
    const key = new Date(start + i * 86400000).toISOString().slice(0, 10);
    return { key, week: Math.floor((i + offset) / 7), day: (i + offset) % 7, n: counts.get(key) || 0 };
  });
}

function activityCalendar(counts = byDay) {
  const dates = calendarDays(data.Year, counts);
  const busyCount = Math.max(1, ...counts.values());
  const names = months();
  const week = t(
    ['一', '二', '三', '四', '五', '六', '日'],
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  );
  // Keep one button per day. Narrow screens wrap after every 14 calendar weeks.
  const position = (week, row) =>
    `--wide:${row}/${week + 2};--compact:${row + 8 * Math.floor(week / 14)}/${(week % 14) + 2}`;
  const headings = Array.from({ length: 4 }, (_, block) =>
    week
      .map(
        (name, i) =>
          `<span class="${block ? 'repeat-day' : ''}" style="${position(block * 14, i + 2)}">${name}</span>`,
      )
      .join(''),
  ).join('');
  return `<div class="calendar-grid" style="--weeks:${dates.at(-1).week + 1}">
    ${headings}
    ${dates
      .map(({ key, week, day, n }) => {
        const m = Number(key.slice(5, 7)) - 1;
        const title = date(key) + ' · ' + count(n);
        const caption = key.endsWith('-01')
          ? `<span class="month-mark" style="${position(week, 1)}">${names[m]}</span>`
          : '';
        const cell = `${position(week, day + 2)};--intensity:${Math.round(20 + 80 * Math.sqrt(n / busyCount))}%`;
        return (
          caption +
          (n
            ? `<button data-day="${key}" style="${cell}" title="${title}" aria-label="${title}"></button>`
            : `<i style="${cell}" title="${title}"></i>`)
        );
      })
      .join('')}</div>
    <div class="calendar-key"><span>0</span><i></i><span>${count(busyCount)}</span></div>`;
}

function activity() {
  const list = dataBoard.rows;
  const counts = new Map();
  for (const g of list) counts.set(g.date, (counts.get(g.date) || 0) + 1);
  const hours = values(list, 12, (g) => Math.floor(g.hour / 2));
  const top = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const scope = monthLabel() + ' · ' + count(list.length);
  const context = dataBoard.recent ? list : dataBoard.allPeriods;
  main.innerHTML = `<div class="explorer">${boardToolbar()}
    ${explorerHeader(menu().time)}
    <section class="data-panel year-activity">
      <div class="year-heading"><h2>${dataBoard.recent ? monthLabel() : data.Year} · ${t('每月对局', 'Monthly activity')}</h2>
        <div class="chronicle-links">${analysisLink('time', analysisTabs().time)}${dataBoard.filtered ? '' : chronicleLink(month)}<button class="reset" data-month="-1" aria-pressed="${boardFilters.period === 'year'}">${t('全年', 'All months')}</button></div></div>
      ${activityPlot(values(context, 12, monthOf))}
    </section>
    <div class="scope"><h2>${scope}</h2><p>${days(list).length} ${t('个活跃日', 'active days')}${rateLine(list)}</p>
      ${list.length ? dataLink('data-history') : ''}</div>
    <div class="data-pair">
      <section class="data-panel"><h2>${t('开局时段', 'Match starts')}</h2>
        <p>${t('高峰时段', 'Peak hours')}　<b>${hourBand(hours.indexOf(Math.max(...hours)))}</b></p>${activityPlot(hours, false)}</section>
      <section class="data-panel"><div class="year-heading"><h2>${t('最忙的日子', 'Busiest days')}</h2></div>
        ${top
          .map(
            (
              [d, n],
              i,
            ) => `<button class="day" data-day="${d}"><span class="order">${pad(i + 1)}</span>${date(d)}
          <span class="meter"><i style="width:${(100 * n) / top[0][1]}%"></i></span><strong>${count(n)}</strong>${nextArrow}</button>`,
          )
          .join('')}</section>
    </div>
    <section class="data-panel calendar-panel"><div class="year-heading"><h2>${data.Year} · ${t('活跃日历', 'Activity calendar')}</h2>
      <small>${counts.size} ${t('天', 'days')}</small></div>${activityCalendar(counts)}</section></div>`;
}

main.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { order, moreRows, band, history } = button.dataset;
  if (order) {
    ascending = rankSort === order && !ascending;
    rankSort = order;
    results();
  } else if (moreRows === 'rank') {
    rankLimit += pageSize;
    results(false);
    main
      .querySelector(`#results .board-rank:nth-child(${rankLimit - pageSize + 1}) .rank`)
      ?.focus({ preventScroll: true });
  } else if (band !== undefined) boardDetail('band', Number(band));
  else if (history !== undefined) boardDetail('history', null, dataBoard.rows, dataBoard.filtered ? monthLabel() : undefined);
});
