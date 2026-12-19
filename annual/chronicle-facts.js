// The export is newest first, including games in the repeated hour at the end of DST.
// Keep the original objects and order for history. Only the reading order runs forward.
function chronicleMoment(kind, title, line, rows, anchor = rows.at(-1), cue = 'idle') {
  return { kind, title, line, rows, anchor, cue, also: [] };
}

function chronicleSequence(moments, order) {
  const events = [], singles = new Map();
  for (const event of moments) {
    // Merge only identical evidence. A day and a record can share a date but have different matches.
    const { anchor, rows } = event;
    const existing = rows.length === 1 && singles.get(anchor);
    if (existing) {
      existing.also.push(event);
      if (event.cue === 'spell' || existing.cue === 'idle') existing.cue = event.cue;
    } else {
      events.push(event);
      if (rows.length === 1) singles.set(anchor, event);
    }
  }
  return events.sort((a, b) => order.get(a.anchor) - order.get(b.anchor));
}

function chronicleSummary(rows) {
  const results = withStats(rows, 'won');
  return {
    rows, champions: group(rows, 'c'), active: days(rows).length,
    rate: results.length ? rate(results) : '', wins: sum(results, 'won'), known: results.length,
  };
}

function chronicleGame(g) {
  const detail = [outcome(g), score(g), g.s?.seconds && duration(g.s.seconds)].filter(Boolean);
  return [memoirName(g.c), ...detail].join('　·　');
}

function chronicleDay(rows) {
  const { champions, wins, known } = chronicleSummary(rows);
  const anchor = rows.at(-1);
  const parts = [count(rows.length), t(`${champions.length} 位英雄`, `${champions.length} champion${champions.length === 1 ? '' : 's'}`)];
  if (known) parts.push(resultText(wins, known - wins));
  return chronicleMoment('day', date(anchor.date), rows.length === 1 ? chronicleGame(anchor) : parts.join('　·　'), rows);
}

function chronicleRecords(rows, year) {
  const records = [];
  const full = rows.filter((g) => g.s?.seconds >= recordMinSeconds);
  const placements = rows.filter((g) => queueOf(g).Mode === 'arena' && Number.isInteger(g.s?.placement) && g.s.placement > 0);
  if (placements.length) {
    const place = placements.reduce((best, g) => Math.min(best, g.s.placement), Infinity);
    const tied = placements.filter((g) => g.s.placement === place);
    const title = place === 1 ? t('竞技场夺冠', 'Arena champion') : t('竞技场最佳名次', 'Best Arena finish');
    const line = place === 1
      ? t(`你在竞技场拿下了 ${fmt(tied.length)} 次第一名。`,
        tied.length === 1 ? 'You took first place in Arena.' : `You took first place in Arena ${fmt(tied.length)} times.`)
      : t(`你在竞技场最远打到了第 ${place} 名。`, `Your best Arena finish was ${ordinal(place)}.`);
    records.push(chronicleMoment('arena', title, line, tied, tied.at(-1), place === 1 ? 'dance' : 'idle'));
  }
  const pentas = full.filter((g) => g.s.pentas > 0);
  if (pentas.length) {
    const n = sum(pentas, 'pentas');
    records.push(chronicleMoment('pentas', t('五杀时刻', 'Pentakill'),
      t(`你在 ${count(pentas.length)}对局中拿下了 ${fmt(n)} 次五杀。`,
        n === 1 ? 'You scored a pentakill.' : `You scored ${fmt(n)} pentakills across ${count(pentas.length)}.`),
      pentas, pentas.at(-1), 'spell'));
  }
  const runs = [];
  let run;
  for (const g of rows) {
    if (g.s?.won !== 1) run = null;
    else {
      if (!run) runs.push(run = []);
      run.push(g);
    }
  }
  const length = runs.reduce((n, r) => Math.max(n, r.length), 0);
  if (length >= (year ? 2 : 3)) {
    const tied = runs.filter((r) => r.length === length);
    const start = tied.at(-1).at(-1);
    const title = t(`${fmt(length)} 连胜`, `${fmt(length)} straight wins`);
    const line = tied.length > 1
      ? t(`你有 ${tied.length} 段同样长的连胜，第一段从这天开始。`, `You had ${tied.length} runs this long. The first started here.`)
      : t(`从${date(start.date)}到${date(tied[0][0].date)}，你连赢了 ${fmt(length)} 场。`,
        `You won every match in this run from ${date(start.date)} to ${date(tied[0][0].date)}.`);
    records.push(chronicleMoment('run', title, tied.length === 1 && start.date === tied[0][0].date
      ? t('这段连胜在同一天完成。', 'You won all of these games on the same day.') : line, tied.flat(), start, 'dance'));
  }
  const peaks = [];
  for (const [key, title, en, description, english] of [
    ['damage', '单局伤害纪录', 'Most champion damage', '对英雄伤害', 'Champion damage'],
    ['assists', '单局助攻纪录', 'Most assists', '助攻', 'Assists'],
    ['kills', '单局击杀纪录', 'Most kills', '击杀', 'Kills'],
    ['taken', '单局承伤纪录', 'Most damage taken', '承受伤害', 'Damage taken'],
  ]) {
    const pool = withStats(full, key);
    const peak = record(key, pool);
    if (pool.length < 2 || !(peak.s[key] > 0)) continue;
    const tied = pool.filter((g) => g.s[key] === peak.s[key]);
    const g = tied.at(-1);
    const line = [memoirName(g.c), t(description, english) + ' ' + fmt(g.s[key])];
    if (tied.length > 1) line.push(t(`${count(tied.length)}并列`, `${count(tied.length)} tied`));
    const pace = paceOf(g);
    const unit = key === 'kills' ? 1 : key === 'assists' ? pace.assists / 10 : pace[key];
    peaks.push({ weight: g.s[key] / g.s.seconds / unit,
      event: chronicleMoment(key, t(title, en), line.join('　·　'), tied, g, 'spell') });
  }
  // The monthly list highlights one standout performance. The annual list includes every category.
  peaks.sort((a, b) => b.weight - a.weight);
  for (const { event } of year ? peaks : peaks.slice(0, 1)) records.push(event);
  return records;
}

function chronicleMonth(period, previous, firsts, order) {
  const { rows, dates, champions } = period;
  const moments = [...firsts, ...chronicleRecords(rows, false)];
  if (rows.length > 1) {
    const [id, n] = champions[0];
    if (n > 1 && n > (champions[1]?.[1] || 0)) {
      const earlier = previous?.champions;
      const changed = earlier && earlier[0][0] !== id && earlier[0][1] > (earlier[1]?.[1] || 0);
      const hero = memoirName(id);
      const line = changed
        ? t(`${months()[previous.index]}最常用的是${memoirName(earlier[0][0])}，这个月你用${hero}打了 ${count(n)}。`,
          `${memoirName(earlier[0][0])} led in ${months()[previous.index]}. This month you played ${count(n)} as ${hero}.`)
        : t(`你用${hero}打了 ${count(n)}，占本月的 ${modeShare(n, rows.length)}。`,
          `You played ${count(n)} as ${hero}, ${modeShare(n, rows.length)} of this month’s games.`);
      moments.push(chronicleMoment('favorite', changed ? t('主角换人', 'A new favorite') : t('月度主角', 'Most played'), line, rows.filter((g) => g.c === id)));
    }
    const peak = Math.max(...dates.map((d) => d.rows.length));
    const busiest = dates.filter((d) => d.rows.length === peak);
    if (peak > 1 && dates.length > 1) {
      const tied = new Set(busiest.map((d) => d.anchor.date));
      const line = tied.size === 1
        ? t(`这一天，你一共打了 ${count(peak)}。`, `You played ${count(peak)} in a single day.`)
        : t(`有 ${tied.size} 天并列第一，每天都打了 ${count(peak)}。`, `${tied.size} days tied at ${count(peak)} each.`);
      moments.push(chronicleMoment('busy', t('对局最多的日子', tied.size > 1 ? 'Busiest days' : 'Busiest day'), line, rows.filter((g) => tied.has(g.date))));
    }
    const withFriends = rows.filter((g) => g.r?.a.some((id) => social.people[id]?.friend));
    if (withFriends.length >= 2) {
      const friends = distinct(withFriends.flatMap((g) => g.r.a.filter((id) => social.people[id]?.friend))).length;
      moments.push(chronicleMoment('friends', t('好友同行', 'With friends'),
        t(`这个月，你与 ${friends} 位好友同队，合计 ${count(withFriends.length)}。`,
          `You teamed up with ${friends} friend${friends === 1 ? '' : 's'} across ${count(withFriends.length)} this month.`), withFriends));
    }
  }
  const first = rows.at(-1);
  if (!moments.some((e) => e.anchor === first)) {
    moments.push(chronicleMoment('opening', t('本月首战', 'First game of the month'), chronicleGame(first), [first]));
  }
  if (rows.length > 1 && !moments.some((e) => e.anchor === rows[0])) {
    moments.push(chronicleMoment('closing', t('本月最后一战', 'Last game of the month'), chronicleGame(rows[0]), [rows[0]]));
  }
  return chronicleSequence(moments, order);
}

function chronicleFacts() {
  const periods = Array.from({ length: 12 }, (_, index) => ({ index, rows: [], firsts: [] }));
  const ascending = games.slice().reverse();
  const order = new Map(ascending.map((g, index) => [g, index]));
  for (const g of games) periods[monthOf(g)].rows.push(g);
  const annual = [];
  function mark(g, kind, title, line = chronicleGame(g), cue) {
    const event = chronicleMoment(kind, title, line, [g], g, cue);
    annual.push(event);
    periods[monthOf(g)].firsts.push({ ...event, also: [] });
  }
  mark(firstGame, 'first', t('年度首战', 'The first match'));
  const win = ascending.find((g) => g.s?.won === 1);
  if (win) mark(win, 'win', t('年度首胜', 'First win'), undefined, 'dance');
  const together = ascending.find((g) => g.r?.a.some((id) => social.people[id]?.friend));
  if (together) mark(together, 'together', t('首次与好友同队', 'First game with friends'));
  const clean = ascending.find((g) => g.s?.seconds >= recordMinSeconds && g.s.won === 1 && g.s.deaths === 0);
  if (clean) mark(clean, 'clean', t('首次零阵亡获胜', 'First deathless win'), undefined, 'dance');
  const modes = new Set(), roster = new Set();
  for (const [i, g] of ascending.entries()) {
    const family = queueOf(g).Mode;
    if (modes.size && !modes.has(family)) {
      const mode = modeList.find((m) => m.Key === family) || queueOf(g);
      mark(g, 'mode', t(`初探${escapeText(modeName(mode))}`, `First ${escapeText(modeName(mode))} game`));
    }
    modes.add(family);
    if (i) {
      const before = ascending[i - 1].date;
      const gap = (Date.parse(g.date) - Date.parse(before)) / 86400000;
      if (gap >= 14) mark(g, 'gap', t(`相隔 ${gap} 天再见`, `Back after ${gap} days`),
        t(`上一次是${date(before)}。这天，你用${memoirName(g.c)}再次登场。`,
          `Your previous match was on ${date(before)}. You returned with ${memoirName(g.c)}.`));
    }
    if ([10, 50, 100, 250, 500].includes(i + 1) || (i + 1) % 1000 === 0)
      mark(g, 'games', t(`第 ${fmt(i + 1)} 场`, `Match ${fmt(i + 1)}`));
    if (!roster.has(g.c)) {
      roster.add(g.c);
      if ([10, 25, 50, 100, 150].includes(roster.size))
        mark(g, 'roster', t(`第 ${roster.size} 位英雄`, `Champion ${roster.size}`),
          t(`用上${memoirName(g.c)}，今年出场的英雄已达 ${roster.size} 位。`,
            `With ${memoirName(g.c)}, your roster reached ${roster.size} champions this year.`));
    }
  }
  if (lastGame !== firstGame) mark(lastGame, 'last', t('最近一战', 'Latest match'));
  annual.push(...chronicleRecords(games, true));
  const active = periods.filter((period) => period.rows.length);
  for (const [i, period] of active.entries()) {
    Object.assign(period, chronicleSummary(period.rows));
    const days = new Map();
    for (const g of period.rows) {
      if (!days.has(g.date)) days.set(g.date, []);
      days.get(g.date).push(g);
    }
    period.dates = [...days.values()].reverse().map((rows) => chronicleDay(rows));
    period.events = chronicleMonth(period, i ? active[i - 1] : null, period.firsts, order);
    // Keep every played month reachable from the annual rail, even in a quiet year.
    if (!annual.some((event) => monthOf(event.anchor) === period.index)) {
      const focus = period.events.find((e) => e.kind === 'favorite') || period.events[0];
      annual.push(chronicleMoment('month', t(`${months()[period.index]}的足迹`, `${months()[period.index]} in review`),
        t(`${count(period.rows.length)}对局，${period.champions.length} 位英雄，活跃了 ${period.active} 天。`,
          `${count(period.rows.length)} · ${period.champions.length} champion${period.champions.length === 1 ? '' : 's'} · ${period.active} active day${period.active === 1 ? '' : 's'}`),
        period.rows, focus.anchor));
    }
  }
  const events = chronicleSequence(annual, order);
  const milestones = new Map();
  for (const event of events) {
    const key = event.anchor.date;
    if (event.kind !== 'month' && !milestones.has(key)) milestones.set(key, event);
  }
  for (const period of active) {
    for (const day of period.dates) {
      day.milestone = milestones.get(day.anchor.date);
      if (day.milestone) day.anchor = day.milestone.anchor;
    }
  }
  return { periods, active, annual: { ...chronicleSummary(games), events } };
}
