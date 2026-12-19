// The cover is a view of one year and mode. Never change the story deck or
// the report's filters to match the scenery or a featured moment.
function lobbyYearPair() {
  if (comparisonYears.length < 2) return;
  const { years, mode } = comparisonSelection(new URLSearchParams());
  const totals = years.map((year) => Object.values(comparison.Periods[year][mode] || {})
    .reduce((n, m) => n + m.Matches, 0));
  const delta = totals.every(Boolean) ? totals[1] - totals[0] : null;
  return { years, totals, delta };
}

function lobbyFacts() {
  const mix = combined ? modeMix() : null;
  const dominant = mix?.kind === 'dominant' && games.length >= 10 ? mix.played[0].m : null;
  const world = dominant || view;
  const options = [];
  function add(key, icon, title, caption, rows, action) {
    if (rows?.length || action) options.push({ key, icon, title, caption, rows, action });
  }
  const years = lobbyYearPair();
  if (years) {
    const { totals, delta } = years;
    const caption = delta == null ? t('查看历年记录', 'Explore both years') :
      t(`${fmt(totals[0])} 场 → ${fmt(totals[1])} 场`, `${fmt(totals[0])} → ${count(totals[1])}`);
    add('years', 'calendar', years.years.join(' → '), caption, null, 'data-compare');
  }
  const small = games.length < 10;
  const hero = (g) => g.c > 0 ? memoirName(g.c) : escapeText(modeName(queueOf(g)));
  const friend = social.partners[0];
  const together = () => {
    if (!friend || friend.ally.length < 2 || options.some((o) => o.key === 'duo')) return;
    const tied = friend.ally.length === social.partners[1]?.ally.length;
    add('duo', 'shield', tied ? t('并肩作战', 'Side by side') : t('最常同行的搭档', 'Most frequent teammate'),
      t(`一起打了 ${count(friend.ally.length)}`, `${count(friend.ally.length)} together`),
      friend.ally, `data-duo="${friend.id}"`);
  };
  if (!small && (combined || world.Key === 'clash') && social.together.length * 4 >= games.length * 3) together();

  // A mode can color the whole scene. Its records always come from that
  // mode alone, and all evidence uses the original newest-first objects.
  const scope = dominant ? mix.played[0].list : games;
  const pentas = fullGames.filter((g) => g.s.pentas > 0);
  const penta = () => {
    if (!pentas.length) return;
    const n = sum(pentas, 'pentas');
    const heroes = group(pentas, 'c').length;
    const caption = pentas.length === 1 ? hero(pentas[0]) + ' · ' + date(pentas[0].date) :
      t(`${heroes} 位英雄 · ${n} 次五杀`, `${heroes} ${heroes === 1 ? 'champion' : 'champions'} · ${n} pentakills`);
    add('pentas', 'crown', t('五杀时刻', 'Pentakill highlights'), caption, pentas);
  };
  if (world.Key === 'arena') {
    const placed = scope.filter((g) => Number.isInteger(g.s?.placement) && g.s.placement > 0);
    if (placed.length) {
      const best = Math.min(...placed.map((g) => g.s.placement));
      const rows = placed.filter((g) => g.s.placement === best);
      add('arena', 'crown', best === 1 ? t('竞技场夺冠', 'Arena wins') : t('竞技场最佳名次', 'Arena best'),
        t(`第 ${best} 名 · ${count(rows.length)}`, `Place ${best} · ${count(rows.length)}`), rows);
    }
  }
  if (world.Key === 'ranked') {
    if (!combined && !small) {
      const results = analysisGrowth(scope).measures.find((m) =>
        m.key === 'won' && m.first.rows.length >= 5 && m.last.rows.length >= 5);
      if (results) add('growth', 'peak', t('排位胜率变化', 'Ranked win rate'),
        analysisFormat('won', results.first.value) + ' → ' + analysisFormat('won', results.last.value),
        null, 'data-analysis="growth"');
    }
    const run = dominant ? longestRun([...scope].reverse(), 1) : streak;
    if (run.length > 1) add('ranked', 'flame', t('排位连胜', 'Ranked streak'),
      t(`${run.length} 连胜 · ${date(run[0].date)}`, `${run.length} wins · ${date(run[0].date)}`), [...run].reverse());
    const [main] = group(scope, 'c');
    if (main && main[1] > 1) {
      const rows = scope.filter((g) => g.c === main[0]);
      add('ranked-hero', 'roster', t('排位英雄', 'Ranked pick'), hero(rows[0]) + ' · ' + count(rows.length), rows);
    }
  }
  if (world.Key === 'mayhem') {
    penta();
    const [pick] = group(scope, 'a');
    if (pick) add('augment', 'hex', t('海克斯印记', 'Hextech highlight'),
      label('a', pick[0]) + ' · ' + count(pick[1]), scope.filter((g) => g.a.includes(pick[0])));
  }
  if (combined && !dominant && !small) {
    const [shared] = crossoverChampions();
    if (shared) add('crossover', 'roster', t('跨模式英雄', 'Across modes'),
      hero(shared.rows[0]) + t(` · ${shared.modes.length} 种模式`, ` · ${shared.modes.length} modes`), shared.rows);
    else add('modes', 'roster', t('模式足迹', 'Mode mix'),
      t(`走过 ${mix.played.length} 种模式`, `${mix.played.length} modes played`), null, 'data-modes');
  }
  if (world.Key !== 'mayhem') penta();
  const metric = { aram: 'assists', brawl: 'damage' }[world.Key] || 'kills';
  const peaks = [...new Set([metric, 'damage', 'assists'])];
  // Prefer a second fact over restating the title of a single-mode page.
  if (!combined && ['aram', 'urf', 'brawl'].includes(view.Key)) peaks.push(peaks.shift());
  for (const key of peaks) {
    const g = record(key, fullGames);
    if (!g?.s[key]) continue;
    const title = { kills: t('单局最高击杀', 'Most kills'), damage: t('单局最高伤害', 'Most damage'),
      assists: t('单局最高助攻', 'Most assists') }[key];
    add(key, key === 'assists' ? 'shield' : 'target', title, hero(g) + ' · ' + fmt(g.s[key]),
      fullGames.filter((row) => row.s?.[key] === g.s[key]));
    break;
  }
  together();
  if (options.length < 3) add('first', 'flag', t('年度首战', 'Opening game'),
    hero(firstGame) + ' · ' + date(firstGame.date), [firstGame]);

  // On sparse histories a single game can supply every headline. Show it
  // once and leave the other statistics in the record wall.
  const picks = [];
  for (const item of options) {
    if (item.rows && picks.some((p) => p.rows?.length === item.rows.length &&
      p.rows.every((g, i) => g === item.rows[i]))) continue;
    picks.push(item);
    if (picks.length === 3) break;
  }
  if (!combined && picks.length > 1 && ['arena', 'augment', 'ranked'].includes(picks[0].key)) {
    picks.push(picks.shift());
  }
  return { world, picks, years };
}

function lobbyGreeting(profile, feature, example) {
  if (!feature && profile.symbol === 'social') {
    const shared = social.together;
    const nights = shared.filter((g) => g.hour < 5).length;
    if (profile.night && nights) return t(
      `这一年，你和好友并肩打了 <b>${count(shared.length)}</b>。<br>其中 <b>${count(nights)}</b> 是在午夜到凌晨五点之间开局的。`,
      `You played <b>${count(shared.length)}</b> with friends. <b>${fmt(nights)}</b> started between midnight and 5 AM.`,
    );
    const n = days(shared).length;
    return t(`这一年，有 <b>${n} 天</b>你和好友一起上线，共打了 <b>${count(shared.length)}</b>。`,
      `You shared <b>${count(shared.length)}</b> with friends across <b>${n} ${n === 1 ? 'day' : 'days'}</b>.`);
  }
  if (feature && bestFinish) {
    const n = arenaFinishes.filter((g) => g.s.placement === bestFinish.s.placement).length;
    const best = memoirName(bestFinish.c);
    return t(`${date(bestFinish.date)}，你和${best}一起打进了第 ${bestFinish.s.placement} 名。` +
      (n > 1 ? `这一年，你有 ${n} 次拿到这个名次。` : ''),
      `On ${date(bestFinish.date)}, you finished ${outcome(bestFinish)} with ${best}.` +
      (n > 1 ? ` You reached that place ${n} times.` : ''));
  }
  if (feature && view.Key === 'ranked' && streak.length >= 2) {
    const n = group(streak, 'c').length;
    return t(`从 ${date(streak[0].date)} 的${memoirName(streak[0].c)}开始，你用 ${n} 位英雄赢下了这波连胜。`,
      `You opened this run with ${memoirName(streak[0].c)} on ${date(streak[0].date)} and won with ${n} ${n === 1 ? 'champion' : 'champions'}.`);
  }
  return feature?.line || coverLine(profile, example);
}
