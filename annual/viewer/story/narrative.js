// All narrative selections use the active mode's newest-first snapshot.
const letterTitle = () => t('年度来信', 'A letter from your year');

// Pair the existing pace-based title with one observed example of that style.
function profileGame(lead) {
  const metric = ['damage', 'deaths', 'assists', 'taken'][lead];
  if (!metric) return;
  const profile = styleProfile();
  if (!profile.combatTitle || profile.lead !== lead) return;
  const rows = profile.traits[0].matches;
  return lead === 1 ? rows.find((row) => row.s.deaths === 0) : record(metric, rows);
}
function profileHighlight(lead, g = profileGame(lead)) {
  if (!g) return '';
  const metric = ['damage', 'deaths', 'assists', 'taken'][lead];
  const hero = label('c', g.c);
  const value = fmt(g.s[metric]);
  const when = date(g.date);
  return [
    t(
      `${when}，你用${hero}打出 ${value} 点对英雄伤害。那一局，火力全开。`,
      `On ${when}, you dealt ${value} damage to champions as ${hero}.`,
    ),
    t(
      `${when}，你用${hero}打满 ${duration(g.s.seconds)}，一次也没有阵亡。`,
      `On ${when}, you played ${hero} for ${duration(g.s.seconds)} without a single death.`,
    ),
    t(
      `${when}那一局，你用${hero}送出 ${value} 次助攻。队友的高光里，也有你的身影。`,
      `On ${when}, you picked up ${value} assists as ${hero}. You were part of your teammates’ highlights, too.`,
    ),
    t(
      `${when}那一局，你用${hero}扛下了 ${value} 点伤害。`,
      `On ${when}, you absorbed ${value} damage as ${hero} in a single match.`,
    ),
  ][lead];
}

// The same short title introduces a mode on the cover and in the prologue.
function modeOverture() {
  const titles = {
    all: t('星光里的足迹', 'A year in orbit'),
    mayhem: t('海克斯实验室', 'Hextech lab'),
    aram: t('风雪同路', 'Side by side'),
    ranked: t('胜负之间', 'The climb'),
    normal: t('峡谷漫游', 'Rift diary'),
    arena: t('擂台之夜', 'In the ring'),
    clash: t('全队集结', 'Team colors'),
    classic: t('重返战场', 'Back to basics'),
    urf: t('火力全开', 'Overdrive'),
    brawl: t('林间交锋', 'Forest skirmish'),
    bots: t('练习日记', 'Practice day'),
    other: t('特别篇', 'Wild cards'),
  };
  return titles[view.Key] || titles.other;
}

// Use a mode-specific fact only when it is supported by this year's games.
// A partial set of results cannot be used to calculate a season average.
function openingLine() {
  const n = games.length;
  if (n === 1 && firstGame.c > 0)
    return t(
      `${date(firstGame.date)}，你和<b>${label('c', firstGame.c)}</b>在${modeName()}相遇。`,
      `On ${date(firstGame.date)}, you played <b>${label('c', firstGame.c)}</b> in ${modeName()}.`,
    );
  if (n === 1)
    return t(`${date(firstGame.date)}，你的${modeName()}故事从这里开始。`,
      `On ${date(firstGame.date)}, your ${modeName()} story began.`);
  if (combined) {
    const shared = crossoverChampions().length;
    if (shared) return t(
      `这一年，有 <b>${shared}</b> 位英雄陪你走过不止一种模式。`,
      `You played <b>${shared}</b> ${shared === 1 ? 'champion' : 'champions'} across more than one mode.`,
    );
    const { played } = modeMix();
    if (played.length > 1)
      return t(
        `从${date(firstGame.date)}开始，你走过了 <b>${played.length}</b> 种模式。`,
        `From ${date(firstGame.date)} onward, you explored <b>${played.length}</b> modes.`,
      );
  }
  if (view.Key === 'mayhem' && ranks.a.length) {
    const sets = new Set();
    for (const g of games) {
      const ids = distinct(g.a.filter((id) => id > 0));
      if (ids.length > 1) sets.add(ids.sort((a, b) => a - b).join('/'));
    }
    if (sets.size) return t(
      `重回大桥，你试出了 <b>${fmt(sets.size)}</b> 种不同的强化符文组合。`,
      `On the bridge, you tried <b>${fmt(sets.size)}</b> augment ${sets.size === 1 ? 'combination' : 'combinations'}.`,
    );
  }
  if (view.Key === 'ranked') {
    const winningDays = days(known.filter((g) => g.s.won === 1)).length;
    if (winningDays) return t(
      `翻开排位日历，有 <b>${winningDays}</b> 天留下了胜场。`,
      `You claimed a ranked win on <b>${winningDays}</b> ${winningDays === 1 ? 'day' : 'different days'}.`,
    );
  }
  if (view.Key === 'arena' && bestFinish) {
    const firsts = arenaFinishes.filter((g) => g.s.placement === 1).length;
    return firsts
      ? t(`你在擂台上 <b>${firsts}</b> 次拿到第一名。`,
        `You took first place <b>${firsts}</b> ${firsts === 1 ? 'time' : 'times'} in the ring.`)
      : t(`这次擂台之旅，你的最高名次是<b>${outcome(bestFinish)}</b>。`,
        `Your best finish in the ring was <b>${outcome(bestFinish)}</b>.`);
  }
  if (view.Key === 'clash') {
    return t(
      `从${date(firstGame.date)}开始，队伍在 <b>${active.length}</b> 个比赛日集结。`,
      `Starting on ${date(firstGame.date)}, you took the stage on <b>${active.length}</b> tournament ${active.length === 1 ? 'day' : 'days'}.`,
    );
  }
  if (view.Key === 'aram' && withStats(fullGames, 'kills', 'assists').length === n) {
    const takedowns = sum(fullGames, 'kills') + sum(fullGames, 'assists');
    if (takedowns) return t(
      `在风雪中的大桥上，你一共参与了 <b>${fmt(takedowns)}</b> 次击杀。`,
      `On the bridge, your kills and assists added up to <b>${fmt(takedowns)}</b> ${takedowns === 1 ? 'takedown' : 'takedowns'}.`,
    );
  }
  if (view.Key === 'normal' && firstGame.c > 0 && ranks.c.length > 1)
    return t(
      `从<b>${label('c', firstGame.c)}</b>开始，你带着 <b>${ranks.c.length}</b> 位英雄走进了峡谷。`,
      `Starting with <b>${label('c', firstGame.c)}</b>, you tried <b>${ranks.c.length}</b> champions on the Rift.`,
    );
  if (view.Key === 'bots' && coreGames.length > 1)
    return t(
      `翻开练习日记，<b>${label('c', coreID)}</b>的名字出现了 ${coreGames.length} 次。`,
      `Your practice log includes <b>${count(coreGames.length)}</b> with ${label('c', coreID)}.`,
    );
  if (view.Key === 'classic' && firstGame.c > 0)
    return t(
      `${date(firstGame.date)}，<b>${label('c', firstGame.c)}</b>陪你打响了经典模式的第一场。`,
      `Your first Classic match began with <b>${label('c', firstGame.c)}</b> on ${date(firstGame.date)}.`,
    );
  if (view.Key === 'urf' || view.Key === 'brawl') {
    const metric = view.Key === 'urf' ? 'kills' : 'damage';
    const total = sum(fullGames, metric);
    if (total > 0 && withStats(fullGames, metric).length === n) {
      const seconds = sum(fullGames, 'seconds');
      if (view.Key === 'urf') {
        const interval = Math.round(seconds / total);
        if (interval > 1)
          return t(`火力全开，平均每 <b>${fmt(interval)}</b> 秒拿下一次击杀。`,
            `At full speed, you averaged one kill every <b>${fmt(interval)}</b> seconds.`);
      } else if (total * 60 >= seconds) {
        const pace = fmt(Math.round(total * 60 / seconds));
        return t(`林间交锋，平均每分钟打出 <b>${pace}</b> 点对英雄伤害。`,
          `In the forest, you averaged <b>${pace}</b> damage to champions per minute.`);
      }
    }
  }
  if (view.Key === 'other' && severalQueues) {
    const queues = distinct(games.map((g) => g.q)).length;
    return t(
      `换个玩法，这一年你试了 <b>${queues}</b> 个不同的队列。`,
      `You tried <b>${queues}</b> different queues this year.`,
    );
  }
  if (n < 6 && ranks.c.length === n)
    return t(
      `<b>${n}</b> 位英雄，${n} 次不同的开场。`,
      `<b>${n}</b> champions. A different pick every time.`,
    );
  if (busyCount >= 3 && active.length === 1)
    return t(
      `这 ${count(n)}对局，全部发生在 <b>${date(busyDay)}</b>。`,
      `All ${count(n)} came on <b>${date(busyDay)}</b>.`,
    );
  return t(
    `这一年，你有 <b>${active.length}</b> 天在${view.Short[1]}里度过。`,
    `You played ${view.Short[0]} on <b>${active.length}</b> ${active.length === 1 ? 'day' : 'different days'}.`,
  );
}

function modeShareLine(rows) {
  const { played, tied, kind, total } = modeMix(rows);
  if (!played.length) return '';
  const { list, m } = played[0];
  const name = modeName(m);
  if (kind === 'single')
    return t(`你在<b>${name}</b>打了 ${count(list.length)}。`, `You played ${count(list.length)} in <b>${name}</b>.`);
  if (kind === 'dominant')
    return t(
      `这一年，你最常去的地方是<b>${name}</b>。${count(list.length)}，占全部对局的 <b>${modeShare(list.length, total)}</b>。`,
      `You played ${count(list.length)} in <b>${name}</b>. That’s <b>${modeShare(list.length, total)}</b> of all your games.`,
    );
  if (tied.length > 2)
    return t(
      `有 <b>${tied.length}</b> 种模式并列第一，每种都打了 ${count(list.length)}。`,
      `<b>${tied.length}</b> modes tied for first with ${count(list.length)} each.`,
    );
  const second = played[1];
  if (tied.length === 2)
    return t(
      `<b>${name}</b>与<b>${modeName(second.m)}</b>并列第一，各打了 ${count(list.length)}。`,
      `<b>${name}</b> and <b>${modeName(second.m)}</b> tied for first, with ${count(list.length)} each.`,
    );
  if (kind === 'close')
    return t(
      `两个赛场不相上下，<b>${name}</b> ${count(list.length)}，<b>${modeName(second.m)}</b> ${count(second.list.length)}。`,
      `Two modes ran close. You played ${count(list.length)} in <b>${name}</b> and ${count(second.list.length)} in <b>${modeName(second.m)}</b>.`,
    );
  return t(
    `你在 <b>${played.length}</b> 种模式间切换，最常回到<b>${name}</b>，共 ${count(list.length)}。`,
    `Of your <b>${played.length}</b> modes, you returned to <b>${name}</b> the most, playing ${count(list.length)}.`,
  );
}

function signatureLine(hero) {
  if (combined) {
    const most = buckets(coreGames, (g) => queueOf(g).Mode)[0];
    const main = modeList.find((m) => m.Key === queueOf(most[0]).Mode);
    if (main) {
      const mode = modeName(main);
      if (most.length === coreGames.length)
        return t(
          `和<b>${hero}</b>并肩的 ${count(coreGames.length)}，全在<b>${mode}</b>。`,
          `All ${count(coreGames.length)} with <b>${hero}</b> were in <b>${mode}</b>.`,
        );
      return t(
        `你和<b>${hero}</b>一起打了 ${count(coreGames.length)}，其中 <b>${count(most.length)}</b>在${mode}。`,
        `Of your ${count(coreGames.length)} with <b>${hero}</b>, <b>${most.length}</b> were in ${mode}.`,
      );
    }
  }
  const appearances = days(coreGames).length;
  return t(
    `从 ${date(coreGames.at(-1).date)} 那场开始，你在 <b>${appearances}</b> 天里选了 <b>${coreGames.length}</b> 次${hero}。`,
    `Since ${date(coreGames.at(-1).date)}, you’ve picked <b>${hero}</b> ${coreGames.length} times across ${appearances} ${appearances === 1 ? 'day' : 'days'}.`,
  );
}

function pentakillLine(first, matches) {
  const mode = queueOf(first).Mode;
  const oneMode = combined && sum(matches, 'pentas') > 1 && matches.every((g) => queueOf(g).Mode === mode);
  const name = oneMode && modeName(modeList.find((m) => m.Key === mode));
  const hero = label('c', first.c);
  if (name)
    return t(
      `你的五杀全部来自<b>${name}</b>。${date(first.date)}，<b>${hero}</b>为你拿下第一个。`,
      `Every pentakill came in <b>${name}</b>. Your first was on ${date(first.date)} with <b>${hero}</b>.`,
    );
  return t(
    `第一次五杀，是你在 <b>${date(first.date)}</b> 用<b>${hero}</b>拿下的。`,
    `Your first pentakill came on <b>${date(first.date)}</b> with <b>${hero}</b>.`,
  );
}

function addModeRecord(add) {
  if (bestFinish) {
    const ties = arenaFinishes.filter((g) => g.s.placement === bestFinish.s.placement);
    const hero = label('c', bestFinish.c);
    const when = date(bestFinish.date);
    add(
      'finish',
      splash(bestFinish.c),
      'record',
      t('竞技场高光', 'Arena highlight'),
      t('最佳名次', 'Best finish'),
      fig(outcome(bestFinish)) +
        line(t(
          `${when}，你用<b>${hero}</b>走到了这一步。`,
          `On ${when}, you reached this finish with <b>${hero}</b>.`,
        )),
      gameCard(bestFinish) + stats([
        [arenaFinishes.length, t('竞技场场次', 'Arena finishes')],
        [ties.length, t('达到最佳名次', 'Times at your best')],
      ]),
    );
    return;
  }
  if (view.Key !== 'aram' && styleProfile().lead !== 2) return;
  const game = storyRecords.assists;
  if (!game?.s.assists) return;
  add(
    'assists',
    splash(game.c),
    'record',
    t('单局助攻', 'Assists'),
    t('高光背后的你', 'Setting the stage'),
    fig(fmt(game.s.assists), t('次助攻', game.s.assists === 1 ? 'assist' : 'assists')) +
      line(t(
        `${date(game.date)}，你用<b>${label('c', game.c)}</b>打出了助攻最多的一局。`,
        `Your top assist game was on ${date(game.date)} with <b>${label('c', game.c)}</b>.`,
      )),
    gameCard(game),
  );
}

function letterGreeting(profile) {
  if (games.length === 1) return t('从这一局开始', 'One game to remember');
  if (games.length < 5) return t('短短几场，也值得记下', 'A few games to keep');
  if (profile.night) return t('写给深夜的你', 'To the night owl');
  if (peakHour < 12) return t('早安，召唤师', 'An early start');
  if (peakHour < 18) return t('午后的那一局', 'An afternoon ritual');
  return t('今晚，再来一局？', 'One more tonight?');
}

function rhythmLine(profile) {
  if (games.length < 5 && !(firstGame.c > 0))
    return t(
      `${date(firstGame.date)} ${clock(firstGame)}，从这场对局说起。`,
      `Your first entry came on ${date(firstGame.date)} at ${clock(firstGame)}.`,
    );
  if (games.length < 5) {
    return t(
      `${date(firstGame.date)} ${clock(firstGame)}，${label('c', firstGame.c)}陪你写下了第一笔。`,
      `Your first entry came on ${date(firstGame.date)} at ${clock(firstGame)}, playing ${label('c', firstGame.c)}.`,
    );
  }
  if (profile.night)
    return t(
      `${count(games.length)}里，${count(profile.late)}是在零点到清晨五点之间开局的。夜深了，你的故事还在继续。`,
      `You started ${fmt(profile.late)} of your ${fmt(games.length)} games between midnight and 5 am. For you, midnight was often just the beginning.`,
    );
  const peaks = hours.filter((n) => n === hours[peakHour]).length;
  if (peaks > 1)
    return t(
      `一天里有 ${peaks} 个时段并列最热闹，每个小时都开了 ${count(hours[peakHour])}。`,
      `You had ${peaks} peak hours, each with ${count(hours[peakHour])} starting then.`,
    );
  return t(
    `最常开局的时间是 ${pad(peakHour)} 点。这个钟点，见过你 ${count(hours[peakHour])}对局的开场。`,
    `Your busiest hour was ${pad(peakHour)}:00 to ${pad(peakHour)}:59, with ${count(hours[peakHour])} starting then.`,
  );
}

function championLine() {
  const size = coreGames.length;
  if (!coreID || ranks.c.reduce((total, [, n]) => total + n, 0) !== games.length) return '';
  if (size < 2) {
    if (games.length === 1)
      return t(
        '这一页只写这一局，下一页等你回来。',
        'One match fills this page. The next one can wait for you.',
      );
    if (games.length < 5) {
      const next = games.slice(0, -1).reverse().map((g) => label('c', g.c));
      const names = new Intl.ListFormat(t('zh-CN', 'en-US')).format(next);
      return t(`接着，<b>${names}</b>也登场了。`, `Next up, <b>${names}</b>.`);
    }
    return t(
      `${count(games.length)}，${ranks.c.length} 位英雄。每次登场，都是一张新面孔。`,
      `${count(games.length)}, ${ranks.c.length} champions. A different face every time.`,
    );
  }
  const hero = label('c', coreID);
  if (!hasSignature) {
    const ties = ranks.c.filter(([, n]) => n === size);
    return t(
      `包括<b>${hero}</b>在内，有 ${ties.length} 位英雄并列出场最多，各打了 ${count(size)}。`,
      `<b>${hero}</b> was one of ${ties.length} champions tied for the most games, with ${count(size)} each.`,
    );
  }
  const results = withStats(coreGames, 'won');
  const wins = sum(results, 'won');
  const first = date(coreGames.at(-1).date);
  const start = t(
    `从${first}算起，你和<b>${hero}</b>并肩打了 ${count(size)}。`,
    `Since ${first}, you’ve played ${count(size)} as <b>${hero}</b>.`,
  );
  if (!results.length) return start;
  const record = resultText(wins, results.length - wins);
  const sample =
    results.length === size
      ? t(`你们赢下了其中的 ${count(wins)}`, ` You won ${wins} of them`)
      : t(`你们的战绩是 ${record}`, ` Together you went ${record}`);
  if (results.length < 10) return start + sample + t('。', '.');
  const others = known.filter((g) => g.c !== coreID);
  const comparison =
    others.length >= 10
      ? t(
          `换成其他英雄时，你的胜率是 ${rate(others)}。`,
          ` On other champions, your win rate was ${rate(others)}.`,
        )
      : '';
  return (
    start +
    sample +
    t(`，胜率 <b>${rate(results)}</b>。`, `, a <b>${rate(results)}</b> win rate.`) +
    comparison
  );
}

function modeLine() {
  if (combined) {
    const { played, tied, kind } = modeMix();
    if (kind === 'single') return modeShareLine(played);
    if (kind === 'close' || tied.length > 1) {
      const start = played.find(({ m }) => m.Key === queueOf(firstGame).Mode);
      const end = played.find(({ m }) => m.Key === queueOf(lastGame).Mode);
      if (start && end && start !== end)
        return t(
          `第一场是<b>${modeName(start.m)}</b>，最近一场是<b>${modeName(end.m)}</b>。这一年，你玩过 ${played.length} 种模式。`,
          `You opened with <b>${modeName(start.m)}</b> and last played <b>${modeName(end.m)}</b>, exploring ${played.length} modes in all.`,
        );
      if (start)
        return t(
          `走过 ${played.length} 种模式，最后你又回到最初的<b>${modeName(start.m)}</b>。`,
          `You played ${played.length} modes and came back to the one you started with, <b>${modeName(start.m)}</b>.`,
        );
    }
    const { m, list } = played[0];
    const name = modeName(m);
    return t(
      `这一年，你玩过 ${played.length} 种模式。光是<b>${name}</b>，你就打了 ${count(list.length)}。`,
      `Your year spans ${played.length} modes. <b>${name}</b> alone accounts for ${count(list.length)}.`,
    );
  }
  if (view.Key === 'mayhem' && ranks.a.length) {
    const [id, n] = ranks.a[0];
    return t(
      `在你试过的 ${ranks.a.length} 种强化符文里，<b>${label('a', id)}</b>出现在 ${count(n)}对局中。`,
      `Of the ${ranks.a.length} distinct augment picks on record, <b>${label('a', id)}</b> appeared in ${count(n)}.`,
    );
  }
  if (view.Key === 'arena' && bestFinish) {
    if (games.length < 5 && fullGames.length > 1) {
      const longest = record('seconds', fullGames);
      const hero = label('c', longest.c);
      const time = duration(longest.s.seconds);
      return t(
        `打得最久的那场，你用<b>${hero}</b>在竞技场里坚持了 <b>${time}</b>。`,
        `Your longest Arena game lasted <b>${time}</b>. You played <b>${hero}</b> that game.`,
      );
    }
    const firsts = arenaFinishes.filter((g) => g.s.placement === 1).length;
    return firsts
      ? t(
          `你有 <b>${firsts}</b> 次站上最高领奖台。`,
          `You took first place <b>${firsts}</b> ${firsts === 1 ? 'time' : 'times'}.`,
        )
      : t(
          `${date(bestFinish.date)}，你和${label('c', bestFinish.c)}打到了<b>${outcome(bestFinish)}</b>，写下这份记录里的最佳名次。`,
          `On ${date(bestFinish.date)}, you finished <b>${outcome(bestFinish)}</b> with ${label('c', bestFinish.c)}, your best recorded placement.`,
        );
  }
  if (view.Key === 'clash' && social.together.length) {
    return t(
      `有 <b>${count(social.together.length)}</b>，你和如今的好友并肩作战。`,
      `You teamed up with a friend in <b>${count(social.together.length)}</b>.`,
    );
  }
  if (view.Key === 'ranked' && known.length) {
    const run =
      streak.length > 1
        ? t(
            `最长的 ${streak.length} 连胜，从 ${date(streak[0].date)} 开始。`,
            ` Your longest run of ${streak.length} wins began on ${date(streak[0].date)}.`,
          )
        : '';
    return (
      t(
        `你在排位里拿下了 <b>${count(sum(known, 'won'))}</b>胜利。`,
        `You won <b>${count(sum(known, 'won'))}</b> in ranked play.`,
      ) + run
    );
  }
  if (['normal', 'classic', 'bots'].includes(view.Key) && coreGames.length > 1) {
    const once = ranks.c.filter(([, n]) => n === 1).length;
    if (once)
      return t(
        `也有 ${once} 位英雄只来过一次。下次选人，要不要再给其中一位留个位置？`,
        `You also played ${once} ${once === 1 ? 'champion' : 'champions'} just once. Who deserves a second game?`,
      );
  }
  const metric = {
    aram: ['assists', t('助攻', 'assists')],
    urf: ['kills', t('击杀', 'kills')],
    brawl: ['damage', t('对英雄伤害', 'damage to champions')],
  }[view.Key];
  if (metric) {
    const [key, name] = metric;
    const valid = withStats(fullGames, key);
    if (key === 'assists' && valid.length > 1 && valid.length === games.length) {
      const total = sum(valid, key);
      const average = fmt(Math.round((total * 10) / valid.length) / 10);
      return t(
        `你为队友送上了 <b>${fmt(total)}</b> 次助攻，平均每局 <b>${average}</b> 次。`,
        `You recorded <b>${fmt(total)}</b> ${total === 1 ? 'assist' : 'assists'}, averaging <b>${average}</b> per match.`,
      );
    }
    if (valid.length)
      return t(
        `在 ${count(valid.length)}对局里，你合计打出 <b>${fmt(sum(valid, key))}</b> ${name}。`,
        `Across ${count(valid.length)}, you recorded <b>${fmt(sum(valid, key))}</b> ${name}.`,
      );
  }
  return games.length < 2
    ? ''
    : t(
        `${date(busyDay)}，你在${modeName()}留下了 <b>${count(busyCount)}</b>记录。`,
        `On ${date(busyDay)}, you played <b>${count(busyCount)}</b> in ${modeName()}.`,
      );
}

// One verifiable memory for the letter. Never infer a victory from a placement.
function letterMemory() {
  const again = openingChampionReturn();
  if (again) return { game: again, caption: t('重逢的那一局', 'A familiar pick') };
  if (bestFinish)
    return { game: bestFinish, caption: t('最佳名次', 'Best finish') + ' · ' + outcome(bestFinish) };
  const penta = fullGames.findLast((g) => g.s.pentas > 0);
  if (penta)
    return { game: penta, key: 'pentas', caption: t('记录里的首次五杀', 'First recorded pentakill') };
  if (view.Key === 'ranked' && streak.length >= 2)
    return {
      game: streak[0],
      caption: t(`${streak.length} 连胜的起点`, `Start of a ${streak.length}-win streak`),
    };
  const key = view.Key === 'aram' ? 'assists' : view.Key === 'urf' ? 'kills' : 'damage';
  const best = record(key, fullGames);
  if (best?.s[key] > 0) {
    const name = {
      damage: t('最高伤害', 'Most damage'),
      kills: t('最多击杀', 'Most kills'),
      assists: t('最多助攻', 'Most assists'),
    }[key];
    return { game: best, key, caption: name + ' · ' + fmt(best.s[key]) };
  }
  return { game: lastGame, caption: t('最近一场记录', 'Latest recorded game') };
}

function addLetter(add) {
  const profile = styleProfile();
  const { game, caption } = letterMemory();
  const short = games.length < 5;
  const lines = short ? [championLine(), modeLine()] : storyLetter();
  add(
    'letter',
    splash(game.c, coverArt()),
    'cover',
    letterTitle(),
    letterGreeting(profile),
    line(rhythmLine(profile)),
    `<article class="year-letter">
      <div class="letter-mark"><span>${modeKicker()}　/　${data.Year}</span>${icon('helmet')}</div>
      <h2>${games.length < 5 ? t('致那天的你', 'Dear summoner,') : t(`致${profile.name}`, `Dear ${profile.name},`)}</h2>
      ${lines.filter(Boolean).map((text) => `<p>${text}</p>`).join('')}
      <button data-memory aria-haspopup="dialog">${image('c', game.c)}<span><b>${short ? t('回看这一场', 'Revisit this match') : caption}</b>
      <small>${date(game.date)} · ${clock(game)} · ${label('c', game.c)}</small></span>${nextArrow}</button>
    </article>`,
  );
}

function farewell() {
  const first = label('c', firstGame.c);
  const last = label('c', lastGame.c);
  if (games.length === 1)
    return t(
      `${date(firstGame.date)}，${first}写下了第一行。下次见。`,
      `On ${date(firstGame.date)}, ${first} opened your story. See you next game.`,
    );
  const end =
    firstGame.c === lastGame.c
      ? t(
          `这份战绩的开头和结尾，都是<b>${first}</b>。`,
          `<b>${first}</b> was there for both your first and latest recorded games.`,
        )
      : active.length === 1
        ? t(
            `${date(firstGame.date)}，<b>${first}</b>开场，<b>${last}</b>收尾。`,
            `On ${date(firstGame.date)}, you opened with <b>${first}</b> and finished with <b>${last}</b>.`,
          )
        : t(
            `从${date(firstGame.date)}的<b>${first}</b>，到${date(lastGame.date)}的<b>${last}</b>。`,
            `You began with <b>${first}</b> on ${date(firstGame.date)} and last played <b>${last}</b> on ${date(lastGame.date)}.`,
          );
  return (
    end +
    (active.length > 1
      ? t(
          `谢谢你在这 ${active.length} 天里，一次次按下开始。`,
          ` Thanks for coming back to play on ${active.length} different days.`,
        )
      : t('这一天，值得留一张纪念。', ' A day worth keeping.'))
  );
}

// Scan chronologically. An unknown result breaks both sides of a run.
function recoveryRun(rows) {
  let best = null;
  let losses = [],
    wins = [];
  function finish() {
    if (
      losses.length >= 3 &&
      wins.length >= 2 &&
      (!best ||
        losses.length > best.losses.length ||
        (losses.length === best.losses.length && wins.length >= best.wins.length))
    ) {
      best = { losses, wins };
    }
    losses = [];
    wins = [];
  }
  for (let i = rows.length - 1; i >= 0; i--) {
    const g = rows[i];
    if (g.s?.won === 0) {
      if (wins.length) finish();
      losses.push(g);
    } else if (g.s?.won === 1) {
      if (losses.length) wins.push(g);
    } else finish();
  }
  finish();
  return best;
}
const recovery = recoveryRun(games);
const recoveryTitle = () => t('转折点', 'The turning point');

function addRecovery(add) {
  if (!recovery) return;
  const { losses, wins } = recovery;
  const pivot = wins[0];
  const hero = label('c', pivot.c);
  const from = losses[0],
    to = wins.at(-1);
  const range =
    from.date === to.date
      ? `${date(from.date)}　${clock(from)} – ${clock(to)}`
      : `${date(from.date)} – ${date(to.date)}`;
  const mark = (list, won) => {
    const shown = won ? list.slice(0, 5) : list.slice(-5);
    const portraits = shown.map((g) => image('c', g.c)).join('');
    const extra = list.length > shown.length ? `<small>+${list.length - shown.length}</small>` : '';
    return `<div class="run-row"><b>${won ? t('胜', 'W') : t('负', 'L')} × ${list.length}</b>
      <div>${won ? portraits + extra : extra + portraits}</div></div>`;
  };
  add(
    'recovery',
    splash(pivot.c, 'Ekko'),
    'record',
    recoveryTitle(),
    t('下一局，风向变了', 'Then came a win'),
    line(
      t(
        `${losses.length} 连败之后，${date(pivot.date)} ${clock(pivot)} 开始的那局，你用<b>${hero}</b>赢了。接下来，又赢了 ${count(wins.length - 1)}。`,
        `After ${losses.length} losses, you won with <b>${hero}</b> on ${date(pivot.date)} at ${clock(pivot)}. That was the first of ${wins.length} straight wins.`,
      ),
    ),
    `<div class="run-chart">
      <div class="letter-mark"><span>${range}</span>${icon('blades')}</div>
      ${mark(losses, false)}${mark(wins, true)}
      <button data-recovery aria-haspopup="dialog">${t(`回看这 ${count(losses.length + wins.length)}对局`, `Revisit all ${count(losses.length + wins.length)}`)} ${nextArrow}</button>
    </div>`,
  );
}

story.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-memory')) {
    const { game, caption, key } = letterMemory();
    showGuide(
      caption,
      modeName() + ' · ' + date(game.date) + ' ' + clock(game),
      `<div class="highlight-list">${factCard(game, key)}</div>`,
      'highlights',
    );
  }
  if (button.hasAttribute('data-recovery') && recovery) {
    const rows = [...recovery.losses, ...recovery.wins];
    showGuide(
      recoveryTitle(),
      count(rows.length),
      `<div class="highlight-list">${rows.map((g) => factCard(g, 'won')).join('')}</div>`,
      'highlights',
    );
  }
});
