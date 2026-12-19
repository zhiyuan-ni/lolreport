function analysisFormat(key, value, delta = false) {
  if (value == null) return '—';
  const percent = key === 'won' || key === 'spread';
  const digits = percent ? 1 : ['placement', 'kda', 'assists', 'kills'].includes(key) ? 2 : 0;
  const n = Number(value.toFixed(digits)) || 0;
  const unit = !percent ? '' : delta ? t(' 个百分点', ' pp') : '%';
  return (delta && n > 0 ? '+' : '') + n.toLocaleString('en-US', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }) + unit;
}

function analysisSelect(key, label, pairs, selected) {
  return `<label class="analysis-field"><select data-analysis-field="${key}" aria-label="${label}">
    ${pairs.map(([value, name]) =>
      `<option value="${value}" ${selected === value ? 'selected' : ''}>${name}</option>`).join('')}
  </select>${glyph('M6 9l6 6 6-6')}</label>`;
}

const analysisMetric = (keys, current) => analysisSelect('key', t('表现指标', 'Metric'),
  keys.map((key) => [key, analysisLabel(key)]), current);
const analysisDate = (rows) => rows[0].date === rows.at(-1).date ? date(rows[0].date)
  : date(rows.at(-1).date) + ' – ' + date(rows[0].date);
function analysisDirection(key, delta) {
  if (delta == null || key === 'taken' || key === 'variety') return '';
  const difference = key === 'placement' ? -delta : delta;
  return difference > 0 ? 'gain' : difference < 0 ? 'drop' : '';
}

const analysisScale = (key, peak) => {
  if (key === 'won') return 100;
  if (key === 'variety' || key === 'matches') return Math.max(4, Math.ceil(peak / 4) * 4);
  const step = Math.pow(10, Math.floor(Math.log10(peak || 1)) - 1);
  return Math.ceil((peak || 1) / (4 * step)) * 4 * step;
};
const analysisX = (i, n) => n === 1 ? 50 : i * 100 / (n - 1);

function analysisPath(points, max) {
  if (points.length === 1) return `M0 ${300 - points[0] * 300 / max}H1000`;
  return points.map((v, i) => (i ? 'L' : 'M') + (analysisX(i, points.length) * 10).toFixed(2) +
    ' ' + (300 - v * 300 / max).toFixed(2)).join('');
}

function analysisPreview(scope = games) {
  const key = analysisKeys(scope)[0];
  const series = analysisSeries(scope, key);
  const max = analysisScale(key, series.points[series.high]);
  return `<button class="analysis-preview" data-analysis="curve" aria-haspopup="dialog" aria-controls="analysis">
    <span>${analysisMark()}<b>${analysisTitle()}</b></span>
    <svg viewBox="0 0 1000 300" preserveAspectRatio="none" fill="none" aria-hidden="true" ${series.points.length === 1 ? 'hidden' : ''}>
      <path d="${analysisPath(series.points, max)}" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="1.6"/>
    </svg>
    <span><small>${t(`近 ${series.size} 场`, `Last ${series.size}`)} · ${analysisLabel(key)}</small>
    <b>${analysisFormat(key, series.points.at(-1))}</b>${nextArrow}</span>
  </button>`;
}

function analysisSingle(g) {
  const values = Object.keys(analysisLabels()).flatMap((key) => {
    if (!analysisEligible(g, key) || key === 'won' || key === 'placement') return [];
    return [[analysisLabel(key), analysisFormat(key, analysisSample([g], key).value)]];
  });
  const result = [outcome(g), score(g), g.s?.seconds && duration(g.s.seconds)].filter(Boolean);
  const items = ['i', 'a'].flatMap((k) => g[k].map((id) =>
    `<span title="${label(k, id)}">${image(k, id)}</span>`));
  return `<div class="analysis-single">
    <small>${escapeText(modeName(queueOf(g)))}　·　${date(g.date)}　${clock(g)}</small>
    <h2>${memoirName(g.c)}</h2>
    <b>${result.join('　·　')}</b>
    <dl>${values.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <div>${items.join('')}</div>
  </div>`;
}

function analysisCurve(state) {
  const scope = state.scope || games;
  const champions = pickRows('c', scope);
  const hero = champions.find((h) => h.id === state.champion);
  const pool = hero?.list || scope;
  const keys = analysisKeys(pool);
  if (!keys.includes(state.key)) state.key = keys[0];
  const series = analysisSeries(pool, state.key, state.size);
  const { key, rows, points, size, sizes, high, low } = series;
  const last = points.length - 1;
  const limit = analysisScale(key, points[high]);
  Object.assign(state, { series, limit, index: last, size });
  const heroes = champions.length < 2 ? '' : analysisSelect('champion', menu().c, [
    [0, t('全部英雄', 'All champions')], ...champions.map(({ id, matches: n }) => [id, memoirName(id) + ' · ' + fmt(n)]),
  ], state.champion);
  if (rows.length === 1) return `<div class="analysis-toolbar">${analysisMetric(keys, key)}${heroes}</div>${analysisSingle(rows[0])}`;
  const scale = Array.from({ length: 5 }, (_, i) => {
    const number = Number((limit * i / 4).toPrecision(4));
    return `<span style="bottom:${i * 25}%"><i>${fmt(number)}${key === 'won' ? '%' : ''}</i></span>`;
  }).join('');
  const path = analysisPath(points, limit);
  const dates = [0, .25, .5, .75, 1].map((x) => rows[last - Math.round(x * last)].date);
  const labels = dates[0] === dates[4] ? `<span>${date(dates[0])}</span>`
    : dates.map((d, i) => `<span>${i && i !== 4 && (dates[i - 1] === d || d === dates[4]) ? '' : date(d)}</span>`).join('');
  const annual = key === 'variety' ? '' : `<span class="analysis-average" style="bottom:${100 * series.value / limit}%"></span>`;
  const jumps = [[low, t('最低', 'Low')], [high, t('最高', 'High')], [last, t('最近', 'Latest')]];
  const constant = points[low] === points[high];
  return `<div class="analysis-toolbar">
      <div class="analysis-filters">${analysisMetric(keys, key)}${heroes}</div>
      <div class="analysis-sizes">${sizes.map((n) => `<button data-analysis-size="${n}" aria-pressed="${n === size}">${count(n)}</button>`).join('')}</div>
    </div>
    <div class="analysis-highlight"><div><small>${t(`滚动 ${size} 场`, `Rolling ${size}`)} · ${analysisLabel(key)}</small>
      <strong data-analysis-value></strong></div>
      <div class="analysis-reference">${annual ? `<button data-analysis-show="annual">${analysisRange(scope)} · ${count(rows.length)} <b>${analysisFormat(key, series.value)}</b></button>` : ''}
        <span data-analysis-date></span></div></div>
    <div class="analysis-chart">
      ${scale}${annual}
      <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" ${last ? '' : 'hidden'}>
        <defs><linearGradient id="analysis-fill" x2="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".36"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/>
        </linearGradient></defs>
        <path d="${path}L1000 300H0Z" fill="url(#analysis-fill)"/>
        <path d="${path}" class="analysis-trace" vector-effect="non-scaling-stroke" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>
      <span class="analysis-pointer"></span><span class="analysis-dot"></span>
      <input type="range" min="0" max="${last}" step="1" value="${last}" ${!last ? 'disabled' : ''}
        aria-label="${t('选择对局区间', 'Match window')}" data-analysis-range>
      <div class="analysis-dates">${labels}</div>
    </div>
    <div class="analysis-jumps">
      <button data-analysis-step="-1" aria-label="${t('前一场', 'Earlier')}">${prevArrow}</button>
      ${jumps.slice(constant ? 2 : 0).map(([index, label]) =>
        `<button data-analysis-jump="${index}"><small>${label}</small><b>${analysisFormat(key, points[index])}</b></button>`).join('')}
      <button data-analysis-step="1" aria-label="${t('后一场', 'Later')}">${nextArrow}</button>
    </div>`;
}

function analysisTime(state) {
  const keys = analysisKeys(state.scope, 'matches');
  if (!keys.includes(state.key)) state.key = keys[0];
  const { key, weekdays } = state;
  const periods = analysisPeriods(state.scope, key, weekdays);
  state.periods = periods;
  state.index = periods.reduce((best, row, i) => row.rows.length > periods[best].rows.length ? i : best, 0);
  const max = analysisScale(key, Math.max(...periods.map((row) => row.value || 0)));
  const peak = Math.max(...periods.map((v) => v.rows.length));
  return `<div class="analysis-toolbar">${analysisMetric(keys, key)}
    <div class="analysis-sizes">${[t('时段', 'Time of day'), t('星期', 'Weekday')].map((title, i) =>
      `<button data-analysis-period="${i}" aria-pressed="${!!i === weekdays}">${title}</button>`).join('')}</div></div>
    <div class="analysis-highlight"><div><small data-analysis-period-label></small><strong data-analysis-value></strong></div>
      <div class="analysis-reference"><b>${weekdays ? t('每周', 'Weekly') : t('柏林时间', 'Berlin time')}</b>
        <span>${t('最多', 'Most games')} · ${count(peak)}</span></div></div>
    <div class="analysis-bars">${periods.map((p, i) => `<button data-analysis-row="${i}" ${p.rows.length ? '' : 'disabled'}
      ${p.rows.length < 5 && key !== 'matches' ? 'data-small-sample' : ''}>
      <span><i style="height:${100 * (p.value || 0) / max}%"><b>${analysisFormat(key, p.value)}</b></i></span>
      <strong>${p.label}</strong><small>${count(p.rows.length)}</small>
    </button>`).join('')}</div>`;
}

function analysisChampionTable(state) {
  const keys = analysisKeys(state.scope, 'matches').filter((k) => k !== 'won');
  if (!keys.includes(state.key)) state.key = keys.includes('damage') ? 'damage' : keys[0];
  const { key, order } = state;
  const list = analysisHeroes(key, 1, order, state.scope);
  const max = Math.max(...list.map((r) => r.rows.length));
  const limits = [1, 5, 10, 20, 50].filter((n) => n <= max);
  if (!limits.includes(state.minimum)) state.minimum = 1;
  const heroes = list.filter((r) => r.rows.length >= state.minimum);
  state.heroes = heroes;
  state.index = 0;
  const measured = key !== 'matches';
  const ceiling = Math.max(1, ...heroes.map((row) => row.upper || row.value));
  const band = (row) => {
    if (row.lower == null) return '—';
    return `${analysisFormat(key, row.lower)} – ${analysisFormat(key, row.upper)}
      <i class="analysis-band" aria-hidden="true" style="--lower:${row.lower * 100 / ceiling}%;--upper:${row.upper * 100 / ceiling}%;--median:${row.value * 100 / ceiling}%"></i>`;
  };
  const spread = t('相对波动', 'Rel. spread');
  const formula = t('（上四分位数 − 下四分位数）÷ 中位数', '(75th percentile − 25th percentile) / median');
  const filter = analysisSelect('minimum', t('最低场次', 'Minimum games'),
    limits.map((n) => [n, n === 1 ? t('全部场次', 'All games') : count(n) + '+']), state.minimum);
  const sort = measured ? analysisSelect('order', t('排序', 'Sort by'), [
    ['spread', t('波动从小到大', 'Lowest spread')], ['matches', t('场次最多', 'Most games')],
    ['value', key === 'placement' ? t('中位数最低', 'Lowest median') : t('中位数最高', 'Highest median')],
  ], order) : '';
  return `<div class="analysis-toolbar">${analysisMetric(keys, key)}<div class="analysis-filters">
      ${limits.length > 1 ? filter : ''}${sort}</div></div>
    <div class="analysis-table">
      <div class="analysis-cols"><span>${menu().c} · ${heroes.length}</span><span>${t('场次', 'Games')}</span>
        ${measured ? `<span>${t('中位数', 'Median')}</span><span>${t('中间 50%', 'Middle 50%')}</span>
          <span title="${formula}">${spread}</span>` : `<span>${winLabel()}</span>`}</div>
      ${heroes.map((h, i) => `<button class="analysis-cols" data-analysis-row="${i}">
        <span>${image('c', h.id)}<b>${memoirName(h.id)}</b></span><span>${fmt(h.rows.length)}</span>
        ${measured ? `<strong>${analysisFormat(key, h.value)}</strong>
          <span>${band(h)}</span>
          <span title="${formula}">${analysisFormat('spread', h.spread)}</span>` : `<strong>${rate(h.results)}</strong>`}
      </button>`).join('')}
    </div>`;
}

function analysisComparison(state) {
  const growth = analysisGrowth(state.scope, state.split);
  state.growth = growth;
  state.split = growth.size;
  state.index = 0;
  state.side = 'last';
  const { size, sizes, early, late, measures } = growth;
  const pair = [t(`最初 ${size} 场`, `First ${size}`), t(`最近 ${size} 场`, `Last ${size}`)];
  const number = (sample, i, side) => {
    if (!sample.rows.length) return '<span>—</span>';
    return `<button data-analysis-row="${i}" data-analysis-side="${side}"><b>${analysisFormat(sample.key, sample.value)}</b>
      <small>${count(sample.rows.length)}</small></button>`;
  };
  return `<div class="analysis-toolbar"><h2>${t('前后对比', 'Early vs. recent')}</h2>
      ${analysisSelect('split', t('对比场次', 'Sample size'), sizes.map((n) => [n, t(`各 ${n} 场`, `${n} each`)]), size)}
    </div>
    <div class="analysis-compare">
      <div class="analysis-pair"><span>${t('指标', 'Metric')}</span>
        ${[early, late].map((rows, i) => `<span>${pair[i]}<small>${analysisDate(rows)}</small></span>`).join('')}
        <span>${t('变化', 'Change')}</span></div>
      ${measures.map(({ key, first, last, delta }, i) => {
        return `<div class="analysis-pair"><b>${analysisLabel(key)}</b>${number(first, i, 'first')}${number(last, i, 'last')}
          <span class="${analysisDirection(key, delta)}">${analysisFormat(key, delta, true)}</span></div>`;
      }).join('')}
    </div>`;
}
