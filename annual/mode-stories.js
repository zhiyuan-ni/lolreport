// All lists contain references to matches in the selected year and mode.
// Buckets retain newest-first order for history. Only chart axes reverse it.
function crossoverChampions() {
  if (!combined) return [];
  return buckets(games.filter((g) => g.c > 0), (g) => g.c).map((rows) => ({
    id: rows[0].c, rows,
    modes: buckets(rows, (g) => queueOf(g).Mode).map((list) => ({ key: queueOf(list[0]).Mode, rows: list })),
  })).filter((hero) => hero.modes.length > 1)
    .sort((a, b) => b.modes.length - a.modes.length || b.rows.length - a.rows.length || a.id - b.id);
}

function modeMix(rows = modeRows().slice(1)) {
  const played = rows.filter((r) => r.list.length).sort((a, b) => b.list.length - a.list.length);
  const total = played.reduce((n, r) => n + r.list.length, 0);
  const first = played[0]?.list.length || 0;
  const tied = played.filter((r) => r.list.length === first);
  const kind = played.length < 2 ? 'single' : first * 5 >= total * 4 ? 'dominant'
    : first * 4 <= played[1].list.length * 5 ? 'close' : 'mixed';
  return { played, tied, total, kind };
}

function crossoverStory() {
  const heroes = crossoverChampions();
  if (!heroes.length) {
    // Separate champion pools still have a chronological story to tell.
    const arrivals = buckets([...games].reverse(), (g) => queueOf(g).Mode)
      .map((rows) => rows[0]).sort((a, b) => a.date.localeCompare(b.date) || games.indexOf(b) - games.indexOf(a));
    if (arrivals.length < 2) return;
    const last = arrivals.at(-1);
    const names = (g) => modeName(modeList.find((m) => m.Key === queueOf(g).Mode));
    const picks = arrivals.length <= 4 ? arrivals : [arrivals[0], ...arrivals.slice(-3)];
    return {
      title: t('年度足迹', 'Mode debuts'), heading: t('从第一场出发', 'First steps'),
      subject: { topics: ['mode-map'], matches: picks },
      hero: last.c, text: t(`从${names(firstGame)}到${names(last)}，你走过了 ${arrivals.length} 种模式。`,
        `From ${names(firstGame)} to ${names(last)}, you explored ${arrivals.length} modes.`),
      rows: picks.map((g) => ({ matches: [g], name: names(g), caption: label('c', g.c), value: date(g.date) })),
    };
  }
  const top = heroes[0];
  return {
    title: t('跨模式英雄', 'Across modes'), heading: t('换张地图，还是你', 'Familiar faces'),
    subject: { topics: ['champion-' + top.id] },
    hero: top.id,
    text: t(`${label('c', top.id)}陪你走过 ${top.modes.length} 种模式，合计 ${count(top.rows.length)}。`,
      `You played ${count(top.rows.length)} as ${label('c', top.id)} across ${top.modes.length} modes.`),
    rows: heroes.slice(0, 4).map(({ id, rows, modes }) => ({
      matches: rows, name: label('c', id), value: count(rows.length),
      caption: modes.map(({ key }) => modeName(modeList.find((m) => m.Key === key))).join(' · '),
      segments: modes.map(({ key, rows }) => [themeFor(key).accent, rows.length]),
    })),
  };
}

function hextechStory() {
  const hand = (g) => lab.facts.get(g);
  const complete = lab.withAug.filter((g) => hand(g).complete);
  const prismatic = complete.filter((g) => hand(g).prism >= 2);
  const uniqueBuilds = new Set(buckets(lab.builds, (g) => hand(g).items.join('-'))
    .filter((rows) => rows.length === 1).map(([g]) => g));
  const unusual = lab.builds.filter((g) => uniqueBuilds.has(g));
  const hands = lab.withAug.filter((g) => hand(g).a.length >= 2);
  const rows = [
    [lab.rolls, t('选择质变', 'Transmute picks'), 'a', (g) => hand(g).a.filter((id) => transmuteIDs.includes(id))],
    [prismatic, t('双棱彩及以上', 'Multiple prismatics'), 'a', (g) => hand(g).a.filter((id) => data.Collection.Tiers[id] === 'prismatic')],
    [hands, t('强化符文组合', 'Augment hands'), 'a', (g) => hand(g).a],
    [unusual, t('只见一次的核心出装', 'One-off core builds'), 'i', (g) => hand(g).items],
  ].filter(([list]) => list.length).map(([matches, name, key, ids]) => ({
    name, matches, value: count(matches.length), caption: label('c', matches[0].c),
    icons: ids(matches[0]).slice(0, 3).map((id) => image(key, id)).join(''),
  }));
  if (!rows.length) return;
  const example = rows[0].matches[0];
  return {
    title: t('海克斯实验', 'Hextech experiments'), heading: t('你的实验记录', 'Your experiments'),
    subject: { matches: [example] },
    hero: example.c,
    text: t(`${date(example.date)}，${label('c', example.c)}这一局的选择`, `Your picks as ${label('c', example.c)} on ${date(example.date)}`),
    picks: [...example.a.map((id) => image('a', id)), ...hand(example).items.map((id) => image('i', id))].join(''),
    rows,
  };
}

function rankedStory() {
  if (known.length < 2) return;
  const recent = known.slice(0, 20);
  const previous = known.slice(20, 40);
  const wins = sum(recent, 'won');
  const leaders = buckets(known.filter((g) => g.c > 0), (g) => g.c).slice(0, 3);
  const trend = previous.length >= 5
    ? t(`上一组 ${count(previous.length)}胜率 ${rate(previous)}，最近 ${count(recent.length)}胜率 ${rate(recent)}。`,
        `Win rate went from ${rate(previous)} in the prior ${previous.length} games to ${rate(recent)} in the last ${recent.length}.`)
    : t(`最近 ${count(recent.length)}排位，${wins} 胜 ${recent.length - wins} 负。`,
        `Your last ${recent.length} ranked games ended ${wins}W – ${recent.length - wins}L.`);
  return {
    title: t('排位走势', 'Ranked form'), heading: t('一路打到今天', 'Your ranked run'),
    subject: { topics: recent.length === known.length ? ['results'] : [] },
    text: trend, hero: leaders[0]?.[0].c, tape: [...recent].reverse(),
    rows: leaders.map((matches) => {
      const w = sum(matches, 'won');
      return { name: label('c', matches[0].c), matches,
        caption: t(`${w} 胜 ${matches.length - w} 负`, `${w}W · ${matches.length - w}L`),
        value: rate(matches), fraction: w / matches.length };
    }),
  };
}

function arenaStory() {
  if (!bestFinish) return;
  const podium = buckets(arenaFinishes, (g) => g.s.placement)
    .sort((a, b) => a[0].s.placement - b[0].s.placement);
  const wins = arenaFinishes.filter((g) => g.s.placement === 1).length;
  const p = social.partners[0];
  const text = t(`${count(arenaFinishes.length)}，${wins} 次第一名。最佳成绩是${label('c', bestFinish.c)}的${outcome(bestFinish)}。`,
    `${count(arenaFinishes.length)} · ${wins} first-place ${wins === 1 ? 'finish' : 'finishes'}. Your best was ${outcome(bestFinish)} as ${label('c', bestFinish.c)}.`);
  return {
    title: t('擂台名次', 'Arena placements'), heading: t('站上擂台', 'Your finishes'), text, hero: bestFinish.c,
    subject: { matches: [bestFinish] },
    placements: podium,
    rows: p ? [{ matches: p.ally, name: nick(p), caption: t('同队搭档', 'Arena teammate'),
      value: count(p.ally.length), mark: contactMark(p) }] : [],
  };
}

function teamStory() {
  const rows = social.partners.slice(0, 4).map((p) => ({
    name: nick(p), mark: contactMark(p), value: count(p.ally.length), matches: p.ally,
    caption: p.results.length ? t(`一起拿下 ${p.wins} 胜`, `${p.wins} wins together`) : t('同队', 'Same team'),
  }));
  if (!rows.length) return;
  return { subject: { topics: ['team'] }, title: t('冠军杯战队', 'Clash roster'), heading: t('队友到齐', 'On your team'),
    text: t(`你和 ${fmt(social.partners.length)} 位好友在冠军杯并肩作战，共 ${count(social.together.length)}。`,
      `You teamed up with friends in ${count(social.together.length)} of Clash.`),
    hero: social.together[0].c, rows };
}

function paceStory(key) {
  const metric = key === 'urf' ? 'kills' : 'damage';
  const pool = withStats(fullGames, metric).filter((g) => g.c > 0);
  if (!pool.length || !sum(pool, metric)) return;
  const pace = (rows) => sum(rows, metric) * 60 / sum(rows, 'seconds');
  const value = (rows) => metric === 'kills' ? pace(rows).toFixed(2) : fmt(Math.round(pace(rows)));
  const leaders = buckets(pool, (g) => g.c).sort((a, b) => pace(b) - pace(a)).slice(0, 4);
  const [title, heading] = {
    urf: [t('每分钟击杀', 'Kills per minute'), t('火力全开', 'At full speed')],
    aram: [t('团战节奏', 'Bridge fights'), t('大桥上的配合', 'On the bridge')],
    brawl: [t('每分钟伤害', 'Damage per minute'), t('林间的交锋', 'Forest skirmishes')],
  }[key];
  const assists = withStats(pool, 'assists');
  const unit = metric === 'kills' ? t('分均击杀', 'Kills/min') : t('分均英雄伤害', 'Damage/min');
  const summary = key === 'aram' && assists.length ? t(`${count(assists.length)}送出 ${fmt(sum(assists, 'assists'))} 次助攻。`,
    `${fmt(sum(assists, 'assists'))} assists in ${count(assists.length)}. `) : '';
  return { title, heading, hero: leaders[0][0].c, text: summary + unit + ' · ' + value(pool),
    rows: leaders.map((matches) => {
      const total = key === 'aram' ? withStats(matches, 'assists') : [];
      return { matches, name: label('c', matches[0].c), value: value(matches),
        caption: count(matches.length) + (total.length === matches.length
          ? t(` · ${sum(total, 'assists')} 次助攻`, ` · ${sum(total, 'assists')} assists`) : ''),
        fraction: pace(matches) / pace(leaders[0]) };
    }) };
}

function discoveryStory() {
  const firstPicks = buckets([...games].reverse().filter((g) => g.c > 0), (g) => g.c)
    .map((rows) => rows[0]).sort((a, b) => games.indexOf(a) - games.indexOf(b));
  if (!firstPicks.length) return;
  const latest = firstPicks[0];
  if (firstPicks.length === 1) {
    const matches = games.filter((g) => g.c === latest.c);
    const first = matches.at(-1), last = matches[0];
    if (matches.length < 2) return;
    return {
      subject: { topics: ['champion-' + latest.c], matches: [first, last] },
      title: t('匹配搭档', 'Normal games'), heading: label('c', latest.c), hero: latest.c,
      text: t(`从${date(first.date)}到${date(last.date)}，一起上场 ${count(matches.length)}。`,
        `${count(matches.length)} together, from ${date(first.date)} to ${date(last.date)}.`),
      rows: [[first, t('第一场', 'First game')], [last, t('最近一场', 'Latest game')]].map(([g, name]) =>
        ({ matches: [g], name, caption: date(g.date) + ' · ' + clock(g), value: outcome(g) || score(g) })),
    };
  }
  return {
    title: t('英雄探索', 'Champion discovery'), heading: t('新面孔登场', 'First appearances'),
    hero: latest.c, text: t(`这一年，你在匹配中用过 ${firstPicks.length} 位英雄，${ranks.c.filter(([, n]) => n === 1).length} 位只上场一次。`,
      `You tried ${firstPicks.length} champions in normal games. You played ${ranks.c.filter(([, n]) => n === 1).length} just once.`),
    subject: { topics: ['roster'] },
    debuts: firstPicks.slice(0, 8),
    rows: [],
  };
}

function practiceStory() {
  const rows = [];
  for (const [stat, name] of [['kills', t('最多击杀', 'Most kills')], ['assists', t('最多助攻', 'Most assists')],
    ['damage', t('最高伤害', 'Most damage')]]) {
    const best = record(stat, fullGames);
    if (!best?.s[stat]) continue;
    const matches = fullGames.filter((g) => g.s[stat] === best.s[stat]);
    rows.push({ matches, name, caption: label('c', best.c) + ' · ' + date(best.date), value: fmt(best.s[stat]) });
  }
  if (!rows.length) return;
  return { subject: { matches: rows.map((row) => row.matches[0]) },
    title: t('练习纪录', 'Practice records'), heading: t('练习的成果', 'Personal bests'),
    hero: rows[0].matches[0].c, text: t(`${count(games.length)}人机对战，你练习了 ${ranks.c.length} 位英雄。`,
      `You practiced with ${ranks.c.length} champions in ${count(games.length)}.`), rows };
}

function queueStory() {
  const teams = buckets(games, (g) => g.q);
  if (teams.length < 2) return;
  return {
    title: t('队列足迹', 'Queue history'), heading: t('换个玩法', 'Different rules'),
    text: t(`${count(games.length)}，${teams.length} 个队列。`, `${count(games.length)} across ${teams.length} queues.`),
    hero: teams[0][0].c, rows: teams.slice(0, 4).map((matches) => {
      const names = queueOf(matches[0]).Names || view.Names;
      return { matches, name: escapeText(t(names[1], names[0])), value: count(matches.length),
        caption: date(matches.at(-1).date) + ' – ' + date(matches[0].date), fraction: matches.length / games.length };
    }),
  };
}

function modeStory() {
  if (games.length < 2) return;
  const key = view.Key;
  if (combined) return crossoverStory();
  if (key === 'ranked') return rankedStory() || queueStory();
  if (key === 'mayhem') return hextechStory() || queueStory();
  if (key === 'arena') return arenaStory() || queueStory();
  if (key === 'normal') return discoveryStory();
  if (key === 'clash') return teamStory() || sessionStory();
  if (key === 'bots') return practiceStory() || queueStory();
  if (['aram', 'urf', 'brawl'].includes(key)) return paceStory(key) || queueStory();
  return queueStory() || sessionStory();
}

function sessionStory() {
  const groups = buckets(games, (g) => g.date);
  if (!groups.length) return;
  const [title, heading] = {
    clash: [t('赛程', 'Tournament days'), t('走进赛场', 'Match days')],
    classic: [t('经典战局', 'Classic sessions'), t('回到峡谷', 'Back on the Rift')],
    other: [t('特别场次', 'Special sessions'), t('换种玩法', 'Something different')],
  }[view.Key];
  return { subject: { topics: ['dates'] }, title, heading, hero: groups[0][0].c,
    text: t(`${active.length} 个对战日，${ranks.c.length} 位英雄，${count(games.length)}。`,
      `${count(games.length)} · ${active.length} active ${active.length === 1 ? 'day' : 'days'}`),
    rows: groups.slice(0, 4).map((matches) => ({
      matches, name: date(matches[0].date), value: count(matches.length),
      caption: group(matches, 'c').slice(0, 3).map(([id]) => label('c', id)).join(' · '),
    })) };
}

// A numeric index points into this render's list. No identities or match
// identifiers enter the control attributes or the URL.
function modeBoard(report) {
  const links = [];
  function button(title, matches, body, props = '') {
    const index = links.push({ title, matches }) - 1;
    return `<button data-mode-result="${index}" aria-haspopup="dialog" ${props}>${body}</button>`;
  }
  let graphic = '';
  if (report.tape) {
    const wins = sum(report.tape, 'won');
    graphic = `<div class="form-caption"><span>${date(report.tape[0].date)}</span>
      <b>${t(`${wins} 胜　${report.tape.length - wins} 负`, `${wins}W　${report.tape.length - wins}L`)}</b>
      <span>${date(report.tape.at(-1).date)}</span></div>
      <div class="form-tape">${report.tape.map((g) => {
        const name = [date(g.date), label('c', g.c), outcome(g)].join(' · ');
        return button(name, [g], ' ', `data-win="${g.s.won}" title="${name}" aria-label="${name}"`);
      }).join('')}</div>`;
  }
  if (report.placements) {
    const peak = Math.max(...report.placements.map((list) => list.length));
    graphic = `<div class="finish-chart">${report.placements.map((list) => {
      const place = outcome(list[0]);
      return button(place, list, `<b>${count(list.length)}</b><i style="--level:${list.length / peak}"></i><span>${place}</span>`);
    }).join('')}</div>`;
  }
  if (report.debuts) {
    graphic = `<div class="debut-label">${t('本年度首次登场 · 从近到远', 'First appearances · Latest first')}</div>
      <div class="debut-list">${report.debuts.map((g) => {
        const hero = label('c', g.c);
        return button(hero, [g], image('c', g.c) + `<b>${hero}</b><small>${date(g.date)}</small>`);
      }).join('')}</div>`;
  }
  const lines = report.rows.map((r) => {
    const bar = r.segments?.map(([color, n]) =>
      `<i style="background:${color};flex:${n}"></i>`).join('') ||
      (r.fraction != null ? `<i style="width:${100 * r.fraction}%"></i>` : '');
    const mark = r.mark || image('c', r.matches[0].c);
    return button(r.name, r.matches, `${mark}<span><b>${r.name}</b><small>${r.caption}</small>
      ${bar ? `<span class="mode-measure">${bar}</span>` : ''}</span>
      ${r.icons ? `<span class="mode-picks">${r.icons}</span>` : ''}<strong>${r.value}</strong>${nextArrow}`);
  });
  const html = `<div class="mode-board">${graphic}<div class="mode-lines">${lines.join('')}</div></div>`;
  return { html, links };
}

function modeStoryLead(report) {
  return line(report.text) + (report.picks ? `<div class="mode-loadout">${report.picks}</div>` : '');
}

function addModeStory(add) {
  const report = modeStory();
  if (!report) return;
  add('modeStory', splash(report.hero), 'ranking', report.title, report.heading,
    modeStoryLead(report), modeBoard(report).html, 'idle', report.subject);
}

function modeStoryOverview() {
  const report = modeStory();
  if (!report) return '';
  return `<section class="year-block mode-review">
    <div><small>${modeOverture()}</small><h2>${report.title}</h2>${modeStoryLead(report)}</div>
    ${modeBoard(report).html}</section>`;
}

document.addEventListener('click', (event) => {
  const item = event.target.closest('[data-mode-result]');
  if (!item) return;
  const report = modeStory();
  const link = report && modeBoard(report).links[Number(item.dataset.modeResult)];
  if (!link) return;
  stopPlay();
  detail('history', 0, link.matches, link.title);
});

// Match the queue on the AP comparison to the encounters it actually counts.
function abyssExperiment() {
  const sources = combined ? modeList : [view];
  const choices = [];
  for (const mode of sources) {
    if (!['aram', 'mayhem'].includes(mode.Key)) continue;
    const builds = mode.Builds || (!combined || mode.Key === 'mayhem' ? data.Builds : null);
    const hits = ([, x]) => x.AllyAP + x.EnemyAP;
    const entries = [22, 35].map((id) => [id, builds?.[id]])
      .filter((entry) => entry[1] && hits(entry) > 0)
      .sort((a, b) => hits(b) - hits(a));
    if (entries.length) choices.push({ mode, entries, hits: hits(entries[0]) });
  }
  return choices.sort((a, b) => b.hits - a.hits)[0];
}
