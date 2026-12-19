// Story chapters use the same local match set as the explorer.
const story = $('#story');
const firstGame = games.at(-1),
  lastGame = games[0];
const withStats = (list, ...keys) => list.filter((g) => keys.every((k) => Number.isFinite(g.s?.[k])));
const sum = (list, k) => list.reduce((n, g) => n + (g.s?.[k] ?? 0), 0);
const pct = (n, total) => (total ? ((100 * n) / total).toFixed(1) + '%' : '—');
const rate = (list) => {
  const known = withStats(list, 'won');
  return pct(sum(known, 'won'), known.length);
};
const rateLine = (list) =>
  withStats(list, 'won').length ? ' · ' + t('胜率 ', 'Win rate ') + rate(list) : '';
const kdaRatio = (list) => {
  const rows = withStats(list, 'kills', 'assists', 'deaths');
  return rows.length
    ? (sum(rows, 'kills') + sum(rows, 'assists')) / Math.max(1, sum(rows, 'deaths'))
    : null;
};
const kda = (list) => kdaRatio(list)?.toFixed(2) ?? '—';
const score = (g) =>
  withStats([g], 'kills', 'deaths', 'assists').length ? [g.s.kills, g.s.deaths, g.s.assists].join(' / ') : '';
const clock = (g) => pad(g.hour) + ':' + (data.Anonymous ? 'xx' : pad(g.minute));
const duration = (s) => Math.floor(s / 60) + ':' + pad(s % 60);
const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// Arena matches end with a placement. Every other mode has a plain result.
const outcome = (g) =>
  g.s?.placement
    ? t(`第 ${g.s.placement} 名`, ordinal(g.s.placement))
    : g.s?.won === 1
      ? t('胜利', 'Win')
      : g.s?.won === 0
        ? t('失利', 'Loss')
        : '';
const record = (key, list = games) =>
  list.reduce((best, g) => Number.isFinite(g.s?.[key]) && (!best || g.s[key] > best.s[key]) ? g : best, undefined);
const known = withStats(games, 'won');
const timed = withStats(games, 'seconds');
const active = days(games);
const hours = values(games, 24, (g) => g.hour);
const peakHour = hours.indexOf(Math.max(...hours));
const peakMonth = monthly.indexOf(Math.max(...monthly));
const byDay = new Map();
for (const g of games) byDay.set(g.date, (byDay.get(g.date) ?? 0) + 1);
const [busyDay, busyCount] = [...byDay].sort((a, b) => b[1] - a[1])[0];
const coreID = ranks.c[0]?.[0],
  coreGames = games.filter((g) => g.c === coreID);
const hasSignature = coreGames.length >= 2 && coreGames.length > (ranks.c[1]?.[1] || 0);
// Match the numeric game ID. Localized labels and asset aliases can differ.
function splash(id, fallback = modeTheme.art) {
  const name = data.ChampionArt?.[id];
  if (name && Object.hasOwn(data.Art, name)) return name;
  return data.Catalog['c' + id]?.[2] ? 'c' + id : fallback;
}
const mostPaired = () => {
  const pairs = new Map();
  for (const g of games) {
    const picks = distinct(g.a)
      .filter((id) => data.Catalog['a' + id]?.[0].trim() && data.Catalog['a' + id][1].trim())
      .sort((a, b) => a - b);
    picks.forEach((v, i) =>
      picks.slice(i + 1).forEach((w) => {
        const key = v + '-' + w;
        if (!pairs.has(key)) pairs.set(key, { ids: [v, w], matches: [] });
        pairs.get(key).matches.push(g);
      }),
    );
  }
  return [...pairs.values()].sort((a, b) => b.matches.length - a.matches.length)[0];
};
const duo = mostPaired();
const roleRanks = Object.entries(
  games.reduce((groups, g) => {
    (groups[data.Roles[g.c] || 'other'] ??= []).push(g);
    return groups;
  }, {}),
)
  .filter(([k]) => k !== 'other')
  .sort((a, b) => b[1].length - a[1].length);
const totalPicks = games.reduce((n, g) => n + g.a.length, 0);
const augmentGames = games.filter((g) => g.a.some((id) => id > 0) || ['mayhem', 'arena'].includes(queueOf(g).Pace));
const bestRun = () => {
  let current = [],
    best = [];
  for (const g of [...games].reverse()) {
    if (g.s?.won !== 1) {
      current = [];
      continue;
    }
    current.push(g);
    if (current.length > best.length) best = current;
  }
  return best;
};
const streak = bestRun();
const fig = (n, unit = '') => `<div class="figure">${n}<span>${unit}</span></div>`;
const line = (words) => `<p class="storyline">${words}</p>`;
const note = (words) => `<p class="note">${words}</p>`;
const stats = (rows) =>
  `<div class="statline">${rows.map(([n, s]) => `<div><strong>${n}</strong><span>${s}</span></div>`).join('')}</div>`;
const grid = (rows, icons = []) =>
  `<div class="sheet">${rows.map(([n, s], i) =>
    `<div>${icons[i] ? glyph(medalPaths[icons[i]]) : ''}<b>${n}</b><span>${s}</span></div>`).join('')}</div>`;
const pick = (k, id, sub = '') =>
  `<button data-key="${k}" data-id="${id}" class="pick">${image(k, id)}<span>${label(k, id)}<small>${sub}</small></span></button>`;
const board = (list, key, size, ranked = false) =>
  `<div class="board${ranked ? ' ranked' : ''}">${group(list, key)
    .slice(0, size)
    .map(([id, n], i, leaders) => {
      const entries = list.filter((g) => [].concat(g[key]).includes(id));
      const meter = ranked ? `<i class="rank-meter" aria-hidden="true" style="--level:${(100 * n) / leaders[0][1]}%"></i>` : '';
      return `<button data-key="${key}" data-id="${id}" class="pick">${ranked ? `<b>${pad(i + 1)}</b>` : ''}${image(key, id)}<span>${label(key, id)}<small>${count(n)}${key === 'c' ? rateLine(entries) : ''}</small>${meter}</span></button>`;
    })
    .join('')}</div>`;
const iconStrip = (g, key) =>
  g[key].length
    ? `<div class="strip"><span>${menu()[key]}</span>${g[key].map((id) => `<button data-key="${key}" data-id="${id}" title="${label(key, id)}" aria-label="${label(key, id)}">${image(key, id)}</button>`).join('')}</div>`
    : '';
const gameCard = (g) =>
  `<div class="gamecard">${pick('c', g.c, [date(g.date) + ' ' + clock(g), queueLabel(g), outcome(g), score(g)].filter(Boolean).join(' · '))}${iconStrip(g, 'a')}${iconStrip(g, 'i')}</div>`;
const metrics = () => [
  [fmt(games.length), t('对局', 'Matches')],
  [rate(games), t('胜率', 'Win rate')],
  [kda(games), 'KDA'],
  [active.length, t('活跃天数', 'Active days')],
  [ranks.c.length, t('使用英雄', 'Champions')],
  hasAugments ? [ranks.a.length, t('符文种类', 'Augments')] : [ranks.i.length, t('装备种类', 'Items')],
];
function chapters() {
  const all = [];
  let section = 0;
  const add = (id, art, layout, title, heading, lead, detail = '', cue = 'idle', subject) =>
    all.push({ id, section, art, layout, title, heading, lead, detail, cue, subject, ...duoScene(id) });
  const n = games.length,
    wins = sum(known, 'won'),
    hrs = (sum(timed, 'seconds') / 3600).toFixed(1);
  const focus = storyFocus();
  const range = firstGame.date === lastGame.date
    ? date(firstGame.date)
    : date(firstGame.date) + ' – ' + date(lastGame.date);
  const smallStats =
    withStats(games, 'won', 'kills', 'assists').length === n
      ? [
          [rate(games), t('胜率', 'Win rate')],
          [fmt(sum(games, 'kills')), t('总击杀', 'Kills')],
          [fmt(sum(games, 'assists')), t('总助攻', 'Assists')],
        ]
      : metrics().slice(3);
  if (['mayhem', 'ranked', 'arena', 'normal', 'classic', 'bots', 'clash'].includes(view.Key)) {
    smallStats[2] = modeMetric();
  }
  add(
    'cover',
    modeTheme.art,
    'cover',
    data.Year + '　/　' + modeOverture(),
    storyHeading(focus, t(`我的${view.Short[1]}<br>年度报告`, `Your year<br>in ${view.Short[0]}`)),
    fig(fmt(n), t('场', n === 1 ? 'game' : 'games')) +
      line(storyOpening(focus)) +
      note(`${reportLabel()}　·　${range}`) +
      stats(smallStats),
  );
  addLetter(add);
  const first = label('c', firstGame.c);
  add(
    'first',
    splash(firstGame.c, 'Braum'),
    'record',
    t('故事的开始', 'The first match'),
    date(firstGame.date),
    line(
      t(
        `${clock(firstGame)}，你用<b>${first}</b>打下了记录里的第一场${gameNoun()}。`,
        `At ${clock(firstGame)}, <b>${first}</b> joined you for your first recorded match.`,
      ),
    ) +
      (timed.length
        ? fig(hrs, t('小时', 'hours')) +
          line(
            t(
              `这是你在 ${count(timed.length)}${gameNoun()}里的总时长，平均每场 <b>${duration(Math.round(sum(timed, 'seconds') / timed.length))}</b>。`,
              `Total time in ${count(timed.length)}, averaging <b>${duration(Math.round(sum(timed, 'seconds') / timed.length))}</b> per match.`,
            ),
          )
        : ''),
    gameCard(firstGame),
  );
  addModeChapter(add);
  addModeStory(add);
  if (known.length) {
    const placed = withStats(games, 'placement');
    const tally = (k) => (withStats(games, k).length ? fmt(sum(games, k)) : '—');
    add(
      'score',
      'Leona',
      'number',
      t('战绩总览', 'Your scoreline'),
      wins ? t('赢下了这些瞬间', 'Victories to remember') : modeName(),
      fig(fmt(wins), t('场胜利', 'wins')),
      grid([
        [rate(games), t('胜率', 'Win rate')],
        [kda(games), 'KDA'],
        view.Key === 'arena' && placed.length
          ? [placed.filter((g) => g.s.placement === 1).length, t('第一名', '1st places')]
          : [tally('pentas'), t('五杀', 'Pentakills')],
        [tally('kills'), t('击杀', 'Kills')],
        [tally('deaths'), t('阵亡', 'Deaths')],
        [tally('assists'), t('助攻', 'Assists')],
      ], ['flag', 'target', 'crown', 'spark', 'shield', 'star']) +
        (withStats(games, 'damage').length
          ? note(t('对英雄伤害', 'Champion damage') + ' · ' + fmt(sum(games, 'damage')))
          : ''),
    );
  }
  const late = games.filter((g) => g.hour < 5);
  add(
    'clock',
    'Ekko',
    'timeline',
    t('生物钟', 'On the clock'),
    t('几点再来一局？', 'One more game?'),
    fig(pad(peakHour) + ':00', t('开局高峰', 'peak hour')),
    timeline(
      hours,
      hours.map((_, i) => pad(i)),
      peakHour,
    ) +
      line(
        t(
          `有 <b>${late.length}</b> 场从凌晨 0 点到 5 点之间开始。`,
          `You started <b>${count(late.length)}</b> between midnight and 5 am.`,
        ),
      ),
  );
  add(
    'calendar',
    'Aurora',
    'timeline',
    t('年历', 'Calendar'),
    t('最热闹的日子', 'Your busiest day'),
    line(t(`${date(busyDay)}，你一共打了`, `On ${date(busyDay)}, you played`)) +
      fig(busyCount, t('场' + gameNoun(), 'matches')),
    timeline(monthly, months(), peakMonth) +
      line(
        t(
          `打得最多的是 <b>${months()[peakMonth]}</b>，共 <b>${monthly[peakMonth]}</b> 场。`,
          `<b>${months()[peakMonth]}</b> was busiest with <b>${count(monthly[peakMonth])}</b>.`,
        ),
      ) +
      `<div class="chronicle-links">${chronicleLink(peakMonth, 'more')}<button data-day="${busyDay}" class="more">${t('回看这一天', 'Explore this day')} →</button></div>`,
  );

  section = 1;
  if (hasSignature) {
    const core = label('c', coreID);
    const personal = record('kills', fullGames.filter((g) => g.c === coreID));
    add(
      'signature',
      splash(coreID, modeTheme.art),
      'hero',
      t('你的本命英雄', 'Your signature champion'),
      core,
      line(signatureLine(core)) +
        pick('c', coreID, count(coreGames.length) + rateLine(coreGames) + ' · ' + kda(coreGames) + ' KDA') +
        (personal
          ? line(
              t('击杀最多的一场', 'Most kills in one game') +
                '　<b>' +
                (score(personal) || personal.s.kills) +
                '</b>',
            )
          : '') +
        (group(coreGames, 'a').length
          ? note(t('你最常搭配的强化符文', 'Your most frequent augments')) + board(coreGames, 'a', 4)
          : group(coreGames, 'i').length
            ? note(t('你最常带到终局的装备', 'Your most frequent final items')) + board(coreGames, 'i', 4)
            : ''),
    );
  }
  if (ranks.c.length >= 2) {
    add(
      'roster',
      splash(coreID, 'Sylas'),
      'ranking',
      t('英雄出场榜', 'Champion pool'),
      t('陪你最久的英雄', 'Your regulars'),
      line(
        t(
          `这一年，你一共用过 <b>${ranks.c.length}</b> 位英雄。`,
          `You played <b>${ranks.c.length}</b> different champions this year.`,
        ),
      ),
      board(games, 'c', 5, true),
    );
  }
  if (roleRanks.length > 1) {
    const titles = {
      mage: t('法师', 'Mage'),
      support: t('辅助', 'Support'),
      assassin: t('刺客', 'Assassin'),
      fighter: t('战士', 'Fighter'),
      tank: t('坦克', 'Tank'),
      marksman: t('射手', 'Marksman'),
    };
    add(
      'roles',
      'Nautilus',
      'ranking',
      t('英雄定位', 'Champion classes'),
      t('你最常玩', 'Your most played class') + ' · ' + titles[roleRanks[0][0]],
      '',
      `<div class="classes">${roleRanks.map(([role, list]) => `<div><div><b>${titles[role]}</b><span>${count(list.length)}${rateLine(list)}</span></div><i style="width:${(100 * list.length) / roleRanks[0][1].length}%"></i></div>`).join('')}</div>`,
    );
  }
  const recent = games.filter((g) => monthOf(g) >= monthOf(lastGame) - 2);
  if (recent.length < n && group(recent, 'c')[0]?.[1] >= 2) {
    add(
      'recent',
      splash(group(recent, 'c')[0][0], 'Ezreal'),
      'ranking',
      t('近期偏爱', 'Lately'),
      t('最近的心头好', 'Recent favourites'),
      line(
        t(
          `从 ${months()[Math.max(0, monthOf(lastGame) - 2)]} 到 ${months()[monthOf(lastGame)]}，你最常选这几位。`,
          `Your most played champions from ${months()[Math.max(0, monthOf(lastGame) - 2)]} to ${months()[monthOf(lastGame)]}.`,
        ),
      ),
      board(recent, 'c', 3, true) +
        stats([
          [recent.length, t('对局', 'Matches')],
          [rate(recent), t('胜率', 'Win rate')],
          [kda(recent), 'KDA'],
        ]),
    );
  }
  addStanding(add, 'Personal');
  addChampionCollection(add);
  section = 2;
  addAugmentCollection(add);
  if (totalPicks) {
    const favorite = ranks.a[0][1] > 1 && ranks.a[0][1] > (ranks.a[1]?.[1] || 0);
    add(
      'augments',
      'Ornn',
      'ranking',
      t('强化符文', 'Augments'),
      favorite ? t('你最爱的海克斯', 'Hard to pass up') : t('你的海克斯选择', 'Your augment picks'),
      fig(fmt(totalPicks), t('条记录', 'picks')) +
        line(
          t(
            favorite ? `你选过 <b>${ranks.a.length}</b> 种强化符文。每 <b>${(augmentGames.length / ranks.a[0][1]).toFixed(1)}</b> 场就能看到一次你的最爱。` : `你选择了 <b>${ranks.a.length}</b> 种强化符文。`,
            favorite ? `You took <b>${ranks.a.length}</b> different augments. Your top pick appeared once every <b>${(augmentGames.length / ranks.a[0][1]).toFixed(1)}</b> matches.` : `${ranks.a.length} distinct augment picks.`,
          ),
        ),
      board(games, 'a', 6),
    );
  }
  if (duo && duo.matches.length > 1) {
    const [a, b] = duo.ids;
    add(
      'pair',
      'TwistedFate',
      'comparison',
      t('符文搭档', 'Augment duo'),
      t('你的固定搭档', 'Better together'),
      fig(duo.matches.length, t('场同选', 'games together')),
      `<div class="board pair">${pick('a', a)}${pick('a', b)}</div>` +
        line(
          t(
            `你在 <b>${group(duo.matches, 'c').length}</b> 位英雄身上用过这套组合。`,
            `You played this pair on <b>${group(duo.matches, 'c').length}</b> different champions.`,
          ),
        ) +
        stats([
          [days(duo.matches).length, t('出现天数', 'Days seen')],
          [pct(duo.matches.length, augmentGames.length), t('出场占比', 'Frequency')],
        ]),
    );
  }

  addLabChapters(add);
  section = 3;
  const experiment = abyssExperiment();
  if (experiment) {
    const { mode, entries } = experiment;
    const [hero, top] = entries[0];
    const split = ([id, x]) => `<div class="encounter">${image('c', id)}<span><b>AP ${label('c', id)}</b>
      <small>${t(`队友 ${x.AllyAP} · 对手 ${x.EnemyAP}`, `Allies ${x.AllyAP} · Enemies ${x.EnemyAP}`)}</small></span>
      <strong>${x.AllyAP + x.EnemyAP} / ${x.Ally + x.Enemy}</strong></div>`;
    add(
      'ap', splash(hero), 'comparison',
      modeName(mode) + t(' · 法强出装', ' · AP builds'),
      'AP ' + label('c', hero),
      fig(top.AllyAP + top.EnemyAP, t('次相遇', 'encounters')) +
        (top.Self ? line(t(
          `你自己使用${label('c', hero)}的 ${count(top.Self)}里，${count(top.SelfAP)}选择了法强出装。`,
          `You built AP in ${top.SelfAP} of your ${count(top.Self)} as ${label('c', hero)}.`,
        )) : ''),
      entries.map(split).join(''),
    );
  }
  addStanding(add, 'Enemy');
  addStanding(add, 'Ally');
  addPerformance(add, 'loss');
  addPerformance(add, 'win');
  section = 4;
  addSocialChapters(add);
  addDuoChapter(add);
  section = 5;
  addModeRecord(add);
  const high = storyRecords.kills;
  if (high?.s.kills > 0) {
    add(
      'kills',
      splash(high.c, 'Katarina'),
      'record',
      t('单局纪录', 'Personal best'),
      t('杀出重围', 'On a rampage'),
      fig(high.s.kills, t('次击杀', 'kills')),
      gameCard(high) +
        (high.s.damage != null
          ? line(
              t(
                `这场你对英雄造成了 <b>${fmt(high.s.damage)}</b> 点伤害。`,
                `You dealt <b>${fmt(high.s.damage)}</b> damage to champions that game.`,
              ),
            )
          : ''),
    );
  }
  if (pentaGames.length) {
    const penta = storyRecords.pentas;
    const total = sum(pentaGames, 'pentas');
    const champions = group(pentaGames, 'c').length;
    const quadras = sum(games, 'quadras');
    add(
      'pentas',
      splash(penta.c, 'Yasuo'),
      'record',
      t('五杀时刻', 'Pentakills'),
      t('五杀！', 'Pentakill!'),
      fig(total, t('次五杀', total === 1 ? 'pentakill' : 'pentakills')) +
        line(pentakillLine(penta, pentaGames)),
      gameCard(penta) +
        note(
          t(
            `共用 ${champions} 位英雄拿到五杀。`,
            `You scored pentakills on ${champions} ${champions === 1 ? 'champion' : 'champions'}.`,
          ) + (quadras
            ? t(`另有 ${quadras} 次四杀。`, ` You also scored ${quadras} ${quadras === 1 ? 'quadra kill' : 'quadra kills'}.`)
            : ''),
        ),
      splash(penta.c, null) ? 'spell' : 'idle',
    );
  }
  const damage = storyRecords.damage;
  if (damage?.s.damage > 0) {
    const rated = withStats(games, 'topDamage', 'won'),
      top = rated.filter((g) => g.s.topDamage === 1);
    add(
      'damage',
      damage.c === 126 ? 'Jayce_2' : splash(damage.c, 'Jinx'),
      'record',
      t('火力全开', 'Full firepower'),
      t('伤害最高的一局', 'Your damage record'),
      fig(fmt(damage.s.damage), t('点伤害', 'damage')),
      gameCard(damage) +
        (top.length
          ? line(
              t(
                `你有 <b>${top.length}</b> 场对英雄伤害全场第一，胜率 <b>${rate(top)}</b>。`,
                `You led champion damage in <b>${top.length}</b> matches, winning <b>${rate(top)}</b> of them.`,
              ),
            )
          : ''),
      splash(damage.c, null) ? 'spell' : 'idle',
    );
  }
  if (streak.length >= 2) {
    add(
      'streak',
      splash(streak[0].c, 'Lux'),
      'number',
      t('连胜时刻', 'Winning streak'),
      t('手感正热', 'Unstoppable'),
      fig(streak.length, t('连胜', 'wins in a row')) +
        line(
          t(
            `从 ${date(streak[0].date)} ${clock(streak[0])} 开始，你用 <b>${group(streak, 'c').length}</b> 位英雄打出了记录里最长的连胜。`,
            `Starting ${date(streak[0].date)} at ${clock(streak[0])}, you played <b>${group(streak, 'c').length}</b> champions in your longest recorded winning streak.`,
          ),
        ),
      `<div class="ribbon">${streak
        .slice(0, 12)
        .map(
          (g) =>
            `<button data-key="c" data-id="${g.c}" title="${label('c', g.c)}" aria-label="${label('c', g.c)}">${image('c', g.c)}</button>`,
        )
        .join('')}</div>`,
      splash(streak[0].c, null) ? 'dance' : 'idle',
    );
  }

  addRecovery(add);
  addRecordWall(add);
  addCelebration(add);
  section = 6;
  addPersonality(add);
  const { name: identity, traits } = styleProfile();
  add(
    'card',
    coverArt(),
    'cover',
    t('你的年度名片', 'Your year in review'),
    identity,
    line(farewell()) + `<div class="profile-tags">${traits.map((x) =>
      `<button type="button" data-trait="${x.key}" aria-haspopup="dialog">${x.label}</button>`).join('')}</div>`,
    grid(metrics(), ['flag', 'crown', 'target', 'calendar', 'roster', 'hex']) +
      (hasSignature
        ? pick('c', coreID, t('本命英雄', 'Signature champion') + ' · ' + count(coreGames.length))
        : '') +
      note(`${data.Year} · ${range} · ${reportLabel()}` + (data.Anonymous
        ? ` · <button class="share-link" data-project-info aria-haspopup="dialog">${t('获取 LOLReport', 'Get LOLReport')}</button>`
        : '')),
  );
  return all;
}

let chapter = 0,
  deck = [],
  timer,
  lastWheel = 0,
  touchOrigin;
const glyph = (d, fill = 'none') =>
  `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const nextArrow = glyph('M4 12h16M13 5l7 7-7 7');
const prevArrow = glyph('M20 12H4m7 7-7-7 7-7');
const playShape = glyph('M7 4v16l13-8z', 'currentColor');
const pauseShape = glyph('M6 4h3v16H6zM15 4h3v16h-3z', 'currentColor');
function renderStory(direction = 0) {
  const editions = storyEditions();
  deck = editions[storyEdition];
  chapter = Math.min(chapter, deck.length - 1);
  drawChapter(direction);
}

// Paging can reuse localized content until language, privacy or a record selection changes.
function drawChapter(direction, paging = false) {
  const prior = paging && direction && motionEnabled() ? outgoingFrame() : null;
  resetMotion();
  const slide = deck[chapter],
    end = chapter === deck.length - 1;
  storyBookmarks[storyEdition] = chapter;
  story.dataset.edition = storyEdition;
  story.dataset.chapter = slide.id;
  story.dataset.art = slide.art;
  story.dataset.cue = slide.cue;
  if (slide.partner) story.dataset.partner = String(slide.partner);
  else delete story.dataset.partner;
  story.toggleAttribute('data-centered', imageFocus(slide.art) <= 57);
  story.style.setProperty('--focus', imageFocus(slide.art) + '%');
  story.style.setProperty('--mobile-focus', imageFocus(slide.art) + '%');
  story.className = 'layout-' + slide.layout + (chapter === 0 ? ' opening' : '');
  story.style.setProperty('--art', sceneImage(slide.art));
  const scene = storyScenes[slide.section];
  story.toggleAttribute('data-same-scene', story.dataset.scene === scene.key);
  story.dataset.scene = scene.key;
  const light = { damage: '#ff977e', clock: '#a4d5ff', partners: '#ffd3a0', friends: '#ffd3a0' };
  const hue = combined ? scene.light : `color-mix(in srgb, ${modeTheme.accent} 70%, ${scene.light})`;
  story.style.setProperty('--light', light[slide.id] || hue);
  story.innerHTML = `${sceneBackdrop(scene, slide)}
 <div class="story-progress">${deck.map((v, i) => `<button ${i && v.section !== deck[i - 1].section ? 'data-section-start' : ''} data-jump="${i}" class="${i <= chapter ? 'passed' : ''}" aria-label="${pad(i + 1)} · ${v.title}" title="${v.title}" ${i === chapter ? 'aria-current="step"' : ''}></button>`).join('')}</div>
 <div class="storybar"><button class="brand" data-page="overview" title="${overviewLabel()}" aria-label="${overviewLabel()}"><img alt="" src="${$('.top .brand img').src}">LOLReport</button>
 <div class="story-tools">${modeControl()}<button data-lang="${t('en', 'zh')}" aria-label="${t('Switch to English', '切换至中文')}">${glyph('M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18')}${t('EN', '中文')}</button>
 ${social.covered.length ? privacyControl() : ''}${motionControl()}${modelControl()}${audioControl()}${screenControl()}
 <button data-contents aria-haspopup="dialog" aria-controls="guide" aria-label="${t('章节目录', 'Contents')}">${glyph('M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2')}<span>${t('章节目录', 'Contents')}</span></button>
 <button data-page="home" aria-label="${t('数据总览', 'My data')}">${glyph('M4 19V9m7 10V4m7 15v-7')}<span>${t('数据总览', 'My data')}</span></button></div></div>
 <div class="chapter" aria-live="polite" aria-atomic="true">${storySpread(storyPage(deck, chapter))}
 </div>
 <div class="story-actions">
 ${
   end
     ? `<button class="forward" data-poster="hero" aria-haspopup="dialog">${posterTitle()} ${glyph('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5')}</button><button class="more" data-jump="0">${t('再看一次', 'Replay')}</button>`
     : `<button class="forward" data-step="1">${storyForward(deck, chapter)} ${nextArrow}</button><button id="autoplay" class="round"></button>`
 }${slide.cue === 'spell' && data.IdleLibrary ? replayCastButton() : ''}</div>
 ${sectionLinks(deck, slide.section)}
 <div class="paging"><span>${pad(chapter + 1)} <i>/</i> ${pad(deck.length)}</span>
 <button class="round" data-step="-1" aria-label="${t('上一页', 'Previous')}" ${chapter ? '' : 'disabled'}>${prevArrow}</button>
 <button class="round" data-step="1" aria-label="${t('下一页', 'Next')}" ${end ? 'disabled' : ''}>${nextArrow}</button></div>`;
  updatePlay();
  const revealDelay = stageChapter(slide, direction, paging, prior);
  if (direction) revealMotion(story, direction, revealDelay);
}
function updatePlay() {
  const b = $('#autoplay');
  if (!b) return;
  b.innerHTML = timer ? pauseShape : playShape;
  b.title = timer ? t('暂停', 'Pause') : t('自动播放', 'Autoplay');
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-pressed', String(!!timer));
}
function stopPlay() {
  clearTimeout(timer);
  timer = null;
  updatePlay();
}
function schedulePage() {
  timer = setTimeout(() => {
    goTo(chapter + 1, true);
    if (timer) schedulePage();
  }, pageInterval());
}
function goTo(index, auto = false) {
  if (!auto || index >= deck.length - 1) stopPlay();
  if (index < 0 || index >= deck.length || index === chapter) return;
  const focus = document.activeElement,
    key = focus?.dataset.step;
  const sectionLink = focus?.dataset.sectionLink;
  const direction = Math.sign(index - chapter);
  chapter = index;
  drawChapter(direction, true);
  window.scrollTo(0, 0);
  if (key && focus.matches('button')) {
    const target =
      story.querySelector(`[data-step="${key}"]:not(:disabled)`) || story.querySelector('.forward');
    target?.focus({ preventScroll: true });
  } else if (sectionLink !== undefined) {
    story.querySelector('.section-links [aria-current]')?.focus({ preventScroll: true });
  }
}
story.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-contents')) openContents();
  if (b.dataset.bookend) openBookend(b.dataset.bookend);
  if (b.dataset.standings) showStandings(b.dataset.standings);
  if (b.dataset.metric) {
    stopPlay();
    recordChoice[b.dataset.side] = b.dataset.metric;
    renderStory();
    story.querySelector('[data-metric][aria-pressed=true]').focus({ preventScroll: true });
  }
  if (b.id === 'autoplay') {
    if (timer) stopPlay();
    else {
      schedulePage();
      updatePlay();
    }
  }
  if (b.dataset.step) goTo(chapter + Number(b.dataset.step));
  if (b.dataset.jump !== undefined) goTo(Number(b.dataset.jump));
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPlay();
});
document.addEventListener('keydown', (e) => {
  if (page !== 'story' || guide.open || popup.open || ceremony.open || memoir.open || chronicle.open || gallery.open || analysisPanel.open || comparePanel.open || vault.open || showcase.open || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key.toLowerCase() === 'c') {
    e.preventDefault();
    openContents();
    return;
  }
  const index = { ArrowLeft: chapter - 1, ArrowRight: chapter + 1, Home: 0, End: deck.length - 1 }[e.key];
  if (index !== undefined) {
    e.preventDefault();
    goTo(index);
  }
});
story.addEventListener(
  'touchstart',
  (e) => {
    touchOrigin = e.touches.length === 1 ? e.touches[0] : null;
  },
  { passive: true },
);
story.addEventListener(
  'touchend',
  (e) => {
    if (!touchOrigin || guide.open || popup.open || e.touches.length || e.target.closest('.timeline-chart'))
      return;
    const dx = touchOrigin.clientX - e.changedTouches[0].clientX,
      dy = touchOrigin.clientY - e.changedTouches[0].clientY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(chapter + Math.sign(dx));
    touchOrigin = null;
  },
  { passive: true },
);
story.addEventListener(
  'wheel',
  (e) => {
    if (
      e.ctrlKey ||
      guide.open ||
      popup.open ||
      Math.abs(e.deltaY) < 20 ||
      performance.now() - lastWheel < 750
    )
      return;
    const bottom = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    if (e.deltaY > 0 ? !bottom : window.scrollY > 1) return;
    lastWheel = performance.now();
    goTo(chapter + Math.sign(e.deltaY));
  },
  { passive: true },
);

