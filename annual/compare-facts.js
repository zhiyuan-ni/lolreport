// Compare only siblings from one export. The year-local match array stays
// untouched, including when both selected years differ from the open report.
const comparison = data.Anonymous ? null : data.Comparison;
const comparisonYears = (data.Years || []).map((y) => y.Year)
  .filter((y) => comparison?.Periods[y]?.all).sort((a, b) => a - b);
const comparisonTitle = () => t('跨年度报告', 'Compare years');
const comparisonTabs = () => ({
  summary: t('总览', 'Overview'), stats: t('战绩', 'Performance'),
  heroes: t('英雄', 'Champions'), habits: t('习惯', 'Habits'),
  ...(comparison?.Friends?.length ? { friends: t('好友', 'Friends') } : {}),
});
const comparisonPeriods = () => {
  const names = months();
  return [[0, t('全年', 'Full year')],
    ...names.slice(1, 11).map((name, i) => [-(i + 2), names[0] + ' – ' + name]),
    ...names.map((name, i) => [i + 1, name])];
};
const inComparisonPeriod = (month, period) =>
  period === 0 || (period < 0 ? month <= -period : month === period);
const comparisonModes = (years) => Object.keys(comparison.Modes)
  .filter((key) => years.some((year) => comparison.Periods[year][key]));
const comparisonMode = (key) => modeName(key === 'all' ? everyMode : { Names: comparison.Modes[key] });

function comparisonSelection(options) {
  const pair = distinct((options.get('compare') || '').split(',').map(Number))
    .filter((y) => comparisonYears.includes(y));
  const index = comparisonYears.indexOf(data.Year);
  const years = pair.length === 2 ? pair : [data.Year, comparisonYears[index - 1] ?? comparisonYears[index + 1]];
  years.sort((a, b) => a - b);
  const mode = options.get('scope') || (modeList.length > 1 ? view.Key : 'all');
  const period = Number(options.get('period'));
  const tab = options.get('tab');
  return {
    years, mode: comparisonModes(years).includes(mode) ? mode : 'all',
    period: comparisonPeriods().some(([n]) => n === period) ? period : 0,
    tab: Object.hasOwn(comparisonTabs(), tab) ? tab : 'summary',
    group: ['both', 'earlier', 'later'].includes(options.get('group')) ? options.get('group') : 'all',
    focus: 1,
  };
}

// Never average monthly rates, add monthly distinct counts or impute missing
// outcomes. Months are disjoint groups of Berlin dates, so days do add.
function comparisonTotals(year, mode, period) {
  const source = comparison.Periods[year];
  const result = {
    year, Matches: 0, Known: 0, Wins: 0, Days: 0, Timed: 0, Seconds: 0, Covered: 0, Together: 0,
    Hours: Array(6).fill(0), Weekdays: Array(7).fill(0), Months: Array(12).fill(0),
    Champions: {}, Partners: {}, Metrics: {}, Modes: {},
  };
  for (const [month, m] of Object.entries(source[mode] || {})) {
    result.Months[month - 1] = m.Matches;
    if (!inComparisonPeriod(+month, period)) continue;
    for (const key of ['Matches', 'Known', 'Wins', 'Days', 'Timed', 'Seconds', 'Covered', 'Together'])
      result[key] += m[key];
    for (const key of ['Hours', 'Weekdays'])
      m[key].forEach((value, i) => { result[key][i] += value; });
    for (const key of ['Champions', 'Partners', 'Metrics']) {
      for (const [id, row] of Object.entries(m[key] || {})) {
        const entry = result[key][id] ??= {};
        for (const [field, n] of Object.entries(row)) entry[field] = (entry[field] || 0) + n;
      }
    }
    for (const key of Object.keys(comparison.Modes)) {
      if (mode !== 'all' && mode !== key) continue;
      const n = source[key]?.[month]?.Matches;
      if (n) result.Modes[key] = (result.Modes[key] || 0) + n;
    }
  }
  return result;
}

const comparisonRate = (row) => row?.Known ? 100 * row.Wins / row.Known : null;
const comparisonDelta = (a, b) => a == null || b == null ? null : b - a;
function comparisonValue(row, key) {
  if (!row.Matches) return null;
  switch (key) {
    case 'won': return comparisonRate(row);
    case 'matches': return row.Matches;
    case 'days': return row.Days;
    case 'hours': return row.Timed ? row.Seconds / 3600 : null;
    case 'variety': return Object.keys(row.Champions).length || null;
    case 'together': return row.Covered ? 100 * row.Together / row.Covered : null;
    default: {
      const item = row.Metrics[key];
      return item?.Count ? item.Total / Math.max(1, item.Weight) : null;
    }
  }
}

function comparisonLeaders(counts) {
  const max = Math.max(0, ...Object.values(counts));
  return max ? Object.keys(counts).filter((key) => counts[key] === max) : [];
}
const comparisonFavorites = (row) => comparisonLeaders(Object.fromEntries(
  Object.entries(row.Champions).map(([id, value]) => [id, value.Matches]))).map(Number);
function comparisonRoster(pair, key, group) {
  const [a, b] = pair.map((r) => r[key]);
  const sum = (id) => (a[id]?.Matches || 0) + (b[id]?.Matches || 0);
  return distinct([...Object.keys(a), ...Object.keys(b)]).map(Number)
    .filter((id) => group === 'all' || (group === 'both' ? a[id] && b[id] : group === 'earlier' ? !b[id] : !a[id]))
    .sort((x, y) => sum(y) - sum(x) || x - y);
}

// Resolve evidence only against the currently open file. Sibling links carry
// filter coordinates, never a nickname, raw match identifier or file path.
function comparisonGames(state, kind, key) {
  const ref = data.ComparisonRefs?.[key];
  return data.Games.filter((g) => {
    if (!inComparisonPeriod(monthOf(g) + 1, state.period)) return false;
    if (state.mode !== 'all' && queueOf(g).Mode !== state.mode) return false;
    switch (kind) {
      case 'hero': return g.c === +key;
      case 'friend': return Number.isInteger(ref) && g.r?.a.includes(ref);
      case 'mode': return queueOf(g).Mode === key;
      case 'weekday': return (new Date(g.date).getUTCDay() + 6) % 7 === +key;
      case 'hour': return Math.floor(g.hour / 4) === +key;
      case 'metric':
        if (key === 'days') return true;
        if (key === 'hours') return g.s?.seconds > 0;
        if (key === 'variety') return g.c > 0;
        if (key === 'together') return !!g.r?.a.length;
        return analysisEligible(g, key);
      default: return false;
    }
  });
}
