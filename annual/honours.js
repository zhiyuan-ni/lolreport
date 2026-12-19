// The wall links each achievement to its exact games, including shared records.
const fullGames = timed.filter((g) => g.s.seconds >= recordMinSeconds);
const victories = fullGames.filter((g) => g.s.won === 1);
const defeats = fullGames.filter((g) => g.s.won === 0);
function buildWall() {
  const cards = [];
  const best = (name, en, k, list = fullGames, lowest = false) => {
    const candidates = withStats(list, k);
    if (!candidates.length) return;
    const values = candidates.map((g) => g.s[k]);
    const value = lowest ? Math.min(...values) : Math.max(...values);
    const hits = candidates.filter((g) => g.s[k] === value);
    const key = list === defeats ? k + '-loss' : lowest ? k + '-win' : k;
    cards.push({ key, name: t(name, en), value: k === 'seconds' ? duration(value) : fmt(value), hits, stat: k });
  };
  best('单局击杀', 'Kills', 'kills');
  best('单局助攻', 'Assists', 'assists');
  best('连续击杀', 'Killing spree', 'spree');
  best('对英雄伤害', 'Damage dealt', 'damage');
  best('承受伤害', 'Damage taken', 'taken');
  best('单局金币', 'Gold earned', 'gold');
  const penta = fullGames.filter((g) => g.s.pentas > 0);
  if (withStats(fullGames, 'pentas').length)
    cards.push({
      name: t('五杀英雄', 'Penta champions'),
      value: group(penta, 'c').length,
      hits: penta,
      stat: 'pentas',
    });
  if (withStats(victories, 'deaths').length) {
    const clean = victories.filter((g) => g.s.deaths === 0);
    cards.push({ name: t('零阵亡获胜', 'Deathless wins'), value: clean.length, hits: clean, stat: 'clean' });
  }
  best('败局最高伤害', 'Damage in a loss', 'damage', defeats);
  best('最快获胜', 'Fastest win', 'seconds', victories, true);
  best('最长对局', 'Longest game', 'seconds');
  const busiest = games.filter((g) => byDay.get(g.date) === busyCount);
  cards.push({ name: t('单日最多', 'Busiest day'), value: fmt(busyCount), hits: busiest, stat: 'day' });
  return cards;
}
function addRecordWall(add) {
  const cards = buildWall();
  const panel = cards
    .map(({ name, value, hits, stat }, index) => {
      const first = hits[0];
      const sub = !first
        ? t('尚未达成', 'Not yet')
        : stat === 'day'
          ? date(first.date)
          : stat === 'clean' || stat === 'pentas'
            ? count(hits.length)
            : label('c', first.c) + (hits.length > 1 ? ' +' + (hits.length - 1) : '');
      return `<button data-award="${index}" ${first ? 'aria-haspopup="dialog"' : 'disabled'}><span>${name}</span><b>${value}</b>
    <small>${sub}</small>${first ? image('c', first.c) : glyph('M6 10V7a6 6 0 0 1 12 0v3M4 10h16v11H4zM12 14v3')}</button>`;
    })
    .join('');
  add(
    'wall',
    splash(cards.find((card) => card.hits.length)?.hits[0].c, 'Draven'),
    'record',
    t('年度个人纪录墙', 'Personal records'),
    t('你的纪录墙', 'Record wall'),
    '',
    `<div class="record-wall">${panel}</div>`,
    'idle', { matches: cards.map((card) => card.hits[0]).filter(Boolean) },
  );
}
function openAward(index) {
  const { name, value, hits, stat } = buildWall()[index];
  if (!hits.length) return;
  const sub = stat === 'day' ? days(hits).map(date).join(' · ') : count(hits.length);
  const list = hits.map((g) => factCard(g, stat)).join('');
  showGuide(
    name,
    stat === 'clean' ? sub : `${stat === 'day' ? count(busyCount) : value}　·　${sub}`,
    `<div class="highlight-list records-wall-list">${list}</div>`,
    'highlights',
  );
  if (stat === 'pentas') guideChampion(hits[0].c, 'spell');
}
function factCard(g, stat) {
  return `<article>${gameCard(g)}${factStats(g, stat)}</article>`;
}
function factStats(g, stat) {
  return `<div class="match-facts">${g.s?.seconds ? `<span class="${stat === 'seconds' ? 'marked' : ''}">${t('时长', 'Time')} <b>${duration(g.s.seconds)}</b></span>` : ''}${[
    ['kills', t('击杀', 'Kills')],
    ['deaths', t('阵亡', 'Deaths')],
    ['assists', t('助攻', 'Assists')],
    ['damage', t('输出', 'Damage')],
    ['taken', t('承伤', 'Taken')],
    ['gold', t('金币', 'Gold')],
    ['pentas', t('五杀', 'Pentas')],
    ['spree', t('连杀', 'Spree')],
  ]
    .filter(([k]) => g.s?.[k] != null && (k !== 'pentas' || g.s[k] > 0))
    .map(([k, title]) => `<span class="${stat === k ? 'marked' : ''}">${title} <b>${fmt(g.s[k])}</b></span>`)
    .join('')}</div>`;
}

// Project-defined pace per kind of mode. Damage and taken are per minute, assists per ten
// minutes, and life is the fewest minutes allowed per death.
const paces = {
  mayhem: { damage: 2000, taken: 2000, assists: 10, life: 2 },
  aram: { damage: 1200, taken: 1500, assists: 10, life: 2 },
  arena: { damage: 1000, taken: 1000, assists: 3, life: 4 },
  rift: { damage: 600, taken: 900, assists: 3, life: 5 },
};
const paceOf = (g) => paces[queueOf(g).Pace] || paces.mayhem;
const pacesHere = distinct(games.map((g) => queueOf(g).Pace)).sort(
  (a, b) => Object.keys(paces).indexOf(a) - Object.keys(paces).indexOf(b),
);
const paceRules = (p) => ({
  damage: t(
    `每分钟对英雄伤害至少 ${fmt(p.damage)}`,
    `At least ${fmt(p.damage)} damage to champions per minute`,
  ),
  deaths: t(`平均每 ${p.life} 分钟阵亡不超过一次`, `At most one death per ${p.life} minutes`),
  assists:
    p.assists === 10
      ? t('平均每分钟至少一次助攻', 'At least one assist per minute')
      : t(`平均每 10 分钟至少 ${p.assists} 次助攻`, `At least ${p.assists} assists per ten minutes`),
  taken: t(`每分钟承受伤害至少 ${fmt(p.taken)}`, `At least ${fmt(p.taken)} damage taken per minute`),
});
const mixedRules = () => ({
  damage: t('对英雄伤害达到所在模式的分均标准', 'At least the damage pace of each mode'),
  deaths: t('阵亡间隔达到所在模式的标准', 'At most the death pace of each mode'),
  assists: t('助攻达到所在模式的分均标准', 'At least the assist pace of each mode'),
  taken: t('承受伤害达到所在模式的分均标准', 'At least the damage taken pace of each mode'),
});
const paceNames = () => ({
  mayhem: t('海克斯大乱斗', 'ARAM Mayhem'),
  aram: t('大乱斗与轮换模式', 'ARAM and rotating modes'),
  arena: t('斗魂竞技场', 'Arena'),
  rift: t('召唤师峡谷', 'Summoner’s Rift'),
});

// All axes are observed shares, independent of any external player population.
const spanDays = 1 + (Date.parse(lastGame.date) - Date.parse(firstGame.date)) / 86400000;
function profileAxes() {
  const axes = [];
  const rules = pacesHere.length === 1 ? paceRules(paces[pacesHere[0]] || paces.mayhem) : mixedRules();
  function dimension(label, rule, hits, total, matches = []) {
    axes.push({ matches, label, rule, hits, total, share: total ? hits / total : null });
  }
  function share(label, rule, stat, test) {
    const valid = withStats(fullGames, stat);
    const matches = valid.filter((g) => test(g.s, paceOf(g)));
    dimension(label, rule, matches.length, valid.length, matches);
  }
  share(t('输出', 'Damage'), rules.damage, 'damage', (s, p) => s.damage * 60 >= p.damage * s.seconds);
  share(t('生存', 'Survival'), rules.deaths, 'deaths', (s, p) => s.deaths * 60 * p.life <= s.seconds);
  share(t('协作', 'Teamwork'), rules.assists, 'assists', (s, p) => s.assists * 600 >= p.assists * s.seconds);
  share(t('承伤', 'Frontline'), rules.taken, 'taken', (s, p) => s.taken * 60 >= p.taken * s.seconds);
  dimension(
    t('探索', 'Variety'),
    t('使用英雄数占 16.24 英雄清单的比例', 'Share of the patch 16.24 roster played'),
    albums.c.lit,
    albums.c.total,
  );
  dimension(
    t('活跃', 'Activity'),
    t(
      '首场到末场之间有对局的天数占比，含首尾两天',
      'Active days from first to last recorded match, inclusive',
    ),
    active.length,
    spanDays,
  );
  return axes;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-award]');
  if (b) openAward(+b.dataset.award);
});
