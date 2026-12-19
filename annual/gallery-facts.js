// Every memory retains the exact selected-mode matches, newest first.
// Calendar differences use civil date keys, independent of DST or the viewer's time zone.
const galleryGap = (later, earlier) => (Date.parse(later.date) - Date.parse(earlier.date)) / 86400000;
const galleryRange = (rows) => rows[0].date === rows.at(-1).date
  ? date(rows[0].date) : date(rows.at(-1).date) + ' – ' + date(rows[0].date);
const galleryStory = (rows, caption, line) => ({ rows, caption, line });

function galleryHours(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  if (!hours) return minutes ? t(`${minutes} 分钟`, `${minutes} min`) : t(`${seconds} 秒`, `${seconds} sec`);
  if (!minutes) return t(`${hours} 小时`, `${hours} hr`);
  return t(`${hours} 小时 ${minutes} 分钟`, `${hours} hr ${minutes} min`);
}

function galleryNights() {
  const nights = buckets(games.filter((g) => evening(g)), evening);
  const timed = nights.filter((night) => night.length >= 2 && night.every((g) => g.s?.seconds > 0));
  const longest = timed.reduce((max, rows) => Math.max(max, sum(rows, 'seconds')), 0);
  const stories = timed.filter((rows) => sum(rows, 'seconds') === longest).map((rows) => {
    const played = galleryHours(longest);
    return galleryStory(rows, played,
      t(`那一晚，你打了 ${count(rows.length)}，在游戏里度过了 ${played}。`,
        `You spent ${played} in ${count(rows.length)} that night.`));
  });
  const dawn = nights.map((rows) => rows[0]).filter((g) => g.hour === 4).sort((a, b) => b.date.localeCompare(a.date));
  return { stories, dawn };
}

// New snapshots contain separate, unnamed, year-local guest references.
// A legacy export can still prove repeated opponents and friends changing sides.
function galleryVisitors(g) {
  const visitors = new Map();
  if (!g.r) return visitors;
  for (const id of g.r.a) if (social.people[id]?.friend) visitors.set('f' + id, true);
  for (const id of g.r.e) {
    if (social.people[id]?.friend) visitors.set('f' + id, false);
    else if (!g.guests && social.people[id]) visitors.set('r' + id, false);
  }
  for (const ref of g.guests || []) visitors.set('v' + Math.abs(ref), ref > 0);
  return visitors;
}

function galleryMeetings() {
  const runs = [], changes = new Map();
  let active = new Map();
  const opponents = new Map();
  for (let i = games.length - 1; i >= 0; i--) {
    const g = games[i];
    const current = new Map();
    const day = Date.parse(g.date) / 86400000;
    for (const [person, ally] of galleryVisitors(g)) {
      if (!person.startsWith('f')) {
        const run = active.get(person) || { first: i, last: i, person };
        if (run.first === i + 1) runs.push(run);
        run.last = i;
        current.set(person, run);
      }
      if (!ally) {
        opponents.set(person + '/' + day, i);
      } else {
        const previous = person + '/' + (day - 1);
        const earlier = opponents.get(previous);
        if (earlier === undefined) continue;
        const key = earlier + '/' + i;
        if (!changes.has(key)) changes.set(key, { rows: [g, games[earlier]], people: [] });
        changes.get(key).people.push(person);
        opponents.delete(previous);
      }
    }
    // A missing roster or an intervening game without the visitor ends the run.
    active = current;
  }
  // Visitors sharing exactly the same run make a single page in the album.
  const repeats = buckets(runs, (r) => r.first + '/' + r.last).map((group) => {
    const { first, last } = group[0];
    const rows = games.slice(last, first + 1);
    const n = group.length;
    return { ...galleryStory(rows, count(rows.length),
      t(`连续 ${count(rows.length)}，你都遇到了同样的 ${n} 位路人。`,
        `You met the same ${n === 1 ? 'player' : n + ' players'} in ${count(rows.length)} in a row.`)),
      people: group.map((r) => r.person) };
  }).sort((a, b) => b.rows.length - a.rows.length || b.rows[0].date.localeCompare(a.rows[0].date));
  const switches = [...changes.values()].reverse().map(({ rows, people }) => {
    const name = people.length === 1 && people[0].startsWith('f') ? nick(social.people[+people[0].slice(1)]) : '';
    const n = people.length;
    const who = name || t(n === 1 ? '一位玩家' : `${n} 位玩家`, n === 1 ? 'One player' : `${n} players`);
    return { ...galleryStory(rows, t('相隔一天', 'One day apart'),
      t(`${date(rows[1].date)}还在对面的${who}，第二天就和你成了队友。`,
        `${who} faced you on ${date(rows[1].date)} and joined your team the next day.`)), people };
  });
  return { repeats, switches };
}

function galleryReturns() {
  const newer = new Map(), stories = [];
  for (const before of games) {
    const after = newer.get(before.c);
    newer.set(before.c, before);
    if (!after) continue;
    const gap = galleryGap(after, before);
    if (gap < 60) continue;
    const hero = memoirName(before.c);
    stories.push({ ...galleryStory([after, before], t(`相隔 ${gap} 天`, `${gap} days apart`),
      t(`${date(before.date)}之后，过了 ${gap} 天，你才再次选出${hero}。`,
        `After ${date(before.date)}, it was ${gap} days before you played ${hero} again.`)), gap });
  }
  return stories.sort((a, b) => b.gap - a.gap || b.rows[0].date.localeCompare(a.rows[0].date));
}

function galleryFacts() {
  const collection = [];
  const add = (kind, group, title, scenes) => {
    if (scenes.length) collection.push({ kind, group, title, scenes });
  };
  const nights = galleryNights();
  const { switches, repeats } = galleryMeetings();
  const once = new Set(ranks.c.filter(([, n]) => n === 1).map(([id]) => id));
  const only = games.filter((g) => once.has(g.c));
  const win = games.find((g) => g.s?.won === 1);
  add('night', 'time', t('最漫长的一夜', 'The longest night'), nights.stories);
  add('return', 'heroes', t('久违的重逢', 'Together again'), galleryReturns());
  add('sides', 'people', t('从对手到队友', 'From rivals to allies'), switches);
  if (nights.dawn.length) {
    const n = nights.dawn.length;
    add('dawn', 'time', t('凌晨四点的最后一场', 'One last game at 4 AM'), [
      galleryStory(nights.dawn, t(`${n} 个夜晚`, n === 1 ? 'One night' : `${n} nights`),
        t(`有 ${n} 个夜晚，你在凌晨四点多开了当晚的最后一局。`,
          n === 1 ? 'One night, your final game started in the four o’clock hour.'
            : `On ${n} nights, your final game started between 4 and 5 AM.`)),
    ]);
  }
  add('repeat', 'people', t('又遇见你了', 'We meet again'), repeats);
  if (only.length) {
    const n = only.length;
    add('once', 'heroes', t('一面之缘', 'Just one game'), [
      galleryStory(only, t(`${n} 位英雄`, `${n} champion${n === 1 ? '' : 's'}`),
        t(`这一年，有 ${n} 位英雄只陪你打过一场。`,
          n === 1 ? 'You played exactly one game with this champion.' : `You played these ${n} champions just once each.`)),
    ]);
  }
  if (busyCount > 1) {
    const dates = buckets(games, (g) => g.date).filter((rows) => rows.length === busyCount);
    add('busy', 'time', t('最疯狂的一天', 'Your busiest day'), dates.map((rows) => {
      const n = group(rows, 'c').length;
      return galleryStory(rows, count(busyCount),
        t(`这一天，你用 ${n} 位英雄打了 ${count(busyCount)}。`,
          `You played ${count(busyCount)} with ${n} champion${n === 1 ? '' : 's'} that day.`));
    }));
  }
  if (win) {
    add('win', 'heroes', t('最后一场胜利', 'The last win'), [
      galleryStory([win], memoirName(win.c),
        t(`${date(win.date)}，${memoirName(win.c)}为你拿下了这一年的最后一场胜利。`,
          `You took your last win of the year with ${memoirName(win.c)} on ${date(win.date)}.`)),
    ]);
  }
  // With only one match, collect its details in one place instead of repeating it.
  if (games.length === 1 || !collection.length) {
    const g = firstGame;
    const title = games.length === 1 ? t('唯一的一战', 'One game together') : t('年度首战', 'Where it began');
    const line = [memoirName(g.c), escapeText(modeName(queueOf(g))), outcome(g), score(g)].filter(Boolean).join(' · ');
    return [{ kind: 'first', group: 'heroes', title, scenes: [galleryStory([g], date(g.date), line)] }];
  }
  return collection;
}
