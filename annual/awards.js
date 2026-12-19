// Ceremony selections never change the achievement thresholds or the original match order.
const ceremonyTitle = () => t('年度颁奖典礼', 'Annual Awards');
const awardCount = (n) => t(`${n} 项荣誉`, `${n} ${n === 1 ? 'award' : 'awards'}`);
const awardChampion = (g) => label('c', g.c);

function ceremonyOpening(total) {
  const welcomes = {
    all: t('这一晚，所有赛场的星光汇在一起。', 'Tonight, the stars of every mode share one stage.'),
    mayhem: t('最后一枚强化符文，留给今晚的获奖者。', 'One last augment for tonight’s winners.'),
    aram: t('桥上的风雪停了，掌声送给并肩作战的你。', 'The snow settles on the bridge. Tonight we celebrate teamwork.'),
    ranked: t('这一刻，金色的灯光为你亮起。', 'The climb is over for tonight. Step into the golden light.'),
    normal: t('峡谷里的每一次尝试，都有登台的机会。', 'Tonight we celebrate your time on the Rift.'),
    arena: t('聚光灯打在擂台中央，轮到你登场。', 'The spotlight swings to the center of the ring. Step inside.'),
    clash: t('队员就位，今晚轮到你们一起捧杯。', 'Bring the team onstage. This is a night to share the trophy.'),
    classic: t('熟悉的战场上，也有值得回放的瞬间。', 'Roll back the best moments from a familiar battleground.'),
    urf: t('技能冷却的工夫，正够颁一座奖。', 'Just enough time for a trophy between cooldowns.'),
    brawl: t('穿过神木之门，来听听属于你的喝彩。', 'The forest rings with cheers. Take your bow.'),
    bots: t('今天的练习结束了，来看看你的成绩。', 'Practice is over. Let’s see what you pulled off.'),
    other: t('特别赛场的高光，也有自己的领奖台。', 'The games off the beaten path get their turn in the spotlight.'),
  };
  const summary = t(
    `${count(games.length)}对局，${awardCount(total)}，现在揭晓。`,
    `${count(games.length)}, ${awardCount(total)}. Let’s begin.`,
  );
  return (welcomes[view.Key] || welcomes.other) + ' ' + summary;
}

const soloAward = () => ({ nominees: [], tied: 1, joint: [] });

// Use the original winner order. Count ties before limiting the onstage lineup.
function awardNominees(ranking, score, describe) {
  if (ranking.length < 2) return soloAward();
  const top = score(ranking[0]);
  const tied = ranking.filter((entry) => score(entry) === top).length;
  const entries = ranking.slice(0, Math.max(3, tied)).map((entry, i) => ({ ...describe(entry), won: i < tied }));
  return { nominees: entries.slice(0, 3), tied, joint: tied > 1 ? entries.slice(0, tied) : [] };
}

// Each champion competes once. Retain every game matching their own best result.
function peakNominees(list, key, best, metric) {
  if (!(best.c > 0)) return soloAward();
  const direction = key === 'placement' ? 1 : -1;
  const peaks = new Map();
  for (const [index, g] of list.entries()) {
    const value = g.s?.[key];
    if (!(g.c > 0) || !Number.isFinite(value) || value <= 0) continue;
    const peak = peaks.get(g.c);
    if (!peak || direction * (value - peak.value) < 0) peaks.set(g.c, { value, index, rows: [g] });
    else if (value === peak.value) peak.rows.push(g);
  }
  const ranking = [...peaks.values()].sort((a, b) => direction * (a.value - b.value) || a.index - b.index);
  return awardNominees(ranking, (peak) => peak.value, ({ rows }) => ({
    winner: awardChampion(rows[0]), portrait: rows[0].c, metric: metric(rows[0]), rows,
  }));
}

function modeAward() {
  if (combined) {
    const heroes = crossoverChampions();
    const hero = heroes[0];
    const modesPlayed = (n) => t(`${n} 种模式`, `${n} modes`);
    if (hero)
      return {
        icon: 'roster',
        title: t('全能选手奖', 'Across the map'),
        winner: label('c', hero.id),
        metric: modesPlayed(hero.modes.length),
        rows: hero.rows,
        portrait: hero.id,
        ...awardNominees(heroes, (h) => h.modes.length, ({ id, rows, modes }) => ({
          winner: label('c', id), portrait: id, metric: modesPlayed(modes.length), rows,
        })),
        speech: t(
          `换了规则，熟悉的身影还在。你和${label('c', hero.id)}一起打了 ${count(hero.rows.length)}，没有哪位英雄比这位伙伴走过更多模式。`,
          `Different maps, familiar face. Across ${count(hero.rows.length)}, this champion reached as many modes as any in your roster.`,
        ),
      };
    const { played, tied, kind } = modeMix();
    if (played.length) {
      const { list, m } = played[0];
      const symbols = {
        mayhem: 'hex', aram: 'shield', arena: 'crown', ranked: 'peak', normal: 'roster',
        clash: 'flag', urf: 'spark', classic: 'star', brawl: 'flame', bots: 'target',
      };
      return {
        icon: 'flag',
        title: kind === 'dominant' ? t('年度主场', 'Home ground') : t('赛场留影', 'On the map'),
        winner: escapeText(modeName(m)),
        metric: count(list.length),
        rows: list,
        ...awardNominees(played, (entry) => entry.list.length, ({ m, list }) => ({
          winner: escapeText(modeName(m)), icon: symbols[m.Key] || 'flag', metric: count(list.length), rows: list,
        })),
        speech: tied.length > 1
          ? t(`这是 ${tied.length} 个并列第一的赛场之一，每个都留下了 ${count(list.length)}对局。`,
            `This was one of ${tied.length} modes tied for the most games, with ${count(list.length)} each.`)
          : t(`${date(list.at(-1).date)}，你踏进这个赛场。这里留下了你所有对局的 ${modeShare(list.length, games.length)}。`,
            `You started here on ${date(list.at(-1).date)}. This mode accounts for ${modeShare(list.length, games.length)} of your games.`),
      };
    }
  }
  if (view.Key === 'mayhem' && ranks.a.length) {
    const [id, n] = ranks.a[0];
    const tied = n === ranks.a[1]?.[1];
    const rows = games.filter((g) => g.a.includes(id));
    const heroes = group(rows, 'c').length;
    return {
      icon: 'hex',
      title: n < 2 || tied ? t('海克斯印记', 'Hextech highlight') : t('海克斯偏爱奖', 'Favorite augment'),
      winner: label('a', id),
      metric: count(n),
      rows,
      augment: id,
      ...awardNominees(ranks.a, ([, total]) => total, ([pick, total]) => ({
        winner: label('a', pick), augment: pick, metric: count(total),
        rows: pick === id ? rows : games.filter((g) => g.a.includes(pick)),
      })),
      speech: n === 1 || !heroes
        ? t(`${date(rows[0].date)}，你把这枚强化符文带上了大桥。`,
          `You brought this augment to the bridge on ${date(rows[0].date)}.`)
        : t(
          `在你试过的 ${ranks.a.length} 种强化符文中，它${tied ? '并列' : ''}出场最多。你把它用在了 ${heroes} 位英雄身上。`,
          `This was ${tied ? 'tied for ' : ''}your most frequent augment. You paired it with ${heroes} ${heroes === 1 ? 'champion' : 'champions'}.`,
        ),
    };
  }
  if (view.Key === 'arena' && bestFinish) {
    const rows = arenaFinishes.filter((g) => g.s.placement === bestFinish.s.placement);
    return {
      icon: 'crown',
      title: t('竞技场巅峰奖', 'Arena peak'),
      placement: true,
      portrait: bestFinish.c,
      winner: outcome(bestFinish),
      metric: t(`达成 ${rows.length} 次`, `${rows.length} ${rows.length === 1 ? 'finish' : 'finishes'}`),
      rows,
      ...peakNominees(arenaFinishes, 'placement', bestFinish, outcome),
      speech: t(
        `${date(bestFinish.date)}，你和${awardChampion(bestFinish)}一起打出了你的最佳名次。`,
        `On ${date(bestFinish.date)}, you reached your best recorded finish with ${awardChampion(bestFinish)}.`,
      ),
    };
  }
  if (view.Key === 'clash' && social.together.length) {
    return {
      ...soloAward(),
      icon: 'shield',
      title: t('并肩作战奖', 'Better together'),
      winner: t('老友同队', 'Friends on your side'),
      metric: count(social.together.length),
      rows: social.together,
      speech: t(
        `有 ${social.partners.length} 位当前好友和你站在同一边。这座奖杯，留给一起上场的人。`,
        `You played alongside ${social.partners.length} current ${social.partners.length === 1 ? 'friend' : 'friends'}. This one belongs to the whole team.`,
      ),
    };
  }
  if (view.Key === 'ranked' && streak.length >= 2) {
    return {
      ...soloAward(),
      icon: 'flame',
      title: t('排位连胜奖', 'Ranked momentum'),
      portrait: streak[0].c,
      winner: t('势如破竹', 'On a roll'),
      metric: t(`${streak.length} 连胜`, `${streak.length} straight wins`),
      rows: [...streak].reverse(),
      speech: t(
        `${date(streak[0].date)}，${awardChampion(streak[0])}赢下第一场，开启了你记录里最长的排位连胜。`,
        `A win with ${awardChampion(streak[0])} on ${date(streak[0].date)} started your longest recorded ranked streak.`,
      ),
    };
  }
  const key = { aram: 'assists', urf: 'kills', brawl: 'damage' }[view.Key];
  if (key) return performanceAward(key);
  if (['normal', 'classic', 'bots'].includes(view.Key) && ranks.c.length >= 2) {
    const first = awardChampion(firstGame);
    const speech = {
      normal: t(
        `从${first}开始，你让不同的英雄轮流登上峡谷。这座奖杯，送给每次选人时的好奇心。`,
        `Your first pick was ${first}. This trophy is for all the times you tried someone new on the Rift.`,
      ),
      classic: t(
        `第一场是${first}，最后一场是${awardChampion(lastGame)}。经典模式的阵容，由你来写。`,
        `You opened with ${first} and closed with ${awardChampion(lastGame)}. You made the Classic roster your own.`,
      ),
      bots: t(
        `练习名单的第一个名字是${first}。这座奖杯，送给你练过的每一位英雄。`,
        `${first} was first on your practice list. This award goes to every champion you took through drills.`,
      ),
    };
    return {
      ...soloAward(),
      icon: 'roster',
      title: t('英雄探索奖', 'Roster explorer'),
      portrait: firstGame.c,
      winner: t('百变阵容', 'Many faces'),
      metric: t(`${ranks.c.length} 位英雄`, `${ranks.c.length} champions`),
      rows: games.filter((g) => g.c > 0),
      speech: speech[view.Key],
    };
  }
  return null;
}

function performanceAward(key) {
  const best = record(key, fullGames);
  if (!best || best.s[key] <= 0) return null;
  const rows = fullGames.filter((g) => g.s[key] === best.s[key]);
  const [icon, title, unit] = {
    pentas: ['crown', t('五杀时刻奖', 'Pentakill spotlight'), () => t('五杀', 'pentakills')],
    damage: ['spark', t('巅峰输出奖', 'Damage dealer'), () => t('英雄伤害', 'champion damage')],
    assists: ['shield', t('最佳助攻奖', 'Playmaker'), (n) => t('助攻', n === 1 ? 'assist' : 'assists')],
    kills: ['target', t('击杀之星', 'Finisher'), (n) => t('击杀', n === 1 ? 'kill' : 'kills')],
    taken: ['peak', t('坚实后盾奖', 'Frontline anchor'), () => t('承伤', 'damage taken')],
  }[key];
  const metric = (g) => {
    const n = g.s[key];
    return key === 'pentas' && n === 1 ? t('单局五杀', 'Pentakill') : fmt(n) + ' ' + unit(n);
  };
  const special = {
    aram: { assists: t('桥上这场好配合，值得全队一起鼓掌。', 'Your teamwork on the bridge earned a place on the podium.') },
    urf: { kills: t('火力全开的这一局，你打出了自己的最高击杀数。', 'This was your highest kill count in URF.') },
    brawl: { damage: t('这一局的火力，点亮了整片林地。', 'Your damage to champions peaked in this forest skirmish.') },
  };
  const tribute = special[view.Key]?.[key] || {
    pentas: t('当第五声击杀播报响起，这一刻属于你。', 'The fifth kill landed. That moment was yours.'),
    assists: t('队友的高光时刻，也有你的名字。', 'Your teammates’ highlights have your name on them, too.'),
    damage: t('这一局的输出，写下了你的年度纪录。', 'This was your biggest game for damage to champions.'),
    kills: t('这一局，击杀数登上了你的年度榜首。', 'No other game in your report had a higher kill count.'),
    taken: t('这是你的单局承伤纪录。', 'This was your highest recorded damage taken.'),
  }[key];
  const when = date(best.date) + ' ' + clock(best);
  const citation =
    rows.length > 1
      ? t(
          `${count(rows.length)}并列，最近一次是 ${when}。`,
          `${count(rows.length)} tied for this record. The latest was on ${date(best.date)} at ${clock(best)}.`,
        )
      : t(
          `${when}，${awardChampion(best)}。`,
          `You played ${awardChampion(best)} on ${date(best.date)} at ${clock(best)}.`,
        );
  return {
    key,
    icon,
    title,
    winner: awardChampion(best),
    portrait: best.c,
    tribute,
    metric: metric(best),
    rows,
    ...peakNominees(fullGames, key, best, metric),
    speech: tribute + ' ' + citation,
  };
}

function ceremonyAwards() {
  const awards = [];
  if (games.length > 1) {
    if (coreID && coreGames.length >= 2) {
      awards.push({
        icon: 'star',
        title: hasSignature ? t('年度本命奖', 'Signature pick') : t('常驻阵容奖', 'Roster regular'),
        winner: label('c', coreID),
        metric: count(coreGames.length),
        rows: coreGames,
        portrait: coreID,
        ...awardNominees(ranks.c.filter(([, n]) => n >= 2), ([, n]) => n, ([id, n]) => ({
          winner: label('c', id), portrait: id, metric: count(n),
          rows: id === coreID ? coreGames : games.filter((g) => g.c === id),
        })),
        speech: !hasSignature
          ? t(`从${date(coreGames.at(-1).date)}那一局开始，这位伙伴一次次出现在你的阵容里。`,
            `After your first game together on ${date(coreGames.at(-1).date)}, you met again in ${modeName()}.`)
          : t(
            `从${date(coreGames.at(-1).date)}第一次并肩，到${date(coreGames[0].date)}最近一次登场。在你的 ${ranks.c.length} 位英雄中，这位伙伴出场最多。`,
            `From ${date(coreGames.at(-1).date)} to ${date(coreGames[0].date)}, no champion appeared more often in your games. This trophy goes to a familiar face.`,
          ),
      });
    }
    const special = modeAward();
    if (special) awards.push(special);
    const medal = medals()
      .filter((m) => m.earned && m.rows.length)
      .sort((a, b) => b.tier - a.tier)[0];
    for (const key of ['pentas', 'assists', 'damage', 'kills', 'taken']) {
      if (awards.length >= (medal ? 4 : 5)) break;
      if (special?.key === key) continue;
      const item = performanceAward(key);
      if (item) awards.push(item);
    }
    if (medal)
      awards.push({
        ...soloAward(),
        icon: medal.icon,
        title: t('年度成就奖', 'Achievement of the year'),
        winner: medal.title,
        metric: medalTiers()[medal.tier],
        rows: medal.rows,
        medal,
        speech: t(
          `${medal.rule}，你做到了。今晚的最后一座奖杯，属于这枚${medalTiers()[medal.tier]}勋章。`,
          `You earned this medal for meeting the challenge “${medal.rule}”. Take a bow for one of your highest-tier achievements.`,
        ),
      });
  }
  if (!awards.length)
    awards.push({
      ...soloAward(),
      icon: 'flag',
      title: t('首战纪念', 'Opening game'),
      winner: awardChampion(firstGame),
      metric: date(firstGame.date),
      rows: [firstGame],
      portrait: firstGame.c,
      speech: t(
        `${clock(firstGame)}，你用${awardChampion(firstGame)}打响了${modeName()}的第一场。把这座纪念杯留给故事的开头。`,
        `Your first match in ${modeName()} began at ${clock(firstGame)} with ${awardChampion(firstGame)}. This keepsake marks the start of your story.`,
      ),
    });
  return awards;
}
