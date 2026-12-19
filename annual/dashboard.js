// My data owns its selection. The story, collections and cover always use the full report.
let boardFilters = defaultBoardFilters();
let dataBoard, boardMetric, boardOrder = 'new', boardLimit = 5;

const boardPeriodLabel = period => {
  const recent = boardRecent(period);
  if (recent) return t(`最近 ${recent} 场`, `Last ${recent}`);
  return months()[boardMonth(period)] || t('全年', 'Full year');
};
const boardMetricNames = () => ({
  matches: t('场次', 'Games'), rate: winLabel(), kda: 'KDA', placement: t('平均名次', 'Avg. place'),
  time: t('游戏时长', 'Play time'),
});
const boardFilterIcon = () => glyph('M3 5h18l-7 8v6l-4 2v-8z');

function boardSelect(field, title, mark, options) {
  const value = boardFilters[field];
  const active = value !== defaultBoardFilters()[field];
  return `<label class="board-select${active ? ' active' : ''}">${mark}
    <select data-board-field="${field}" aria-label="${title}">${options.map(([id, name]) =>
      `<option value="${escapeText(id)}" ${id === value ? 'selected' : ''}>${name}</option>`).join('')}</select>
    ${glyph('M6 9l6 6 6-6')}</label>`;
}

function boardQueueOptions() {
  const queues = new Map(games.map(g => [boardQueue(g), queueOf(g)]));
  const options = [['all', t('全部队列', 'All queues')]];
  for (const mode of modeList) {
    const group = [...queues].filter(([, q]) => q.Mode === mode.Key);
    if (combined && group.length > 1) options.push(['m-' + mode.Key, escapeText(modeName(mode))]);
    for (const [id, q] of group) options.push([id, escapeText(modeName(q))]);
  }
  return options;
}

const boardModeName = () => boardFilters.queue === 'all' ? modeName() :
  boardQueueOptions().find(([v]) => v === boardFilters.queue)?.[1] || modeName();

function boardToolbar() {
  const periods = ['year', ...[20, 50, 100].filter(n => n < games.length).map(n => 'last-' + n),
    ...months().map((_, i) => 'month-' + i)];
  const champions = [[0, t('全部英雄', 'All champions')], ...ranks.c.map(([id]) => [id, label('c', id)])];
  const outcomes = historyFilters(games).map(([v, name]) => [v, v === 'all' ? t('全部结果', 'All results') : name]);
  const extra = ['i', 'a'].filter(key => boardFilters[key]).map(key => {
    const id = boardFilters[key];
    return `<button data-board-pick="${key}" data-id="0" aria-label="${t('移除', 'Remove')} ${label(key, id)}">
      ${image(key, id)}${label(key, id)}${glyph('M6 6l12 12M18 6L6 18')}</button>`;
  }).join('');
  return `<div class="board-toolbar" role="group" aria-label="${t('筛选对局', 'Match filters')}">
    ${boardSelect('period', t('时间范围', 'Period'), icon('calendar'), periods.map(v => [v, boardPeriodLabel(v)]))}
    ${severalQueues ? boardSelect('queue', t('队列', 'Queue'), icon('blades'), boardQueueOptions()) : ''}
    ${boardSelect('c', menu().c, icon('helmet'), champions)}
    ${outcomes.length > 2 ? boardSelect('result', t('胜负', 'Outcome'), icon('gem'), outcomes) : ''}
    <div class="board-actions">
      ${dataBoard.filtered && dataBoard.rows.length ? dataLink('data-history', count(dataBoard.rows.length)) : ''}
      <button data-board-reset ${dataBoard.filtered ? '' : 'disabled'}>${glyph('M3 12a9 9 0 1 1 2.64 6.36M3 4v8h8')}${t('重置', 'Reset')}</button>
    </div>
    ${extra ? `<div class="board-pins">${extra}</div>` : ''}
  </div>`;
}

function boardPickButton(key, id) {
  const active = boardFilters[key] === id;
  const title = (active ? t('移除筛选', 'Clear filter') : t('筛选对局', 'Filter games')) + ' · ' + label(key, id);
  return `<button class="board-filter-pick" data-board-pick="${key}" data-id="${active ? 0 : id}"
    aria-pressed="${active}" aria-label="${title}" title="${title}">${boardFilterIcon()}</button>`;
}

function boardRing(sample) {
  const { wins, losses, matches, placement, rated } = sample;
  const usePlace = sample.arena && !rated.length && placement !== null;
  const title = usePlace ? boardMetricNames().placement : winLabel();
  const value = usePlace ? placement.toFixed(1) : rate(sample.rows);
  const arc = (n, start, color) => n ? `<circle cx="90" cy="90" r="73" pathLength="100" stroke="var(--${color})"
    stroke-width="9" stroke-dasharray="${n * 100 / matches} 100" stroke-dashoffset="${-start * 100 / matches}" transform="rotate(-90 90 90)"/>` : '';
  return `<button class="board-ring" data-board-stat="${usePlace ? 'placement' : 'rate'}" ${value === '—' ? 'disabled' : ''}>
    <svg viewBox="0 0 180 180" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="90" cy="90" r="84" opacity=".48"/>
      <circle cx="90" cy="90" r="81" pathLength="120" stroke-dasharray=".22 .78" stroke-width="3" opacity=".65"/>
      <circle cx="90" cy="90" r="73" stroke-width="9" stroke="var(--line)"/>
      ${arc(wins, 0, 'win')}${arc(losses, wins, 'loss')}
      <circle cx="90" cy="90" r="64" opacity=".32"/>
      <path d="M90 0l4 6-4 6-4-6zM90 168l4 6-4 6-4-6z" fill="currentColor" stroke="none"/>
    </svg>
    <strong>${value}</strong><span>${title}</span>
  </button>`;
}

function boardHeader() {
  const { rows, sample, champions } = dataBoard;
  const { matches, wins, losses, unknown, timed, placed, rated, scored } = sample;
  const names = boardMetricNames();
  const seconds = sum(timed, 'seconds');
  const metrics = [];
  if (scored.length) metrics.push(['kda', 'KDA', kda(scored)]);
  if (timed.length) metrics.push(['time', names.time, seconds < 3600 ? duration(seconds) : (seconds / 3600).toFixed(1) + ' h']);
  if (sample.arena && placed.length && rated.length) metrics.push(['placement', names.placement, sample.placement.toFixed(1)]);
  if (metrics.length < 3 && (champions.length > 1 || !boardFilters.c)) metrics.push(['c', t('使用英雄', 'Champions'), fmt(champions.length)]);
  metrics.push(['timePage', t('活跃天数', 'Active days'), fmt(days(rows).length)]);
  if (metrics.length < 4) {
    const key = rows.some(g => g.a.length) ? 'a' : 'i';
    const n = group(rows, key).length;
    if (n) metrics.push([key, menu()[key], fmt(n)]);
  }
  const stat = ([key, title, number]) => {
    const attr = key === 'timePage' ? 'data-page="time"' : ['c','i','a'].includes(key) ? `data-page="${key}"` : `data-board-stat="${key}"`;
    return `<div><dt><button ${attr}>${title}</button></dt><dd>${number}</dd></div>`;
  };
  const result = (key, n, name) => `<button data-board-result="${key}" ${n ? '' : 'disabled'}>${fmt(n)} ${name}</button>`;
  const hero = champions[0];
  return `<section class="explorer-head board-head" ${coverImage(coverArt(hero?.id))}>
    ${boardRing(sample)}
    <div class="board-summary">
      <div class="year-kicker">${data.Year}　/　${boardModeName()}　·　${reportLabel()}</div>
      <div class="board-totals"><h1><button data-history><span>${fmt(matches)}</span> <small>${t('场对局', matches === 1 ? 'match' : 'matches')}</small></button></h1>
        <div class="board-result">
          ${rated.length ? result('win', wins, t('胜', 'W')) + result('loss', losses, t('负', 'L')) : ''}
          ${unknown && (rated.length || !sample.arena || !placed.length) ? result('unknown', unknown, t('未知', 'unknown')) : ''}
          ${sample.arena && !rated.length && placed.length ? `<button data-board-stat="placement">${t('最佳名次', 'Best place')} #${Math.min(...placed.map(g => g.s.placement))}</button>` : ''}
        </div>
      </div>
      <dl class="metrics">${metrics.map(stat).join('')}</dl>
    </div>
    ${hero ? `<button class="board-hero" data-key="c" data-id="${hero.id}">${label('c',hero.id)} · ${count(hero.matches)} ${nextArrow}</button>` : ''}
  </section>`;
}

function boardLeaders() {
  const { rows, champions } = dataBoard;
  const key = champions.length > 1 ? 'c' :
    ['i', 'a'].find(k => !boardFilters[k] && rows.some(g => g[k].length)) || 'c';
  const picks = pickRows(key, rows).slice(0, 5);
  const title = { c: t('常用英雄', 'Most played'), i: t('常用装备', 'Top items'), a: t('常用强化符文', 'Top augments') }[key];
  return `<section class="data-panel board-leaders">
    <div class="year-heading"><h2>${title}</h2>${dataLink(`data-page="${key}"`)}</div>
    <div class="leaders">${picks.map(r => {
      const title = t('筛选对局', 'Filter games') + ' · ' + label(key, r.id);
      const attr = boardFilters[key] === r.id ? `data-key="${key}"` : `data-board-pick="${key}" title="${title}"`;
      return `<button class="rank" ${attr} data-id="${r.id}">
        <span class="order">${pad(r.index + 1)}</span>${image(key, r.id)}
        <span class="leader-name">${label(key, r.id)}<span class="meter"><i style="width:${r.matches * 100 / picks[0].matches}%"></i></span></span>
        <strong>${count(r.matches)}</strong><small>${winLabel()} ${shortRate(r)}</small></button>`;
    }).join('')}</div>
  </section>`;
}

function boardBinName(bin) {
  if (bin.month != null) return months()[bin.month];
  const span = bin.from === bin.to ? String(bin.from) : bin.from + '–' + bin.to;
  return dataBoard.recent ? '#' + span : span + t('日', '');
}

function boardBinReadout(bin) {
  const name = boardBinName(bin);
  if (!bin.matches) return name + ' · ' + count(0);
  const items = [name, count(bin.matches)];
  if (boardMetric !== 'matches') {
    const n = boardEvidence(bin, boardMetric).length;
    const value = bin[boardMetric];
    const formatted = value == null ? '—' : boardMetric === 'rate' ? rate(bin.rows) : value.toFixed(2);
    items.push(boardMetricNames()[boardMetric] + ' ' + formatted);
    if (n && n !== bin.matches) items[1] = count(n);
  } else if (bin.rated.length) {
    items.push(resultText(bin.wins, bin.losses));
  }
  return items.join('　·　');
}

function boardTrend() {
  const { buckets, sample, month, recent } = dataBoard;
  const keys = ['matches', 'rate', 'kda', 'placement'].filter(k => sample[k] != null && (k !== 'placement' || sample.arena));
  if (!keys.includes(boardMetric)) boardMetric = (recent && keys[1]) || 'matches';
  const { paths, points, peak, step } = boardSeries(buckets, boardMetric);
  const names = boardMetricNames();
  const heading = month >= 0 ? months()[month] + t('走势', ' trend') : recent ? t('近期走势', 'Recent form') : t('月度走势', 'Monthly trend');
  const controls = keys.map(k => `<button data-board-metric="${k}" aria-pressed="${k === boardMetric}">${names[k]}</button>`).join('');
  const scale = Array.from({length: 5}, (_, i) =>
    `<span style="bottom:${i * 25}%"><i>${fmt(i * step)}${boardMetric === 'rate' ? '%' : ''}</i></span>`).join('');
  const trace = paths.map(path => {
    const line = 'M' + path.map(p => p.x + ' ' + p.y).join('L');
    return `<path d="${line}V100H${path[0].x}Z" fill="url(#board-fill)"/>
      <path d="${line}" fill="none" stroke="currentColor" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  }).join('');
  return `<div class="year-heading"><h2>${heading}</h2><div class="board-switch">${controls}</div></div>
    <output class="board-readout">${boardBinReadout(buckets[peak])}</output>
    <div class="board-plot" data-bins="${buckets.length}" data-peak="${peak}">
      <div class="scale" aria-hidden="true">${scale}</div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="board-fill" x1="0" x2="0" y1="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity=".03"/>
        </linearGradient></defs>
        ${trace}
      </svg>
      ${buckets.map((bin, i) => {
        const point = points[i];
        const description = boardBinReadout(bin);
        return `<button data-board-bin="${i}" aria-label="${description}" ${bin.month == null && !point ? 'disabled' : ''}
          class="${i === peak ? 'peak' : ''}">
          ${point ? `<i style="top:${point.y}%"></i>` : ''}<span>${boardBinName(bin)}</span>
        </button>`;
      }).join('')}
    </div>`;
}

function trackBoardTrend() {
  const { buckets } = dataBoard;
  const plot = main.querySelector('.board-plot');
  const readout = main.querySelector('.board-readout');
  const preview = (e) => {
    const i = e.target.closest('[data-board-bin]')?.dataset.boardBin ?? plot.dataset.peak;
    readout.textContent = boardBinReadout(buckets[i]);
  };
  for (const event of ['pointerover', 'focusin']) plot.addEventListener(event, preview);
  for (const event of ['pointerleave', 'focusout']) plot.addEventListener(event, () => {
    readout.textContent = boardBinReadout(buckets[plot.dataset.peak]);
  });
}

function boardLog(start = 0) {
  if (!start) dataBoard.sorted = boardSorted(dataBoard.rows, boardOrder);
  const rows = dataBoard.sorted;
  const cards = rows.slice(start, boardLimit).map((g, index) => {
    const title = analysisTitle() + ' · ' + label('c', g.c) + ' · ' + date(g.date) + ' ' + clock(g);
    return matchRow(g, `<button data-board-match="${start + index}" aria-haspopup="dialog"
      title="${title}" aria-label="${title}">${analysisMark()}</button>`);
  });
  return cards.join('') + moreRows('board', boardLimit, rows.length);
}

function dataOverview() {
  const { rows, filtered } = dataBoard;
  dataBoard.sample = boardSample(rows);
  dataBoard.buckets = boardBuckets(dataBoard, data.Year);
  dataBoard.champions = pickRows('c', rows);
  const sorts = { new: t('最近优先', 'Newest'), old: t('最早优先', 'Oldest'), damage: t('伤害最高', 'Most damage'),
    kills: t('击杀最多', 'Most kills'), assists: t('助攻最多', 'Most assists'), seconds: t('时长最长', 'Longest') };
  const supported = Object.keys(sorts).filter(key => ['new','old'].includes(key) || rows.some(g => g.s?.[key] != null));
  if (!supported.includes(boardOrder)) boardOrder = 'new';
  main.innerHTML = `<div class="explorer dashboard">
    ${boardToolbar()}${boardHeader()}
    <div class="data-pair board-panels">
      <section class="data-panel board-trend">${boardTrend()}</section>
      ${boardLeaders()}
    </div>
    ${analysisPreview(rows)}
    <section class="recent">
      <div class="year-heading"><h2>${t('对局记录', 'Match history')}</h2>
        <div class="chronicle-links">
          <select data-board-sort aria-label="${t('排序', 'Sort matches')}">${supported.map(k =>
            `<option value="${k}" ${k === boardOrder ? 'selected' : ''}>${sorts[k]}</option>`).join('')}</select>
          ${filtered ? '' : galleryLink()}${dataLink('data-history', count(rows.length))}
        </div></div>
      <div class="board-log">${boardLog()}</div>
    </section>
    ${filtered ? '' : `<div class="chronicle-links board-annual">${vaultLink()}${compareLink()}</div>`}
  </div>`;
  trackBoardTrend();
}

function renderDashboard() {
  dataBoard = boardSelection(games, boardFilters);
  month = dataBoard.month;
  if (!dataBoard.rows.length) {
    main.innerHTML = `<div class="explorer">${boardToolbar()}
      <div class="board-empty" role="status">${boardFilterIcon()}
        <h1>${t('没有符合条件的对局', 'No matching games')}</h1>
        <button data-board-reset>${t('清除全部筛选', 'Clear all filters')}</button>
      </div></div>`;
  } else if (page === 'home') dataOverview();
  else if (page === 'time') activity();
  else ranking();
}

function boardDetail(key, id, scope = dataBoard.rows, title) {
  detail(key, id, scope, title);
  trail[0].fromData = true;
}

function selectBoardPeriod(index) {
  boardMetric = null;
  boardFilters.period = index < 0 ? 'year' : 'month-' + index;
  boardLimit = 5;
}

function applyBoardFilters(field = 'period', scroll = false) {
  resetRanking();
  boardLimit = 5;
  render(false);
  main.querySelector(`[data-board-field="${field}"]`)?.focus({ preventScroll: true });
  if (scroll) window.scrollTo(0, 0);
}

main.addEventListener('change', event => {
  const { boardField, boardSort } = event.target.dataset;
  if (boardField) {
    if (boardField === 'period') boardMetric = null;
    boardFilters[boardField] = boardField === 'c' ? Number(event.target.value) : event.target.value;
    applyBoardFilters(boardField);
  } else if (boardSort !== undefined) {
    boardOrder = event.target.value;
    boardLimit = 5;
    main.querySelector('.board-log').innerHTML = boardLog();
  }
});

main.addEventListener('click', event => {
  const b = event.target.closest('button');
  if (!b) return;
  const { boardBin, boardMetric: metric, boardReset, boardPick, id, moreRows, boardStat, boardResult } = b.dataset;
  if (boardReset !== undefined) {
    boardFilters = defaultBoardFilters();
    boardMetric = null;
    applyBoardFilters();
  } else if (boardPick) {
    boardFilters[boardPick] = Number(id);
    applyBoardFilters(boardPick === 'c' ? 'c' : 'period', true);
  } else if (boardResult) {
    boardDetail('history', null, filterMatches(dataBoard.rows, boardResult), monthLabel() + ' · ' + b.textContent);
  } else if (boardStat) {
    boardDetail('history', null, boardEvidence(dataBoard.sample, boardStat), boardMetricNames()[boardStat]);
  } else if (metric) {
    boardMetric = metric;
    main.querySelector('.board-trend').innerHTML = boardTrend();
    trackBoardTrend();
    main.querySelector(`[data-board-metric="${metric}"]`).focus({ preventScroll: true });
  } else if (boardBin !== undefined) {
    const bin = dataBoard.buckets[boardBin];
    if (bin.month != null) {
      selectBoardPeriod(bin.month);
      applyBoardFilters('period', true);
    } else {
      const title = monthLabel() + ' · ' + boardBinName(bin) + ' · ' + boardMetricNames()[boardMetric];
      boardDetail('history', null, boardEvidence(bin, boardMetric), title);
    }
  } else if (b.dataset.boardMatch !== undefined) {
    openAnalysis('curve', [dataBoard.sorted[Number(b.dataset.boardMatch)]]);
  } else if (moreRows === 'board') {
    const start = boardLimit;
    boardLimit += pageSize;
    const log = main.querySelector('.board-log');
    b.remove();
    log.insertAdjacentHTML('beforeend', boardLog(start));
    log.querySelector(`.record:nth-child(${start + 1}) button`)?.focus({ preventScroll: true });
  }
});
