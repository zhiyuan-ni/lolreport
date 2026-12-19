// The collection level measures appearances in the current view only.
const memoirLevels = [1, 5, 10, 25, 50];

function memoirFacts(id) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const rows = games.filter((g) => g.c === id);
  if (!rows.length) return null;
  const level = memoirLevels.filter((n) => rows.length >= n).length;
  const known = rows.filter((g) => g.s?.won === 0 || g.s?.won === 1);
  const assisted = withStats(rows, 'assists');
  const scored = withStats(rows, 'kills', 'deaths', 'assists');
  const metrics = [{ label: t('出场', 'Games'), value: fmt(rows.length), rows }];
  if (known.length) metrics.push({ label: winLabel(), value: rate(known), rows: known });
  if (assisted.length) metrics.push({ label: t('总助攻', 'Total assists'), value: fmt(sum(assisted, 'assists')), rows: assisted });
  if (scored.length) metrics.push({ label: 'KDA', value: kda(scored), rows: scored });

  const full = rows.filter((g) => g.s?.seconds >= recordMinSeconds);
  const highlights = memoirHighlights(rows, full);
  const byKey = Object.fromEntries(highlights.map((h) => [h.key, h]));
  const milestones = memoirMilestones(rows, full, byKey);
  const [title, line] = memoirSignature(rows, byKey);
  return { id, rows, title, line, level, metrics, highlights, milestones };
}

function memoirHighlights(rows, full) {
  const highlights = [];
  const finishes = rows.filter((g) => queueOf(g).Mode === 'arena' &&
    Number.isInteger(g.s?.placement) && g.s.placement > 0);
  if (finishes.length) {
    const best = finishes.reduce((a, b) => a.s.placement <= b.s.placement ? a : b);
    highlights.push({ key: 'placement', label: t('竞技场最佳名次', 'Best Arena finish'), value: outcome(best),
      rows: finishes.filter((g) => g.s.placement === best.s.placement) });
  }
  for (const [key, label] of [
    ['pentas', t('单局五杀', 'Pentakills')],
    ['assists', t('单局助攻', 'Assists')],
    ['damage', t('对英雄伤害', 'Champion damage')],
    ['taken', t('承受伤害', 'Damage taken')],
    ['kills', t('单局击杀', 'Kills')],
    ['seconds', t('最长对局', 'Longest game')],
  ]) {
    const best = record(key, full);
    if (!best || best.s[key] <= 0) continue;
    const value = best.s[key];
    highlights.push({ key, label, value: key === 'seconds' ? duration(value) : fmt(value),
      rows: full.filter((g) => g.s[key] === value) });
  }
  const clean = full.filter((g) => g.s.won === 1 && g.s.deaths === 0);
  if (clean.length) highlights.push({ key: 'deaths', label: t('零阵亡获胜', 'Deathless wins'), value: fmt(clean.length), rows: clean });

  // An unknown result or short match interrupts the run. Keep every joint best.
  const runs = [];
  let run;
  for (const g of rows) {
    if (g.s?.won === 1 && g.s.seconds >= recordMinSeconds) {
      if (!run) runs.push(run = []);
      run.push(g);
    } else run = null;
  }
  const longest = runs.reduce((n, list) => Math.max(n, list.length), 0);
  if (longest >= 2) highlights.push({ key: 'streak', label: t('最长连胜', 'Win streak'), length: longest, value: fmt(longest),
    rows: runs.filter((list) => list.length === longest).flat() });
  return highlights;
}

function memoirMilestones(rows, full, byKey) {
  // A win or pentakill can coincide with either endpoint, even in a one-game year.
  const first = rows.at(-1), last = rows[0];
  const win = rows.findLast((g) => g.s?.won === 1);
  const penta = full.findLast((g) => g.s.pentas > 0);
  const [feat, name, key] = [
    [byKey.placement?.rows.findLast((g) => g.s.placement === 1), t('首次夺冠', 'First Arena title'), 'placement'],
    [byKey.deaths?.rows.at(-1), t('首次零阵亡获胜', 'First deathless win'), 'deaths'],
    [full.findLast((g) => g.s.topDamage === 1), t('首次输出登顶', 'First top damage'), 'damage'],
  ].find(([g]) => g) || [];
  const events = [];
  for (const g of [...rows].reverse()) {
    const labels = [];
    if (g === first) labels.push(t('初次登场', 'Debut'));
    if (g === win) labels.push(t('首胜', 'First win'));
    if (g === penta) labels.push(t('首次五杀', 'First pentakill'));
    if (g === feat) labels.push(g === win && key === 'deaths' ? t('零阵亡', 'Deathless') : name);
    if (g === last && g !== first) labels.push(t('最近登场', 'Latest game'));
    if (labels.length) events.push({ label: labels.join(' · '), value: date(g.date), rows: [g],
      key: g === penta ? 'pentas' : g === feat ? key : undefined });
  }
  const totals = values(rows, 12, monthOf);
  const peak = Math.max(...totals);
  if (peak >= 2 && totals.filter(Boolean).length > 1) {
    const tied = months().filter((_, i) => totals[i] === peak);
    const matches = rows.filter((g) => totals[monthOf(g)] === peak);
    const label = tied.length > 1 ? t('并列最活跃月', 'Busiest months') : t('最活跃月', 'Busiest month');
    const value = tied.length > 3 ? t(`${tied.length} 个月`, `${tied.length} months`) : tied.join(' · ');
    const index = events.findIndex((e) => e.rows[0].date >= matches.at(-1).date && e.rows[0] !== first);
    events.splice(index, 0, { label, value, rows: matches });
  }
  return events;
}

// Keep the headline safe for the anonymous collection card.
function memoirSignature(rows, byKey) {
  const firsts = byKey.placement?.rows.filter((g) => g.s.placement === 1).length;
  if (firsts) return [t('擂台之巅', 'Arena champion'),
    t(`你们一起拿下了 ${fmt(firsts)} 次竞技场第一名。`, firsts === 1 ? 'You took first place in Arena.' : `You won ${fmt(firsts)} Arena titles together.`)];
  if (byKey.pentas) {
    const n = byKey.pentas.rows[0].s.pentas;
    return [t('五杀时刻', 'Pentakill hero'), t(`最耀眼的那一局，你拿下了 ${n} 次五杀。`,
      n === 1 ? 'You landed a pentakill together.' : `You landed ${n} pentakills in a single game.`)];
  }
  if (byKey.streak?.length >= 3)
    return [t('势如破竹', 'On a roll'), t(`你们一起打出了 ${byKey.streak.value} 连胜。`,
      `Your best run together lasted ${byKey.streak.value} straight wins.`)];
  const modes = distinct(rows.map((g) => queueOf(g).Mode)).length;
  if (modes > 1) return [t('跨界搭档', 'World traveler'), t(`换了赛场，默契依旧。你们在 ${modes} 种模式中并肩作战。`,
    `You took this pick into ${modes} different modes.`)];
  if (byKey.deaths) {
    const n = byKey.deaths.rows.length;
    return [t('全身而退', 'Untouchable'), t(`有 ${count(n)}胜利，你从头到尾一次也没阵亡。`,
      n === 1 ? 'You won a game without a single death.' : `You won ${fmt(n)} games without a single death.`)];
  }
  const stats = ['assists', 'taken', 'damage', 'kills'].filter((key) => byKey[key]);
  // Compare each peak with the mode pace for that same match.
  function strength(key) {
    const g = byKey[key].rows[0];
    const pace = paceOf(g);
    const perMinute = key === 'assists' ? pace.assists / 10 : key === 'kills' ? 1 : pace[key];
    return g.s[key] * 60 / g.s.seconds / perMinute;
  }
  const key = stats.sort((a, b) => strength(b) - strength(a))[0];
  if (key) {
    const n = byKey[key].value;
    return {
      assists: [t('默契搭档', 'Playmaker'), t(`配合最默契的一局，你送出了 ${n} 次助攻。`,
        `Your best game for assists ended with ${n}.`)],
      taken: [t('坚实后盾', 'Frontline anchor'), t(`你曾在一局里扛下 ${n} 点伤害。`, `You absorbed ${n} damage in one game.`)],
      damage: [t('火力全开', 'Damage dealer'), t(`你曾在一局里对英雄造成 ${n} 点伤害。`, `You dealt ${n} champion damage in one game.`)],
      kills: [t('收割时刻', 'Finisher'), t(`最亮眼的一局，你拿到了 ${n} 次击杀。`, `Your single-game kill record was ${n}.`)],
    }[key];
  }
  return rows.length === 1
    ? [t('初次相遇', 'First encounter'), t('这是你们今年唯一的一次并肩作战。', 'You shared one game this year.')]
    : [t('熟悉身影', 'Familiar face'), t(`今年，你们一起打了 ${count(rows.length)}对局。`, `You shared ${count(rows.length)} this year.`)];
}
