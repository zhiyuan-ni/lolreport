const analysisPanel = $('#analysis');
const analysisTitle = () => t('战绩分析', 'Performance analysis');
const analysisMark = () => glyph('M3 3v18h18M6 14l5-6 4 4 6-7M17 5h4v4');
const analysisLink = (tab = 'curve', title = analysisTitle()) =>
  `<button class="year-link" data-analysis="${tab}" aria-haspopup="dialog" aria-controls="analysis">${title} ${nextArrow}</button>`;
const analysisRange = scope => scope && scope !== games ? t('筛选范围', 'Selection') : t('全年', 'Year');
const analysisTabs = (scope = games) => ({
  curve: t('状态曲线', 'Trends'), heroes: t('英雄稳定性', 'Consistency'),
  time: t('时段表现', 'Play times'), ...(scope.length > 1 ? { growth: scope === games ? t('年度成长', 'Progress') : t('前后对比', 'Progress') } : {}),
});

let analysisState;
function openAnalysis(tab, scope = games) {
  stopPlay();
  analysisState = { scope, metrics: {}, champion: 0, weekdays: false, minimum: 1, order: 'spread' };
  renderAnalysis(Object.hasOwn(analysisTabs(scope), tab) ? tab : 'curve');
}

function renderAnalysis(tab, focus) {
  const state = analysisState;
  if (state.tab !== tab) {
    if (state.tab) state.metrics[state.tab] = state.key;
    state.tab = tab;
    state.key = state.metrics[tab];
  }
  const tabs = Object.entries(analysisTabs(state.scope)).map(([key, name]) =>
    `<button data-analysis-tab="${key}" aria-pressed="${key === tab}">${name}</button>`).join('');
  const content = { curve: analysisCurve, heroes: analysisChampionTable, time: analysisTime, growth: analysisComparison }[tab](state);
  analysisPanel.innerHTML = `<div class="analysis-head">
      <div class="analysis-brand">${analysisMark()}<div>
        <b id="analysis-title">${analysisTitle()}</b><small>${data.Year}　/　${escapeText(modeName())}${state.scope === games ? '' : ' · ' + count(state.scope.length)}</small>
      </div></div>
      <div class="analysis-tabs">${tabs}</div>
      <div class="analysis-tools">${modeControl()}${motionControl()}${modelControl()}
        <button data-analysis-close aria-label="${t('关闭分析', 'Close analysis')}">${glyph('M6 6l12 12M6 18 18 6')}</button>
      </div>
    </div>
    <div class="analysis-body">
      <section class="analysis-work" data-view="${tab}">${content}</section>
      <aside class="analysis-stage">
        <div class="analysis-visual" aria-hidden="true">${modeScenery()}<div class="analysis-actor"></div></div>
        <div class="analysis-info"></div>
      </aside>
    </div>`;
  if (!analysisPanel.open) analysisPanel.showModal();
  updateAnalysis();
  const target = focus && analysisPanel.querySelector(focus);
  (target || analysisPanel.querySelector('.analysis-tabs [aria-pressed=true]')).focus({ preventScroll: true });
}

function updateCurve(state) {
  const { series, index, limit } = state;
  const { points, key } = series;
  const sample = analysisWindow(series, index);
  if (series.rows.length === 1) return sample;
  const range = analysisDate(sample.rows);
  const value = analysisFormat(key, sample.value);
  const chart = analysisPanel.querySelector('.analysis-chart');
  chart.style.setProperty('--pos', analysisX(index, points.length) + '%');
  chart.style.setProperty('--height', sample.value * 100 / limit + '%');
  const input = chart.querySelector('input');
  input.value = index;
  input.setAttribute('aria-valuetext', range + ' · ' + value);
  analysisPanel.querySelector('[data-analysis-value]').textContent = value;
  analysisPanel.querySelector('[data-analysis-date]').textContent = range;
  for (const b of analysisPanel.querySelectorAll('[data-analysis-step]')) {
    const next = index + Number(b.dataset.analysisStep);
    b.disabled = next < 0 || next >= points.length;
  }
  for (const b of analysisPanel.querySelectorAll('[data-analysis-jump]'))
    b.setAttribute('aria-pressed', Number(b.dataset.analysisJump) === index);
  return sample;
}

function analysisSelection(state) {
  const { tab, index } = state;
  if (tab === 'curve') return updateCurve(state);
  if (tab === 'growth') {
    const measure = state.growth.measures[index];
    if (!measure[state.side].rows.length) state.side = state.side === 'first' ? 'last' : 'first';
    return measure[state.side];
  }
  if (tab === 'heroes') return state.heroes[index];
  const sample = state.periods[index];
  analysisPanel.querySelector('[data-analysis-period-label]').textContent =
    (state.weekdays ? sample.label : sample.label.replace('–', ':00 – ') + ':00') + ' · ' + analysisLabel(sample.key);
  analysisPanel.querySelector('[data-analysis-value]').textContent = analysisFormat(sample.key, sample.value);
  return sample;
}

function updateAnalysis() {
  const state = analysisState;
  const sample = analysisSelection(state);
  state.sample = sample;
  for (const b of analysisPanel.querySelectorAll('[data-analysis-row]')) {
    const match = +b.dataset.analysisRow === state.index;
    b.setAttribute('aria-pressed', match && (!b.dataset.analysisSide || b.dataset.analysisSide === state.side));
  }
  const { key, rows } = sample;
  const g = rows[0], champion = state.tab === 'heroes';
  const label = analysisLabel(key);
  const caption = {
    curve: rows.length === 1 ? t('本场英雄', 'Champion') : t('区间末场', 'Window end'), heroes: t('英雄回忆录', 'Champion memoir'),
    time: t('最近一场', 'Latest game'),
    growth: state.side === 'first' ? t('前段末场', 'Early period end') : t('后段末场', 'Recent period end'),
  }[state.tab];
  const results = rows.filter((item) => analysisEligible(item, 'won'));
  const wins = sum(results, 'won');
  const previous = state.tab === 'curve' && analysisPrevious(state.series, state.index);
  const detail = [analysisDate(rows), results.length ? resultText(wins, results.length - wins) : count(rows.length)];
  if (previous) {
    const compare = t(`较前 ${rows.length} 场`, `vs. prior ${rows.length}`);
    const change = analysisFormat(key, previous.delta, true);
    detail[0] = `<button data-analysis-show="previous" aria-haspopup="dialog" title="${analysisDate(previous.rows)}">
      ${compare} <b class="${analysisDirection(key, previous.delta)}">${change}</b></button>`;
  }
  if (champion && sample.spread !== null) detail.push(t('相对波动 ', 'Spread ') + analysisFormat('spread', sample.spread));
  const stage = analysisPanel.querySelector('.analysis-stage');
  setScene(stage, splash(g.c, null));
  const name = memoirName(g.c);
  const band = champion && sample.lower != null ?
    ' · ' + t('中间 50% ', 'Middle 50% ') + analysisFormat(key, sample.lower) + ' – ' + analysisFormat(key, sample.upper) : '';
  const stamp = champion ? label + band : [date(g.date), clock(g), score(g), outcome(g)].filter(Boolean).join(' · ');
  stage.querySelector('.analysis-info').innerHTML = `<button class="analysis-focus" data-memoir="${g.c}"
      aria-label="${memoirTitle()} · ${name}" aria-haspopup="dialog">
      ${image('c', g.c)}<span><small>${caption}</small><b>${name} ${memoirMark()}</b></span></button>
    <p>${stamp}</p>
    <div class="analysis-summary">${detail.map((v) => `<span>${v}</span>`).join('')}</div>
    <div class="analysis-buttons"><button data-analysis-show="sample" aria-haspopup="dialog">
      ${t('查看 ', 'View ')}${count(rows.length)} ${nextArrow}</button>
      ${champion ? `<button data-analysis-track>${analysisTabs().curve} ${analysisMark()}</button>` : ''}
    </div>`;
}

function analysisEvidence(source) {
  const state = analysisState;
  const { rows, key } = source === 'annual' ? state.series :
    source === 'previous' ? analysisPrevious(state.series, state.index) : state.sample;
  const name = source === 'annual' ? analysisRange(state.scope) :
    source === 'previous' ? t(`此前 ${rows.length} 场`, `Previous ${rows.length}`) : analysisTabs(state.scope)[state.tab];
  const title = name + ' · ' + analysisLabel(key);
  detail('history', null, rows, title, (g) => {
    if (['variety', 'won', 'matches', 'placement'].includes(key)) return '';
    const value = analysisFormat(key, analysisSample([g], key).value);
    return `<span class="analysis-record">${analysisLabel(key)}　<b>${value}</b></span>`;
  });
  if (state.scope !== games) trail[0].fromData = true;
}

function moveAnalysis(index) {
  const state = analysisState;
  if (index < 0 || index >= state.series.points.length || index === state.index) return;
  state.index = index;
  updateAnalysis();
  // Moving past the previous comparison can remove the focused button.
  if (!analysisPanel.contains(document.activeElement))
    analysisPanel.querySelector('[data-analysis-range]')?.focus({ preventScroll: true });
}

document.addEventListener('click', (event) => {
  const entry = event.target.closest('[data-analysis]');
  if (entry) openAnalysis(entry.dataset.analysis, entry.closest('.explorer') ? dataBoard.rows : games);
});
analysisPanel.addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (!b) return;
  const state = analysisState;
  const { analysisTab: tab, analysisShow: show, analysisRow: row, analysisSide: side,
    analysisSize: size, analysisPeriod: period, analysisJump: jump, analysisStep: step } = b.dataset;
  if (b.hasAttribute('data-analysis-close')) return analysisPanel.close();
  if (tab) return renderAnalysis(tab);
  if (show) return analysisEvidence(show);
  if (size) {
    state.size = +size;
    return renderAnalysis('curve', `[data-analysis-size="${size}"]`);
  }
  if (period !== undefined) {
    state.weekdays = period === '1';
    return renderAnalysis('time', `[data-analysis-period="${period}"]`);
  }
  if (row !== undefined) {
    state.index = +row;
    if (side) state.side = side;
    return updateAnalysis();
  }
  if (b.hasAttribute('data-analysis-track')) {
    state.champion = state.sample.id;
    state.metrics.curve = state.key;
    state.size = null;
    return renderAnalysis('curve');
  }
  if (jump !== undefined) return moveAnalysis(+jump);
  if (step) moveAnalysis(state.index + Number(step));
});
analysisPanel.addEventListener('input', (event) => {
  if (event.target.hasAttribute('data-analysis-range')) moveAnalysis(+event.target.value);
});
analysisPanel.addEventListener('change', (event) => {
  const field = event.target.dataset.analysisField;
  if (!field) return;
  analysisState[field] = ['champion', 'minimum', 'split'].includes(field) ? +event.target.value : event.target.value;
  if (field === 'champion') analysisState.size = null;
  renderAnalysis(analysisState.tab, `[data-analysis-field="${field}"]`);
});
analysisPanel.addEventListener('keydown', (event) => {
  if (analysisState.tab !== 'curve' || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.matches('select,input')) return;
  const { index, series } = analysisState;
  const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: series.points.length - 1 }[event.key];
  if (next !== undefined) {
    event.preventDefault();
    moveAnalysis(next);
  }
});
analysisPanel.addEventListener('close', () => {
  if (analysisPanel.open) return;
  analysisState = null;
  analysisPanel.replaceChildren();
});
