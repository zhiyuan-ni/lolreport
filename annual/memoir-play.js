// Each line keeps the exact champion games that supplied its value.
function memoirBreakdown(rows, byMode) {
  return buckets(rows, byMode ? (g) => queueOf(g).Mode : (g) => g.q).map((list) => {
    const queue = queueOf(list[0]);
    const mode = queue.Mode;
    const group = byMode ? modeList.find((m) => m.Key === mode) : queue;
    const results = list.filter((g) => g.s?.won === 0 || g.s?.won === 1);
    const wins = sum(results, 'won');
    const placements = mode === 'arena' ? memoirPlacements(list) : [];
    const best = placements[0]?.[0].s.placement;
    const parts = [];
    if (best) parts.push(t(`最佳第 ${best} 名`, `Best ${ordinal(best)}`));
    if (results.length) parts.push(resultText(wins, results.length - wins), rate(results));
    const ratio = kdaRatio(list);
    if (ratio !== null) parts.push('KDA ' + ratio.toFixed(2));
    return {
      label: escapeText(modeName(group || queue)), value: count(list.length), detail: parts.join(' · '),
      mode, best, wins, known: results.length, rows: list,
    };
  });
}

function memoirPlacements(rows) {
  return buckets(rows.filter((g) => Number.isInteger(g.s?.placement) && g.s.placement > 0),
    (g) => g.s.placement).sort((a, b) => a[0].s.placement - b[0].s.placement);
}

function memoirForm(rows) {
  // Use the same result windows as the Ranked chapter. Show the tape oldest first.
  const known = rows.filter((g) => g.s?.won === 0 || g.s?.won === 1);
  const windows = [known.slice(0, 20)];
  if (known.length >= 25) windows.push(known.slice(20, 40));
  return windows.filter((list) => list.length).map((list, i) => {
    const wins = sum(list, 'won');
    return {
      label: i ? t('此前战绩', 'Previous results') : t('最近战绩', 'Recent results'),
      value: rate(list), detail: resultText(wins, list.length - wins), rows: list,
      tape: list.map((g) => g.s.won).reverse(),
    };
  });
}

function memoirPace(rows, mode) {
  const metrics = { ...labMetrics(), kills: t('分均击杀', 'Kills/min') };
  const keys = {
    aram: ['assists', 'damage', 'taken'], clash: ['assists', 'taken', 'damage'],
    urf: ['kills', 'damage', 'assists'], brawl: ['damage', 'kills', 'taken'],
    bots: ['kills', 'assists', 'damage'],
  }[mode] || ['damage', 'assists', 'gold'];
  return keys.flatMap((key) => {
    const pool = rows.filter((g) => labPerMinute(g, key) !== null);
    if (!pool.length) return [];
    const pace = sum(pool, key) * 60 / sum(pool, 'seconds');
    return [{
      label: metrics[key], value: labNumber(pace, key === 'kills' ? 'assists' : key),
      key, rows: pool, detail: count(pool.length),
    }];
  });
}

function memoirPlay({ rows }) {
  if (!rows.length) return [];
  const sections = [];
  const add = (id, title, entries) => {
    if (entries.length) sections.push({ id, title, entries });
  };
  if (combined) {
    const modes = memoirBreakdown(rows, true);
    add('modes', t('参战模式', 'Where you played'), modes);
    if (modes.length > 1) return sections;
  }
  const mode = queueOf(rows[0]).Mode;
  if (mode === 'arena') {
    add('placements', t('擂台名次', 'Arena finishes'), memoirPlacements(rows).map((list) => ({
      label: outcome(list[0]), value: count(list.length), rows: list,
    })));
  }
  if (mode === 'ranked') add('ranked', t('排位走势', 'Ranked form'), memoirForm(rows));
  if (['bots', 'classic', 'other'].includes(mode)) {
    add('queues', t('对局类型', 'Queues played'), memoirBreakdown(rows, false));
  }

  // The global lab can be scoped to Mayhem. Rebuild only this champion's hands
  // so an Arena-only pick in a combined report retains its own augments.
  const index = labIndex(rows, data.Lab || { Tags: {}, CoreItems: [] }, data.Collection.Tiers);
  const pick = (kind, ids, matches) => ({
    label: ids.map((id) => label(kind, id)).join(' × '), value: count(matches.length), kind, ids, rows: matches,
  });
  // One appearance gets its full inventory instead of every permutation of the same hand.
  const solo = rows.length === 1;
  const limit = solo ? Infinity : 3;
  const combos = (key) => labRanking(index.entries(key), null, 'count').slice(0, limit)
    .map((r) => pick(r.kind, r.ids, r.rows));
  if (mode === 'mayhem' || mode === 'arena') {
    add('augments', t('强化符文', 'Augments'), combos('single'));
    if (!solo) add('pairs', t('符文组合', 'Augment pairs'), combos('pair'));
  }
  const core = !solo && rows.some((g) => index.facts.get(g).items.length);
  const items = (g) => core ? index.facts.get(g).items : g.i;
  const singles = group(rows.map((g) => ({ i: items(g) })), 'i').slice(0, limit)
    .map(([id]) => pick('i', [id], rows.filter((g) => items(g).includes(id))));
  if (!['mayhem', 'arena'].includes(mode) || sections.every((s) => s.id === 'modes')) {
    add('pace', t('战斗节奏', 'Combat pace'), memoirPace(rows, mode));
  }
  add('items', core ? t('核心装备', 'Core items') : t('装备', 'Items'), singles);
  if (!solo) add('builds', t('出装搭配', 'Item pairs'), combos('build'));
  if (!sections.length) add('queues', t('对局类型', 'Queues played'), memoirBreakdown(rows, false));
  return sections;
}

function memoirModeDial(entries) {
  const total = entries.reduce((n, entry) => n + entry.rows.length, 0);
  let start = 0;
  const arcs = entries.map(({ rows, mode }) => {
    const arc = rows.length * 100 / total;
    const stroke = `<circle r="46" pathLength="100" stroke="${themeFor(mode).accent}"
      stroke-dasharray="${arc} 100" stroke-dashoffset="${-start}"/>`;
    start += arc;
    return stroke;
  });
  return `<div class="memoir-dial" aria-hidden="true">
    <svg viewBox="-60 -60 120 120" fill="none">
      <circle r="58" stroke="currentColor" stroke-width=".25"/>
      <circle r="55" pathLength="120" stroke="currentColor" stroke-width="2.6" stroke-dasharray=".1 .9"/>
      <g transform="rotate(-90)" stroke-width="8">${arcs.join('')}</g>
      <circle r="38" stroke="currentColor" stroke-width=".3"/>
    </svg>
    <b>${fmt(total)}</b><span>${t('出场', 'Matches')}</span>
  </div>`;
}

function memoirPlayMarkup(facts, link) {
  const sections = memoirPlay(facts);
  const comparison = sections[0]?.id === 'modes' && sections[0].entries.length > 1;
  const content = sections.map(({ title, entries }) => {
    const lines = entries.map((entry) => {
      const { ids, kind, rows, key, mode, tape, detail } = entry;
      const icons = ids?.filter((item) => data.Catalog[kind + item]?.[2]).map((item) => image(kind, item)).join('');
      const mark = mode ? `<i style="--swatch:${themeFor(mode).accent}"></i>` : '';
      const trail = tape ? `<span class="memoir-form" aria-hidden="true">${tape
        .map((v) => `<i data-win="${v}"></i>`).join('')}</span>` : '';
      const share = comparison ? `<small>${modeShare(rows.length, facts.rows.length)}</small>` : '';
      const value = kind && facts.rows.length === 1 ? '' : `<strong>${entry.value}${share}</strong>`;
      return `<button ${link(rows, key)}>
        ${mark}${icons ? `<span class="memoir-gear">${icons}</span>` : ''}
        <span class="memoir-choice">${entry.label}${detail ? `<small>${detail}</small>` : ''}${trail}</span>
        ${value}${nextArrow}
      </button>`;
    }).join('');
    return `<section class="memoir-breakdown"><h3>${title}</h3>${lines}</section>`;
  }).join('');
  return `<div class="memoir-play${comparison ? ' memoir-compare' : ''}">
    ${comparison ? memoirModeDial(sections[0].entries) : ''}${content}
  </div>`;
}
