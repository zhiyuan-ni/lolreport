const comparePanel = $('#compare');
const compareMark = () => glyph('M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4M8 6h8M9 19l3-3 3 3');
const compareLink = () => comparisonYears.length < 2 ? '' :
  `<button class="year-link" data-compare aria-haspopup="dialog" aria-controls="compare">${compareMark()}${comparisonTitle()} ${nextArrow}</button>`;

let compareState;
function openComparison(options = new URLSearchParams()) {
  if (comparisonYears.length < 2) return;
  stopPlay();
  if (guide.open) guide.close();
  compareState = comparisonSelection(options);
  renderComparison();
  // Only accept an action that the current selection actually offers.
  if (options.has('evidence')) {
    const target = Array.from(comparePanel.querySelectorAll('[data-compare-row]')).find(({ dataset: d }) =>
      +d.which === data.Year && d.compareRow + '.' + d.ref === options.get('evidence'));
    if (target) {
      target.focus();
      comparisonEvidence(target);
    }
  }
}

function comparisonHeadline(pair, tab) {
  const title = comparisonTabs()[tab];
  if (!pair.every((r) => r.Matches)) return title + '　' + pair.map((r) => r.year).join(' → ');
  const [a, b] = pair.map(comparisonFavorites);
  const shared = comparisonRoster(pair, 'Champions', 'both').length;
  if (tab === 'friends') {
    if (!pair.every((r) => r.Covered)) return title + '　' + pair.map((r) => r.year).join(' → ');
    const n = comparisonRoster(pair, 'Partners', 'both').length;
    return t(`两年都同行的好友 · ${n} 位`, `Friends in both years · ${n}`);
  }
  if (tab === 'stats') return t('战绩变化', 'Performance') + '　' + pair.map((r) => r.year).join(' → ');
  if (tab === 'habits') {
    const leaders = pair.map((row) => comparisonLeaders(row.Modes));
    if (leaders.every((ids) => ids.length === 1) && leaders[0][0] !== leaders[1][0])
      return t('主力模式', 'Top mode') + '　' + leaders.map(([key]) => comparisonMode(key)).join(' → ');
    return t('活跃时间', 'Play times') + '　' + pair.map((r) => r.year).join(' → ');
  }
  if (tab === 'summary' && a.length === 1 && b.length === 1) {
    if (a[0] === b[0]) return t(`${memoirName(a[0])}，两年都是你的首选`, `${memoirName(a[0])} led both years`);
    return t(`从${memoirName(a[0])}到${memoirName(b[0])}`, `From ${memoirName(a[0])} to ${memoirName(b[0])}`);
  }
  if (!a.length || !b.length) return title + '　' + pair.map((r) => r.year).join(' → ');
  return t(`两年都用过的英雄 · ${shared} 位`, `Champions in both years · ${shared}`);
}

function renderComparison(focus, keepScroll = false) {
  const state = compareState;
  const { years, mode, period, tab } = state;
  const pair = years.map((y) => comparisonTotals(y, mode, period));
  const options = ['all', ...comparisonModes(years)].map((key) => [key, comparisonMode(key)]);
  const tabs = Object.entries(comparisonTabs()).map(([key, title]) =>
    `<button data-compare-tab="${key}" aria-pressed="${key === tab}">${title}</button>`).join('');
  const live = comparisonFavorites(pair[state.focus]).length ? state.focus : 1 - state.focus;
  const content = tab === 'summary' ? comparisonSummary(state, pair) :
    tab === 'stats' ? comparisonPerformance(pair) :
    tab === 'habits' ? comparisonHabits(state, pair) : comparisonPeople(state, pair, tab === 'friends');
  const scroll = keepScroll ? comparePanel.querySelector('.compare-scroll')?.scrollTop : 0;
  comparePanel.innerHTML = `<div class="analysis-head">
    <div class="analysis-brand">${compareMark()}<div>
      <b id="compare-title">${comparisonTitle()}</b><small>${reportLabel()}　/　${comparisonYears.length}${t(' 个年份', ' years')}</small>
    </div></div>
    <div class="analysis-tabs">${tabs}</div>
    <div class="analysis-tools">${motionControl()}${modelControl()}
      <button data-compare-close aria-label="${t('关闭跨年度报告', 'Close comparison')}">${glyph('M6 6l12 12M6 18 18 6')}</button>
    </div></div>
    <div class="compare-scroll"><div class="compare-body" data-tab="${tab}">
      <div class="compare-controls"><h2 aria-live="polite">${comparisonHeadline(pair, tab)}</h2>
        <div>${comparisonSelect('mode', t('模式', 'Mode'), options, mode)}
          ${comparisonSelect('period', t('对比时段', 'Period'), comparisonPeriods(), period)}</div></div>
      <div class="compare-banners">
        ${pair.map((row, i) => comparisonBanner(state, row, i, i === live)).join('')}
        <div class="compare-divider" aria-hidden="true">${compareMark()}</div>
      </div>
      <div class="compare-details">${content}</div>
    </div></div>`;
  if (!comparePanel.open) {
    comparePanel.showModal();
    if (motionEnabled() && tab === 'summary') {
      let delay = 50;
      for (const n of comparePanel.querySelectorAll('.compare-summary [data-ref=matches] b'))
        delay = rollValue(n, delay);
    }
  }
  if (new URLSearchParams(location.hash.slice(1)).has('compare')) history.replaceState(null, '', '#' + comparisonOptions());
  comparePanel.querySelector('.compare-scroll').scrollTop = scroll || 0;
  const el = focus && comparePanel.querySelector(focus);
  (el || comparePanel.querySelector('[data-compare-tab][aria-pressed=true]')).focus({ preventScroll: true });
}

function comparisonOptions() {
  const { years, mode, period, tab, group } = compareState;
  const options = viewOptions();
  options.set('compare', years.join(','));
  options.set('scope', mode);
  options.set('period', period);
  options.set('tab', tab);
  options.set('group', group);
  return options;
}

function visitComparisonYear(year, evidence) {
  if (!comparisonYears.includes(year)) return;
  const mode = compareState.mode;
  const inView = mode === view.Key || (mode === 'all' && modeList.length === 1);
  if (year === data.Year && inView) {
    if (evidence) comparisonEvidence(evidence);
    else {
      comparePanel.close();
      if (page !== 'overview') { page = 'overview'; render(); }
    }
    return;
  }
  history.replaceState(null, '', '#' + comparisonOptions());
  const options = evidence ? comparisonOptions() : viewOptions();
  options.set('mode', mode);
  options.set('page', 'overview');
  if (evidence) options.set('evidence', evidence.dataset.compareRow + '.' + evidence.dataset.ref);
  if (year === data.Year) location.hash = options.toString();
  else location.assign(`LOLReport-${year}${data.Offline ? '-offline' : ''}.html#${options}`);
}

function comparisonEvidence(button) {
  const { compareRow, ref } = button.dataset;
  const rows = comparisonGames(compareState, compareRow, ref);
  if (!rows.length) return;
  // Read the already escaped label as text. History renders its title as HTML.
  const title = escapeText(button.title.split(' · ').slice(0, -1).join(' · '));
  detail('history', null, rows, title);
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-compare]')) openComparison();
});
comparePanel.addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (b.hasAttribute('data-compare-close')) return comparePanel.close();
  if (d.compareOpen) return visitComparisonYear(+d.compareOpen);
  if (d.compareRow) return visitComparisonYear(+d.which, b);
  if (d.compareTab) {
    compareState.tab = d.compareTab;
    compareState.group = 'all';
    renderComparison();
  }
  if (d.compareFocus) {
    compareState.focus = +d.compareFocus;
    renderComparison('[data-compare-focus]', true);
  }
  if (d.compareMonth) {
    compareState.period = +d.compareMonth === compareState.period ? 0 : +d.compareMonth;
    renderComparison(`[data-compare-month="${d.compareMonth}"]`, true);
  }
});
comparePanel.addEventListener('change', (event) => {
  const { dataset, value } = event.target;
  const key = dataset.compareField;
  if (!key) return;
  const state = compareState;
  if (key === 'year0' || key === 'year1') {
    state.years[+key.at(-1)] = +value;
    state.years.sort((a, b) => a - b);
    if (!comparisonModes(state.years).includes(state.mode)) state.mode = 'all';
    state.group = 'all';
    state.focus = 1;
    return renderComparison(`[data-compare-field="year${state.years.indexOf(+value)}"]`);
  }
  if (key === 'mode') state.mode = value;
  if (key === 'period') state.period = +value;
  if (key === 'group') state.group = value;
  renderComparison(`[data-compare-field="${key}"]`, key === 'group');
});
comparePanel.addEventListener('close', () => {
  if (comparePanel.open) return;
  compareState = null;
  comparePanel.replaceChildren();
  if (new URLSearchParams(location.hash.slice(1)).has('compare')) history.replaceState(null, '', '#' + viewOptions());
});
