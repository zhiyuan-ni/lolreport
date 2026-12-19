// Achievements use observed personal matches only. Keep unavailable metrics distinct from zero.
const medalPaths = {
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  calendar: 'M4 5h16v16H4zM8 3v5m8-5v5M4 10h16m-12 5h8',
  spark: 'M14 2 4 14h7l-1 8 10-13h-7z',
  hex: 'M12 2 21 7v10l-9 5-9-5V7zM12 7l4 2v5l-4 3-4-3V9z',
  moon: 'M19 16A9 9 0 0 1 9 3a9.5 9.5 0 1 0 10 13zM18 3v7m-3-3h6',
  dice: 'M3 3h18v18H3zM8 8h.1M16 8h.1M12 12h.1M8 16h.1M16 16h.1',
  peak: 'M2 19 10 4l5 8 2-3 5 10zM7 10l3 2 3-2',
  retry: 'M5 5v6h6M5 10a8 8 0 1 1 1 8',
  shield: 'M12 2 4 6v6q0 6 8 10 8-4 8-10V6zM12 7v10M8 12h8',
  gold: 'M5 5q7-4 14 0v14q-7 4-14 0zM5 6q7 4 14 0M5 10q7 4 14 0M5 14q7 4 14 0',
  cat: 'M3 4l6 4h6l6-4v12q-9 10-18 0zM7 12h1m8 0h1m-6 3 1 1 1-1',
  flag: 'M5 22V3h8l2 3h5v9h-7l-2-3H5',
  crown: 'M3 6l5 5 4-8 4 8 5-5-2 12H5zM6 21h12',
  roster: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  flame: 'M12 2q10 9 7 16-7 8-14 0-3-5 1-11l3 4zM12 13q6 8 0 8-5-1 0-8z',
  target:
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 1v5m0 12v5M1 12h5m12 0h5',
};
const medalTiers = () => [
  t('青铜', 'Bronze'),
  t('白银', 'Silver'),
  t('黄金', 'Gold'),
  t('棱彩', 'Prismatic'),
];
// Project-defined targets for a single game. The combined view uses the most
// demanding mode played, so one set of progress bars covers every match.
const medalGoals = {
  mayhem: { taken: 250000, gold: 40000, kills: 50, deaths: 25, yuumi: 50 },
  aram: { taken: 80000, gold: 20000, kills: 30, deaths: 15, yuumi: 40 },
  arena: { taken: 50000, gold: 15000, kills: 15, deaths: 10, yuumi: 15 },
  rift: { taken: 60000, gold: 20000, kills: 20, deaths: 12, yuumi: 25 },
};
// Full amounts read as 25 万 in Chinese.
const tenThousands = (n) => n / 10000 + ' 万';
function earnMedals(list) {
  const medals = [];
  const goals = Object.fromEntries(Object.keys(medalGoals.mayhem).map((stat) =>
    [stat, Math.max(...pacesHere.map((pace) => (medalGoals[pace] || medalGoals.mayhem)[stat]))]));
  const pooled = list.filter(inMayhem);
  const wins = list.filter((g) => g.s?.won === 1);
  const add = (icon, zh, en, rule, goal, value, rows, stat = '') => {
    medals.push({
      id: medals.length,
      tier: Math.floor(medals.length / 4),
      icon,
      title: t(zh, en),
      rule,
      goal,
      value,
      rows,
      stat,
      earned: value !== null && value >= goal,
    });
  };
  const maxField = (items, k) => (items.length ? Math.max(...items.map((g) => g.s[k])) : null);
  function peak(icon, zh, en, rule, goal, field, base = list, available = true) {
    const valid = withStats(base, field),
      value = valid.length ? maxField(valid, field) : available ? 0 : null;
    const rows = valid.filter((g) => g.s[field] >= goal);
    add(
      icon,
      zh,
      en,
      rule,
      goal,
      value,
      rows.length ? rows : valid.filter((g) => g.s[field] === value),
      field,
    );
  }
  const busy = buckets(list, (g) => g.date)[0] || [],
    best = longestRun(list, 1);
  const results = withStats(list, 'won');
  add(
    'star',
    '初尝胜果',
    'First ten',
    t('赢下 10 场' + gameNoun(), `Win 10 ${gamesEnglish()}`),
    10,
    results.length ? wins.length : null,
    wins,
  );
  add(
    'calendar',
    '再来一局',
    'One more game',
    t('一天打满 10 场', 'Play 10 games in one day'),
    10,
    busy.length,
    busy,
  );
  add(
    'spark',
    '手感来了',
    'Heating up',
    t('打出 3 连胜', 'Win three games in a row'),
    3,
    results.length ? best.length : null,
    best,
  );
  // Modes outside Mayhem have no comparable augment pool. Use the inventory instead.
  const slots = Math.max(0, ...pooled.map((g) => g.a.length));
  if (pooled.length)
    add(
      'hex',
      '六格全满',
      'Full house',
      t('一局带齐 6 枚海克斯', 'Fill all six augment slots in one game'),
      6,
      slots || null,
      pooled.filter((g) => slots && g.a.length >= Math.min(slots, 6)),
    );
  else {
    const bag = Math.max(0, ...list.map((g) => g.i.length));
    add(
      'hex',
      '六格全满',
      'Full house',
      t('终局六个装备栏全部装满', 'Finish a game with all six item slots filled'),
      6,
      bag || null,
      list.filter((g) => bag && g.i.length === bag),
    );
  }
  const nights = list.filter((g) => g.hour < 5);
  add(
    'moon',
    '欧洲时间管理大师',
    'After hours',
    t('柏林凌晨 0–5 点开局 100 场', 'Start 100 games between midnight and 5 am in Berlin'),
    100,
    nights.length,
    nights,
  );
  if (pooled.length) {
    const transmute = pooled.filter((g) => g.a.some((id) => [1237, 1238, 1243].includes(id)));
    add(
      'dice',
      '赌狗之王',
      'High roller',
      t(
        '100 场选择过质变：黄金阶、棱彩阶或混沌，每局只算一次',
        'Pick Transmute Gold, Prismatic or Chaos in 100 games, counted once per game',
      ),
      100,
      slots ? transmute.length : null,
      transmute,
    );
  } else
    add(
      'calendar',
      '日常打卡',
      'Regular',
      t('在 100 个不同的日子里开局', 'Play on 100 different days'),
      100,
      days(list).length,
      list,
    );
  const carry = withStats(list, 'won', 'topDamage').filter((g) => !g.s.won && g.s.topDamage === 1);
  add(
    'peak',
    '孤独的英雄',
    'Last one standing',
    t('全场对英雄伤害最高却输掉比赛，含并列', 'Lose with the most damage to champions, including ties'),
    1,
    withStats(list, 'won', 'topDamage').length ? carry.length : null,
    carry,
    'damage',
  );
  const loyal =
    buckets(
      results.filter((g) => g.c > 0),
      (g) => g.c,
    ).find((rows) => sum(rows, 'won') * 5 < rows.length * 2) || [];
  add(
    'retry',
    '永不吸取教训',
    'One more try',
    t(
      '同一英雄有效对局超过 20 场且胜率低于 40%',
      'Play over 20 games with a champion and win fewer than 40% of them',
    ),
    21,
    results.length ? loyal.length : null,
    loyal,
  );
  peak(
    'shield',
    '人形防御塔',
    'Living fortress',
    t(`单局承伤超过 ${tenThousands(goals.taken)}`, `Take over ${fmt(goals.taken)} damage in a game`),
    goals.taken + 1,
    'taken',
    list,
    withStats(list, 'taken').length > 0,
  );
  peak(
    'gold',
    '资本家',
    'Deep pockets',
    t(`单局获得超过 ${tenThousands(goals.gold)}金币`, `Earn over ${fmt(goals.gold)} gold in a game`),
    goals.gold + 1,
    'gold',
    list,
    withStats(list, 'gold').length > 0,
  );
  peak(
    'cat',
    '合法挂机',
    'On the book',
    t(`悠米单局至少 ${goals.yuumi} 助攻`, `Get ${goals.yuumi} assists in one game as Yuumi`),
    goals.yuumi,
    'assists',
    list.filter((g) => g.c === 350),
    withStats(list, 'assists').length > 0,
  );
  peak(
    'flag',
    '泉水指挥官',
    'Fountain general',
    t(`单局阵亡至少 ${goals.deaths} 次并获胜`, `Win a game with at least ${goals.deaths} deaths`),
    goals.deaths,
    'deaths',
    wins,
    withStats(list, 'won', 'deaths').length > 0,
  );
  const pentas = list.filter((g) => g.c > 0 && g.s?.pentas > 0);
  add(
    'crown',
    '五杀收藏家',
    'Penta collector',
    t('用 10 位不同英雄拿过五杀', 'Score a pentakill on 10 different champions'),
    10,
    withStats(list, 'pentas').length ? group(pentas, 'c').length : null,
    pentas,
    'pentas',
  );
  const pool = list.filter((g) => g.c > 0);
  add(
    'roster',
    '百变万花筒',
    'Champion collector',
    t('使用 125 位不同英雄', 'Play 125 distinct champions'),
    125,
    pool.length ? group(pool, 'c').length : null,
    pool,
  );
  add(
    'flame',
    '势不可挡',
    'Unstoppable',
    t('打出 10 连胜', 'Win ten games in a row'),
    10,
    results.length ? best.length : null,
    best,
  );
  peak(
    'target',
    goals.kills === 50 ? '五十杀传说' : '大杀特杀',
    goals.kills === 50 ? 'Fifty in one' : 'Killing machine',
    t(`单局取得 ${goals.kills} 次击杀`, `Reach ${goals.kills} kills in a single game`),
    goals.kills,
    'kills',
    list,
    withStats(list, 'kills').length > 0,
  );
  return medals;
}
const medalsByLanguage = new Map();
// Group evening starts with the following early morning, using Berlin date keys.
function evening(g) {
  if (g.hour >= 18) return g.date;
  if (g.hour < 5) return new Date(Date.parse(g.date) - 86400000).toISOString().slice(0, 10);
  return null;
}

function medals() {
  if (!medalsByLanguage.has(lang)) medalsByLanguage.set(lang, earnMedals(games));
  return medalsByLanguage.get(lang);
}
const badgeIcon = (m) =>
  `<i class="medal-icon medal-${m.tier} ${m.earned ? '' : 'dim'}">${glyph(medalPaths[m.icon])}${m.earned ? '<span class="medal-flare" aria-hidden="true"></span>' : ''}</i>`;
const medalProgress = (m) =>
  m.value === null ? t('缺少数据', 'No data') : fmt(m.value) + ' / ' + fmt(m.goal);
const medalButton = (m) =>
  `<button data-medal="${m.id}" class="medal-${m.tier} ${m.earned ? 'unlocked' : 'locked'}">${badgeIcon(m)}<b>${m.title}</b><small>${medalTiers()[m.tier]} · ${m.earned ? t('已解锁', 'Earned') : t('未解锁', 'Locked')}</small></button>`;
const trophyTitle = () => t('年度成就', 'Achievements');
function trophyCase(filter = 'all') {
  const all = medals();
  const filters = { all: t('全部', 'All'), earned: t('已解锁', 'Earned'), locked: t('未解锁', 'Locked') };
  const tools = `<div class="album-tabs medal-tabs">${Object.entries(filters)
    .map(([k, label]) => `<button data-medals="${k}" aria-pressed="${filter === k}">${label}</button>`)
    .join('')}</div>`;
  const groups = medalTiers()
    .map((name, tier) => {
      const items = all.filter((m) => m.tier === tier);
      const rows = items.filter((m) => filter === 'all' || m.earned === (filter === 'earned'));
      if (!rows.length) return '';
      return `<section class="medal-${tier}"><h3>${name} <span>${items.filter((m) => m.earned).length} / ${items.length}</span></h3><div class="trophy-grid">${rows.map((m) => `<button data-medal="${m.id}" class="${m.earned ? 'unlocked' : 'locked'}">${badgeIcon(m)}<div><b>${m.title}</b><small>${m.rule}</small><strong>${m.earned ? '✓ ' : ''}${medalProgress(m)}</strong></div></button>`).join('')}</div></section>`;
    })
    .join('');
  showGuide(
    trophyTitle(),
    `${all.filter((m) => m.earned).length} / ${all.length} · ${filters.earned}`,
    `<div class="medal-groups">${groups || t('这一组没有成就。', 'No achievements in this group.')}</div>`,
    'trophy-case',
    tools + vaultLink('medals'),
  );
}
function showMedal(id) {
  const m = medals()[id];
  if (m.earned && !motionEnabled()) soundCue('medal');
  const header = `<div class="medal-detail medal-${m.tier}">${badgeIcon(m)}<div><b>${m.rule}</b><p>${medalProgress(m)}</p></div></div>`;
  const status = m.earned ? t('已解锁', 'Earned') : t('未解锁', 'Locked');
  const back = `<button data-medals="all" class="return-link">← ${trophyTitle()}</button>`;
  showGuide(
    m.title,
    medalTiers()[m.tier] + ' · ' + status,
    header +
      (m.rows.length
        ? '<div class="highlight-list"></div><button class="social-more"></button>'
        : `<p class="medal-empty">${t('还没有符合条件的可见对局。', 'No matching games in this report yet.')}</p>`),
    'trophy-detail',
    back,
  );
  if (m.rows.length) fillGames(m.rows, (g) => factCard(g, m.stat));
  if (m.stat === 'pentas' && m.rows.length) guideChampion(m.rows[0].c, 'spell');
}

function moments() {
  const events = [];
  const add = (name, rows, metric, detail, key = '') => {
    if (rows.length) events.push({ name, rows, metric, detail, key });
  };
  const best = (name, list, k, unit, detail, low = false) => {
    const top = withStats(list, k).sort((a, b) => (low ? 1 : -1) * (a.s[k] - b.s[k]))[0];
    if (!top) return;
    add(name, [top], k === 'seconds' ? duration(top.s.seconds) : fmt(top.s[k]) + unit, detail, k);
  };
  best(
    t('拼到最后', 'Last stand'),
    defeats,
    'kills',
    t(' 杀', ' kills'),
    t('击杀最多的败局。', 'Most kills in a loss.'),
  );
  best(
    t('输出拉满', 'All that damage'),
    defeats,
    'damage',
    '',
    t('对英雄伤害最高的败局。', 'Most champion damage in a loss.'),
  );
  best(
    t('速战速决', 'Quick victory'),
    victories,
    'seconds',
    '',
    t('用时最短的胜利。', 'Your shortest win.'),
    true,
  );
  best(
    t('漫长拉锯', 'The long game'),
    fullGames,
    'seconds',
    '',
    t(`用时最长的${gameNoun()}。`, 'Your longest recorded game.'),
  );
  const ka = (g) => g.s.kills + g.s.assists;
  const clean = withStats(victories, 'kills', 'assists', 'deaths').sort(
    (a, b) => a.s.deaths - b.s.deaths || ka(b) - ka(a),
  )[0];
  if (clean)
    add(
      t('接近完美', 'Near perfect'),
      [clean],
      score(clean),
      t(
        '获胜场次中阵亡最少的一局。',
        'Fewest deaths in a win.',
      ),
      'deaths',
    );
  const busiest = withStats(fullGames, 'kills', 'assists').sort((a, b) => ka(b) - ka(a))[0];
  if (busiest)
    add(
      t('团战劳模', 'Always there'),
      [busiest],
      ka(busiest) + t(' 次参战', ' takedowns'),
      t('单局击杀和助攻之和最高。', 'Most kills and assists combined.'),
    );
  const nightRun = longestRun(
    games.map((g) => (evening(g) ? g : {})),
    1,
    (g, prev) => evening(g) === evening(prev),
  );
  if (nightRun.length >= 2)
    add(
      t('连胜之夜', 'One winning night'),
      nightRun,
      t(nightRun.length + ' 连胜', nightRun.length + ' wins'),
      t(
        '柏林时间 18 点至次日凌晨 5 点，同一晚的最长连胜。',
        'Longest streak in one Berlin evening from 6 pm to 5 am.',
      ),
    );
  return events;
}
function addCelebration(add) {
  const list = moments();
  if (list.length) {
    const first = list[0],
      g = first.rows[0];
    const cards = list
      .map(
        (event, i) =>
          `<button data-moment="${i}">${image('c', event.rows[0].c)}<span>${event.name}<b>${event.metric}</b></span></button>`,
      )
      .join('');
    add(
      'moments',
      splash(g.c, 'Pantheon'),
      'record',
      t('年度名场面', 'Moments of the year'),
      t('这一局，记得吗？', 'Remember this?'),
      first.key === 'kills'
        ? line(
            t(
              `${date(g.date)}，你用<b>${label('c', g.c)}</b>拿下了 <b>${first.metric}</b>，却没能赢下这局。`,
              `On ${date(g.date)}, <b>${first.metric}</b> as <b>${label('c', g.c)}</b> still weren't enough to win.`,
            ),
          )
        : '',
      `<div class="moment-grid">${cards}</div>`,
      'idle', { matches: list.map((item) => item.rows[0]) },
    );
  }
  const items = medals(),
    unlocked = items.filter((m) => m.earned);
  const showcase = [3, 2, 1, 0].map(
    (tier) => items.find((m) => m.tier === tier && m.earned) || items[tier * 4],
  );
  add(
    'awards',
    'Azir',
    'collection',
    ceremonyTitle(),
    t('你的荣誉殿堂', 'Your trophy room'),
    `<div class="album-number"><strong>${unlocked.length}</strong> / ${items.length}<span>${t('已解锁', 'earned')}</span></div>` + ceremonyButton(),
    `<div class="medal-preview">${showcase.map(medalButton).join('')}</div>
    ${vaultLink()} <button class="album-link" data-medals="all">${t('查看全部成就', 'All achievements')} ${nextArrow}</button>`,
  );
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.medals) trophyCase(d.medals);
  if (d.medal !== undefined) showMedal(+d.medal);
  if (d.moment !== undefined) {
    const event = moments()[+d.moment];
    showGuide(
      event.name + ' · ' + event.metric,
      event.detail,
      `<div class="highlight-list">${event.rows.map((g) => factCard(g, event.key)).join('')}</div>`,
      'highlights',
    );
  }
});
