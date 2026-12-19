// The cabinet is a view over the active year's existing award rules. Keep
// original match references for evidence and a stable, language-free shelf ID.
const vaultTitle = () => t('荣誉收藏馆', 'Hall of Honors');
const vaultTabs = () => ({
  case: t('我的展柜', 'Showcase'), medals: t('成就勋章', 'Medals'),
  cups: t('年度奖杯', 'Trophies'), records: t('个人纪录', 'Records'), cards: t('英雄卡', 'Cards'),
});
const vaultCapacity = 4;
const vaultLevel = (n) => t('等级 ', 'Level ') + n;

// The busiest day and longest run in the final report need not be the
// first ones that hit a goal. Walk the actual order, even during DST changes.
function vaultMilestone(m) {
  if (!m.earned) return null;
  if (m.icon === 'hex' || (m.stat && m.stat !== 'pentas')) return m.rows.at(-1);
  const seen = new Set();
  let total = 0, wins = 0, last;
  const run = m.icon === 'spark' || m.icon === 'flame';
  const day = m.icon === 'calendar' && m.id === 1;
  const source = run || day ? games : m.rows;
  for (let i = source.length - 1; i >= 0; i--) {
    const g = source[i];
    if (day) {
      if (last !== g.date) total = 0;
      last = g.date;
    } else if (run && g.s?.won !== 1) {
      total = 0;
      continue;
    } else if (['roster', 'crown', 'calendar'].includes(m.icon)) {
      const key = m.icon === 'calendar' ? g.date : g.c;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    total++;
    // A champion may hit the match count before meeting the win-rate rule.
    if (m.icon === 'retry') {
      wins += g.s.won;
      if (wins * 5 >= total * 2) continue;
    }
    if (total >= m.goal) return g;
  }
  return null;
}

function vaultCollection() {
  const badges = medals().map((m) => ({
    id: 'm-' + m.id, kind: 'medals', title: m.title, icon: m.icon, tint: m.tier,
    medal: m, rows: m.rows, earned: m.earned, milestone: vaultMilestone(m),
  }));
  const cups = ceremonyAwards().map((item, index) => ({
    id: 'a-' + (item.key || (item.medal ? 'medal-' + item.medal.id : item.icon)), kind: 'cups',
    title: item.title, icon: item.icon, tint: 2, award: item, index, earned: true, rows: item.rows,
  }));
  const symbols = { kills: 'target', assists: 'shield', spree: 'flame', damage: 'spark', taken: 'peak',
    gold: 'gold', pentas: 'crown', clean: 'star', seconds: 'moon', day: 'calendar' };
  const records = buildWall().filter((r) => r.hits.length).map((r) => ({
    id: 'r-' + (r.key || r.stat), kind: 'records', title: r.name, icon: symbols[r.stat], tint: 4,
    record: r, earned: true, rows: r.hits,
  }));
  const cards = pickRows('c').map(({ id, matches, list, terms }) => {
    const level = memoirLevels.filter((n) => matches >= n).length;
    return {
      id: 'c-' + id, kind: 'cards', title: memoirName(id), icon: 'roster', tint: [0, 1, 4, 2, 3][level - 1],
      hero: id, level, rows: list, terms, earned: true, milestone: list.at(-memoirLevels[level - 1]),
    };
  });
  const items = [...badges, ...cups, ...records, ...cards];
  const unlocked = badges.filter((entry) => entry.earned).sort((a, b) => b.tint - a.tint);
  // Prefer one exhibit from each family and avoid repeating the same feat
  // as a medal, a ceremony award and a record.
  const featured = unlocked[0];
  const award = cups.find((e) => e.award.placement || e.award.augment)
    || cups.find((e) => !e.award.medal && !e.award.key && e.icon !== 'star')
    || cups.find((e) => e.award.key && e.award.key !== featured?.medal.stat)
    || cups[0];
  const topics = new Set([featured?.medal.stat, award.award.key]);
  const best = ['pentas', 'damage', 'assists', 'kills', 'taken', 'clean', 'day']
    .filter((key) => !topics.has(key)).map((key) => records.find((e) => e.record.stat === key && e.record.value !== '0'))
    .find(Boolean) || records[0];
  const picks = distinct([unlocked[0], award, best, cards[0], ...unlocked, ...cups, ...records, ...cards])
    .filter(Boolean).slice(0, vaultCapacity).map((entry) => entry.id);
  return { medals: badges, cups, records, cards, unlocked, picks, byId: new Map(items.map((e) => [e.id, e])) };
}

// Never restore stale awards, duplicate slots or locked medals. An explicitly
// empty showcase is valid. Anonymous copies always start with the recommendations.
function vaultSelection(collection, saved) {
  if (!Array.isArray(saved)) return [...collection.picks];
  const ids = distinct(saved).filter((id) => collection.byId.get(id)?.earned).slice(0, vaultCapacity);
  return saved.length && !ids.length ? [...collection.picks] : ids;
}

function vaultEntries(state) {
  const { book, tab, pins, filter, search } = state;
  if (tab === 'case') return pins.map((id) => book.byId.get(id));
  if (tab === 'cards') {
    const q = search.trim().toLowerCase();
    return book.cards.filter((card) => (!q || card.terms.some((term) => term.includes(q))) &&
      (filter === 'all' || card.level === Number(filter)));
  }
  if (tab !== 'medals') return book[tab];
  const entries = book.medals;
  if (filter === 'earned') return entries.filter((entry) => entry.earned);
  if (filter === 'next') return entries.filter(({ medal: m }) => !m.earned && m.value !== null)
    .sort((a, b) => b.medal.value / b.medal.goal - a.medal.value / a.medal.goal);
  if (filter === 'locked') return entries.filter((entry) => !entry.earned);
  return entries;
}

function vaultMedalMetric(m) {
  if (!m.earned) return medalProgress(m);
  const unit = {
    star: t(' 胜', ' wins'), spark: t(' 连胜', ' straight wins'), flame: t(' 连胜', ' straight wins'),
    calendar: m.id === 1 ? t(' 场', ' games') : t(' 天', ' days'), hex: t(' 格', ' slots'),
    shield: t(' 承伤', ' damage taken'), gold: t(' 金币', ' gold'), cat: t(' 助攻', ' assists'),
    flag: t(' 次阵亡', ' deaths'), target: t(' 次击杀', ' kills'),
    crown: t(' 位英雄', ' champions'), roster: t(' 位英雄', ' champions'),
  }[m.icon];
  return unit ? fmt(m.value) + unit : count(m.value);
}

function vaultSubject(entry, position = 0) {
  const { milestone, medal, award, record } = entry;
  let { rows, hero } = entry;
  let line, metric, subtitle, stat, cue = 'idle';
  if (medal) {
    line = medal.rule;
    subtitle = medalTiers()[medal.tier];
    metric = vaultMedalMetric(medal);
    stat = medal.stat;
    hero = milestone?.c || (medal.icon === 'cat' ? 350 : rows[0]?.c);
    if (entry.earned) cue = stat === 'pentas' ? 'spell' : 'dance';
  } else if (award) {
    const winner = winnerSpotlight(award, position);
    rows = winner.rows;
    hero = winner.portrait || (rows.length === 1 ? rows[0].c : null);
    metric = winner.metric;
    subtitle = winner.winner;
    stat = award.key;
    line = winner.speech;
    cue = 'dance';
  } else if (record) {
    stat = record.stat;
    hero = rows[0].c;
    metric = stat === 'day' ? count(busyCount) : stat === 'clean' ? count(record.value) : fmt(record.value);
    subtitle = stat === 'day' ? date(rows[0].date) : memoirName(hero);
    line = stat === 'day' ? t(`有 ${days(rows).length} 天达到这一场次。`,
      days(rows).length === 1 ? 'Your busiest day this year.' : `${days(rows).length} days shared this record.`)
      : stat === 'pentas' ? t(`用 ${record.value} 位英雄拿下 ${sum(rows, 'pentas')} 次五杀。`,
        `${sum(rows, 'pentas')} ${sum(rows, 'pentas') === 1 ? 'pentakill' : 'pentakills'} · ${record.value} ${record.value === 1 ? 'champion' : 'champions'}`)
      : stat === 'clean' ? t('整场零阵亡，直到胜利。', 'You won without a single death.')
      : rows.length > 1 ? t(`${count(rows.length)}对局并列纪录，最近一次在 ${date(rows[0].date)}。`,
        `${count(rows.length)} shared this record. The latest was on ${date(rows[0].date)}.`)
      : [date(rows[0].date), escapeText(modeName(queueOf(rows[0]))), score(rows[0])].filter(Boolean).join(' · ');
    cue = stat === 'pentas' ? 'spell' : 'idle';
  } else {
    const facts = memoirFacts(hero);
    subtitle = facts.title;
    line = facts.line;
    metric = count(rows.length);
  }
  return { rows, hero, metric, line, subtitle, stat, cue, milestone };
}
