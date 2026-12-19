// All analysis starts with the active report's newest-first match objects.
// Only the chart reads from left (oldest) to right (newest).
function analysisLabels(scope = games) {
  const performance = {
    won: winLabel(), kda: 'KDA', ...labMetrics(), kills: t('分均击杀', 'Kills/min'),
  };
  if (view.Key === 'arena' || (scope !== games && scope.length && scope.every(g => queueOf(g).Mode === 'arena'))) return { placement: t('平均名次', 'Avg. place'), ...performance };
  return performance;
}

function analysisEligible(g, key) {
  const s = g.s;
  if (key === 'variety' || key === 'matches') return true;
  if (key === 'won') return s?.won === 0 || s?.won === 1;
  if (key === 'placement') return queueOf(g).Mode === 'arena' && Number.isInteger(s?.placement) && s.placement > 0;
  if (key === 'kda') return s?.seconds >= recordMinSeconds &&
    [s.kills, s.assists, s.deaths].every((v) => Number.isFinite(v) && v >= 0);
  return labPerMinute(g, key) !== null && s[key] >= 0;
}

function analysisKeys(rows, fallback = 'variety') {
  const keys = Object.keys(analysisLabels(rows)).filter((key) => rows.some((g) => analysisEligible(g, key)));
  return [...keys, fallback];
}

function analysisLabel(key) {
  if (key === 'placement') return t('平均名次', 'Avg. place');
  if (key === 'variety') return t('英雄数', 'Champions');
  if (key === 'matches') return matchesLabel();
  return analysisLabels()[key];
}

// A window aggregates raw counts and play time. Short games with known
// outcomes still contribute to win rate, independently of combat metrics.
function analysisTotals(key) {
  let total = 0, divisor = 0;
  const champions = new Map();
  function update(g, sign) {
    if (key === 'variety') {
      const n = (champions.get(g.c) || 0) + sign;
      if (n) champions.set(g.c, n);
      else champions.delete(g.c);
    } else if (key === 'matches') total += sign;
    else if (key === 'kda') {
      total += sign * (g.s.kills + g.s.assists);
      divisor += sign * g.s.deaths;
    } else if (key === 'won' || key === 'placement') {
      total += sign * g.s[key] * (key === 'won' ? 100 : 1);
      divisor += sign;
    } else {
      total += sign * g.s[key] * 60;
      divisor += sign * g.s.seconds;
    }
  }
  return { update, value: () => key === 'variety' ? champions.size : total / Math.max(1, divisor) };
}

function analysisSample(rows, key) {
  const pool = rows.filter((g) => analysisEligible(g, key));
  const totals = analysisTotals(key);
  for (const g of pool) totals.update(g, 1);
  return { key, rows: pool, value: pool.length ? totals.value() : null };
}

function analysisSeries(rows, key, requested) {
  const sample = analysisSample(rows, key);
  const n = sample.rows.length;
  if (!n) return null;
  const sizes = (n < 10 ? [1, 3, 5] : [5, 10, 20, 50, 100]).filter((size) => size <= n);
  const size = sizes.includes(requested) ? requested : sizes.filter((s) => s <= Math.min(20, n / 2)).at(-1) || 1;
  const totals = analysisTotals(key);
  const points = [];
  let low = 0, high = 0;
  for (let i = n - 1; i >= 0; i--) {
    totals.update(sample.rows[i], 1);
    if (i + size < n) totals.update(sample.rows[i + size], -1);
    if (i + size > n) continue;
    const value = totals.value();
    // Prefer the most recent window on an exact tie.
    points.push(value);
    if (value <= points[low]) low = points.length - 1;
    if (value >= points[high]) high = points.length - 1;
  }
  return { ...sample, points, size, sizes, low, high };
}

function analysisWindow(series, index) {
  const start = series.points.length - 1 - index;
  return { key: series.key, value: series.points[index], rows: series.rows.slice(start, start + series.size) };
}

// Compare consecutive non-overlapping windows at the current cursor position.
function analysisPrevious(series, index) {
  if (index < series.size) return null;
  const previous = analysisWindow(series, index - series.size);
  return { ...previous, delta: series.points[index] - previous.value };
}

function analysisPeriods(rows, key, weekdays) {
  const groups = Array.from({ length: weekdays ? 7 : 6 }, () => []);
  for (const g of rows) {
    const index = weekdays ? (new Date(g.date).getUTCDay() + 6) % 7 : Math.floor(g.hour / 4);
    groups[index].push(g);
  }
  return groups.map((group, i) => {
    const label = weekdays ? t(['周一','周二','周三','周四','周五','周六','周日'][i],
      ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]) : pad(i * 4) + '–' + pad(i * 4 + 4);
    return { ...analysisSample(group, key), label };
  });
}

// Interpolated quartiles across individual games, independent of game length.
// A relative spread requires a positive median and at least five observations.
function analysisQuartile(sorted, fraction) {
  const x = (sorted.length - 1) * fraction;
  const left = Math.floor(x);
  return sorted[left] + (sorted[Math.ceil(x)] - sorted[left]) * (x - left);
}

function analysisHeroes(key, minimum = 1, order = 'spread', scope = games) {
  const rows = [];
  for (const pick of pickRows('c', scope)) {
    const sample = analysisSample(pick.list, key);
    if (sample.rows.length < minimum) continue;
    const results = sample.rows.filter((g) => analysisEligible(g, 'won'));
    const row = { ...sample, id: pick.id, spread: null, results };
    if (key !== 'matches' && key !== 'won') {
      const values = sample.rows.map((g) => analysisSample([g], key).value).sort((a, b) => a - b);
      row.value = analysisQuartile(values, .5);
      if (values.length >= 5) {
        row.lower = analysisQuartile(values, .25);
        row.upper = analysisQuartile(values, .75);
        if (row.value > 0) row.spread = (row.upper - row.lower) * 100 / row.value;
      }
    }
    rows.push(row);
  }
  return rows.sort((a, b) => {
    const matches = b.rows.length - a.rows.length;
    if (order === 'spread') {
      if ((a.spread === null) !== (b.spread === null)) return a.spread === null ? 1 : -1;
      return a.spread - b.spread || matches;
    }
    if (order === 'value') return (key === 'placement' ? 1 : -1) * (a.value - b.value) || matches;
    return matches;
  });
}

// Split the real match history first. A missing result cannot move a game
// across the boundary or cause the same game to appear on both sides.
function analysisGrowth(rows, requested) {
  const half = Math.floor(rows.length / 2);
  if (!half) return null;
  const sizes = [...new Set([10, 20, 50, 100, half].filter((n) => n <= half))];
  const size = sizes.includes(requested) ? requested : half;
  const early = rows.slice(-size), late = rows.slice(0, size);
  const measures = analysisKeys(rows).map((key) => {
    const first = analysisSample(early, key), last = analysisSample(late, key);
    const delta = first.value === null || last.value === null ? null : last.value - first.value;
    return { key, first, last, delta };
  }).filter((m) => m.first.rows.length || m.last.rows.length);
  return { size, sizes, early, late, measures };
}
