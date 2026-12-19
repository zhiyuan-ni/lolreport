// The report is newest first. Recent windows always refer to the current mode,
// before applying champion, queue, equipment or outcome conditions.
const defaultBoardFilters = () => ({ period: 'year', queue: 'all', result: 'all', c: 0, i: 0, a: 0 });
const boardQueue = g => 'q' + (g.q ?? 0);
const boardMonth = period => period.startsWith('month-') ? Number(period.slice(6)) : -1;
const boardRecent = period => period.startsWith('last-') ? Number(period.slice(5)) : 0;
const boardFiltered = filters => Object.entries(defaultBoardFilters()).some(([k, v]) => filters[k] !== v);

function boardSelection(source, filters) {
  const { period, queue, result, c, i, a } = filters;
  const month = boardMonth(period);
  const recent = boardRecent(period);
  const selected = row =>
    (queue === 'all' || boardQueue(row) === queue || 'm-' + queueOf(row).Mode === queue) &&
    (!c || row.c === c) && (!i || row.i.includes(i)) && (!a || row.a.includes(a));
  const allPeriods = queue === 'all' && !c && !i && !a ? filterMatches(source, result)
    : filterMatches(source.filter(selected), result);
  const window = recent ? source.slice(0, recent) : source;
  const rows = recent ? filterMatches(window.filter(selected), result)
    : selectedMonth(allPeriods, month);
  return { rows, allPeriods, window, month, recent, filtered: boardFiltered(filters) };
}

function boardSample(rows) {
  const rated = withStats(rows, 'won');
  const wins = sum(rated, 'won');
  const scored = withStats(rows, 'kills', 'deaths', 'assists');
  const placed = rows.filter(g => queueOf(g).Mode === 'arena' &&
    Number.isInteger(g.s?.placement) && g.s.placement > 0);
  return {
    rows, rated, wins, losses: rated.length - wins, unknown: rows.length - rated.length,
    arena: rows.length > 0 && rows.every(g => queueOf(g).Mode === 'arena'),
    scored, placed, timed: withStats(rows, 'seconds'),
    matches: rows.length, rate: rated.length ? wins * 100 / rated.length : null,
    kda: kdaRatio(scored), placement: placed.length ? sum(placed, 'placement') / placed.length : null,
  };
}

function boardBuckets(selection, year) {
  const { rows, month, recent, window } = selection;
  if (recent) {
    // Preserve the original boundaries and empty buckets after other filters change.
    const size = Math.max(1, Math.ceil(window.length / 10));
    const selected = new Set(rows);
    return Array.from({ length: Math.ceil(window.length / size) }, (_, index) => {
      const first = index * size;
      const part = window.slice(first, first + size);
      return { from: first + 1, to: first + part.length, ...boardSample(part.filter(g => selected.has(g))) };
    }).reverse();
  }
  if (month >= 0) {
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Array.from({ length: Math.ceil(length / 7) }, (_, index) => ({
      from: 7 * index + 1, to: Math.min(length, 7 * (index + 1)),
      ...boardSample(rows.filter(g => Math.floor((Number(g.date.slice(8)) - 1) / 7) === index)),
    }));
  }
  return Array.from({ length: 12 }, (_, index) => ({
    month: index, ...boardSample(rows.filter(g => monthOf(g) === index)),
  }));
}

function boardSeries(buckets, key) {
  const values = buckets.map(sample => sample[key]);
  const valid = values.filter(Number.isFinite);
  const peak = values.indexOf(key === 'placement' ? Math.min(...valid) : Math.max(...valid));
  const max = Math.max(1, ...valid);
  const step = key === 'rate' ? 25 : Math.ceil(max / 4 / (max > 80 ? 10 : 1)) * (max > 80 ? 10 : 1);
  // A missing denominator breaks the path. A recorded zero is a point on the baseline.
  const paths = [];
  let path;
  const points = values.map((value, i) => {
    if (value == null) {
      path = null;
      return null;
    }
    const point = { x: (i + .5) * 100 / values.length, y: 100 - value * 25 / step };
    if (!path) paths.push(path = []);
    path.push(point);
    return point;
  });
  return { paths, points, peak, step };
}

const boardEvidence = (sample, key) => sample[({ rate: 'rated', kda: 'scored', placement: 'placed', time: 'timed' })[key] || 'rows'];

function boardSorted(rows, key) {
  if (key === 'new') return rows;
  if (key === 'old') return [...rows].reverse();
  return [...rows].sort((a, b) => (b.s?.[key] ?? -1) - (a.s?.[key] ?? -1));
}
