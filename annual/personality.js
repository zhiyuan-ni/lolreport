// The snapshot is immutable for a given year and mode. Cache localized words and
// references to its own games only. No account or contact names belong here.
const profiles = new Map();
function styleProfile() {
  if (!profiles.has(lang)) profiles.set(lang, buildPersonality());
  return profiles.get(lang);
}

function playPeriod() {
  const starts = games.filter((g) => g.hour < 5);
  const late = starts.length;
  const night = late * 10 >= games.length * 3;
  const periods = [
    [t('凌晨', 'Early-hours '), 0, 5],
    [t('晨间', 'Morning '), 5, 12],
    [t('午后', 'Afternoon '), 12, 18],
    [t('晚间', 'Evening '), 18, 24],
  ];
  const peak = periods.filter(([, start, end]) => hours.slice(start, end).includes(hours[peakHour]));
  const period = night ? t('深夜', 'Midnight ') : peak.length === 1 ? peak[0][0] : t('随性', 'Free-form ');
  return { period, starts, late, night };
}

// The base axis retains the ten-result minimum and chart-order tie break.
// A combined title needs actual overlap in at least half the entire history.
function combatIdentity(axes, lead) {
  if (lead < 0) return;
  const a = axes[lead];
  const base = [
    ['damage', t('重炮手', 'Blaster'), t('火力全开', 'Heavy hitter')],
    ['survival', t('不倒翁', 'Survivor'), t('稳健生存', 'Survival')],
    ['teamwork', t('助攻王', 'Playmaker'), t('助攻不断', 'Team player')],
    ['frontline', t('守护者', 'Guardian'), t('前排担当', 'Front line')],
  ];
  const duo = {
    '01': [t('游击手', 'Skirmisher'), t('进退自如', 'Hit and run')],
    '02': [t('策应炮手', 'Catalyst'), t('火力支援', 'Fire support')],
    '03': [t('破阵先锋', 'Vanguard'), t('攻守兼备', 'Two-way play')],
    '12': [t('守望者', 'Sentinel'), t('长线支援', 'Lasting aid')],
    '13': [t('不动壁垒', 'Bulwark'), t('屹立不倒', 'Holding firm')],
    '23': [t('护阵者', 'Warden'), t('前线策应', 'Frontline aid')],
  };
  const also = axes.slice(0, 4).map((b, i) => {
    if (i === lead || b.total < 10 || b.hits * 2 < games.length) return;
    const pool = new Set(b.matches);
    const matches = a.matches.filter((g) => pool.has(g));
    if (matches.length * 2 >= games.length) return { i, b, matches };
  }).filter(Boolean).sort((x, y) => y.matches.length - x.matches.length);
  if (also.length) {
    const { i, b, matches } = also[0];
    const [role, label] = duo[[i, lead].sort().join('')];
    const hits = count(matches.length);
    return {
      role, label, matches, key: 'pair', symbol: 'balanced', emblem: t('双重专长', 'Combat duo'),
      value: pct(matches.length, games.length),
      caption: a.label + ' × ' + b.label + ' · ' + hits,
      why: t(
        `<b>${hits}</b>里，你的${a.label}和${b.label}同时达标，占全部对局的 <b>${pct(matches.length, games.length)}</b>。`,
        `In <b>${hits}</b>, you met both the ${a.label.toLowerCase()} and ${b.label.toLowerCase()} targets. That’s <b>${pct(matches.length, games.length)}</b> of your games.`,
      ),
    };
  }
  const [symbol, role, label] = base[lead];
  return {
    key: symbol, symbol, role, label, matches: a.matches, emblem: t('战斗风格', 'Combat style'),
    value: pct(a.hits, a.total), caption: a.label + ' · ' + fmt(a.hits) + ' / ' + fmt(a.total),
    why: t(
      `<b>${a.label}</b>是你的强项。${count(a.total)}里，有 <b>${count(a.hits)}</b>${a.rule}。`,
      `<b>${a.label}</b> stood out. In <b>${fmt(a.hits)} of ${count(a.total)}</b> you averaged ${a.rule.toLowerCase()}.`,
    ),
  };
}

// A tag represents an observable habit or event. Its list is also the history
// opened from the chart, so every number can be checked in the selected mode.
function playHabits({ starts, night }) {
  const n = games.length;
  const habits = [];
  function add(key, symbol, label, matches, value, caption, role = '', why = '') {
    if (matches.length) habits.push({ key, symbol, label, matches, value, caption, role, why });
  }
  const all = count(n);
  const mix = combined && modeMix();
  if (combined && mix.played.length >= 2) {
    const routes = mix.played.filter((r) => r.list.length * 5 >= n);
    if (routes.length >= 3) {
      const modes = new Set(routes.map((r) => r.m.Key));
      const rows = games.filter((g) => modes.has(queueOf(g).Mode));
      add('traveler', 'travel', t('多栖玩家', 'Multimode'), rows,
        t(modes.size + ' 种', modes.size + ' modes'), t('每种至少占两成', 'At least 20% each'), t('旅行家', 'Voyager'),
        t(`<b>${modes.size} 种模式</b>各占你全年对局的两成以上。换个战场，你依然玩得尽兴。`,
          `You gave <b>${modes.size} different modes</b> at least a fifth of your games each.`));
    } else if (mix.kind === 'close') {
      const m = mix.played[0].list.length;
      const tied = mix.tied.length > 1;
      const leaders = tied ? mix.tied : mix.played.slice(0, 2);
      const keys = new Set(leaders.map((r) => r.m.Key));
      const rows = games.filter((g) => keys.has(queueOf(g).Mode));
      const value = tied ? t('各 ' + count(m), fmt(m) + ' each') : fmt(m) + ' / ' + fmt(leaders[1].list.length);
      add('shared', 'travel', tied ? t('并驾齐驱', 'Shared lead') : t('双线出击', 'Two favorites'), rows,
        value, leaders.map((r) => modeName(r.m)).join(' · '), t('穿梭者', 'Switcher'), modeShareLine(mix.played));
    } else if (mix.kind === 'dominant') {
      const top = mix.played[0];
      add('home', 'loyal', t('主场常客', 'Home turf'), top.list, modeShareText(top.list.length, n),
        modeName(top.m) + ' · ' + count(top.list.length), t('驻场者', 'Regular'), modeShareLine(mix.played));
    }
  }
  if (hasSignature && coreGames.length * 2 >= n && n >= 3) {
    const pick = label('c', coreID);
    add('loyal', 'loyal', t('本命英雄', 'Loyal pick'), coreGames, pct(coreGames.length, n),
      pick + ' · ' + count(coreGames.length), t('专精者', 'Specialist'),
      t(`你的 ${all}对局里，<b>${pick}</b>登场了 <b>${count(coreGames.length)}</b>。`,
        `You returned to <b>${pick}</b> for <b>${fmt(coreGames.length)} of ${all}</b>.`));
  } else if (ranks.c.length >= 3) {
    const first = new Map();
    for (const g of games) if (g.c > 0) first.set(g.c, g);
    const picks = games.filter((g) => first.get(g.c) === g);
    const size = t(fmt(picks.length) + ' 位', fmt(picks.length) + ' picks');
    add('roster', 'roster', picks.length >= 100 ? t('百变英雄池', '100+ champions') : t('英雄足迹', 'New faces'),
      picks, size, t('每位英雄的年度首秀', 'Debut of each champion'), t('收藏家', 'Collector'),
      t(`这一年，你让 <b>${size}英雄</b>登上了战场。每一次首秀都值得回看。`,
        `You brought <b>${fmt(picks.length)} champions</b> into play across ${all}.`));
  }
  const together = social.together;
  if (together.length >= 3 && together.length * 2 >= social.covered.length) {
    add('social', 'social', t('好友同行', 'With friends'), together, count(together.length),
      t('与好友同队', 'Alongside a friend'), t('同行者', 'Companion'),
      t(`你的 ${all}对局里，至少有 <b>${count(together.length)}</b>和好友并肩作战。`,
        `You had a friend on your side in at least <b>${fmt(together.length)} of ${all}</b>.`));
  }
  const firsts = games.filter((g) => queueOf(g).Mode === 'arena' && g.s?.placement === 1);
  if (firsts.length) add('arena', 'balanced', t('擂台登顶', 'First place'), firsts, count(firsts.length),
    t('斗魂竞技场第一名', 'Arena first places'), t('擂主', 'Champion'),
    t(`你在斗魂竞技场拿下了 <b>${fmt(firsts.length)} 次第一名</b>。`,
      `You finished <b>first in Arena</b> ${firsts.length === 1 ? 'once' : fmt(firsts.length) + ' times'}.`));
  const pentas = fullGames.filter((g) => g.s.pentas > 0);
  const total = sum(pentas, 'pentas');
  if (total) add('penta', 'damage', total >= 5 ? t('五杀收藏家', 'Penta collector') : t('五杀时刻', 'Pentakill'),
    pentas, t(fmt(total) + ' 次', fmt(total) + (total === 1 ? ' penta' : ' pentas')), count(pentas.length));
  if (streak.length >= 5) add('streak', 'damage', t('连胜达人', 'Win streak'), streak.slice().reverse(),
    t(streak.length + ' 连胜', streak.length + ' wins'), t('最长连胜', 'Longest winning run'));
  const flawless = victories.filter((g) => g.s.deaths === 0);
  if (flawless.length >= 3) add('clean', 'survival', t('零阵亡', 'Flawless'), flawless,
    count(flawless.length), t('零阵亡获胜', 'Deathless wins'));
  const weekends = games.filter((g) => [0, 6].includes(new Date(g.date + 'T12:00Z').getUTCDay()));
  if (night && starts.length >= 3) add('night', 'time', t('深夜常客', 'Night owl'), starts,
    pct(starts.length, n), '00:00 – 04:59 · ' + count(starts.length));
  if (weekends.length * 3 >= n * 2 && days(weekends).length >= 3) add('weekend', 'time',
    t('周末开战', 'Weekender'), weekends, pct(weekends.length, n), t('周六和周日', 'Saturday and Sunday'),
    t('周末客', 'Weekender'),
    t(`你的 ${all}对局里，有 <b>${count(weekends.length)}</b>在周末开打。`,
      `<b>${fmt(weekends.length)} of ${all}</b> began on the weekend.`));
  const monthsPlayed = monthly.filter(Boolean).length;
  if (monthsPlayed >= 6) add('regular', 'time', t('常来常往', 'Regular'), games,
    t(monthsPlayed + ' 个月', monthsPlayed + ' months'), t('有对局的月份', 'Months with games'),
    t('常驻客', 'Regular'), t(`今年有 <b>${monthsPlayed} 个月</b>都留下了你的足迹。`,
      `You played in <b>${monthsPlayed} different months</b> this year.`));
  if (active.length >= 2 && monthsPlayed < 6) add('days', 'time', t('活跃日历', 'Active days'), games,
    t(fmt(active.length) + ' 天', fmt(active.length) + ' days'), t('有对局的日子', 'Days with games'));
  if (!habits.length || n < 3) add('debut', 'explorer', t('年度首战', 'Opening game'), [firstGame],
    count(1), date(firstGame.date) + ' · ' + label('c', firstGame.c));
  return habits;
}

function buildPersonality() {
  const axes = profileAxes();
  const rhythm = playPeriod();
  const lead = axes.slice(0, 4).reduce((best, a, i) =>
    a.total >= 10 && a.hits > 0 && (best < 0 || a.share > axes[best].share) ? i : best, -1);
  const style = combatIdentity(axes, lead);
  const habits = playHabits(rhythm);
  const habit = (key) => habits.find((x) => x.key === key);
  const n = games.length;
  const repeated = (h, share) => h && h.matches.length >= share * n;
  // A tiny subset with complete stats cannot define an otherwise unrelated year.
  const combat = repeated(style, .2) ? style : null;
  const frequent = (key, share) => repeated(habit(key), share) && habit(key);
  const signature = [
    frequent('arena', .3),
    frequent('loyal', .75),
    habit('traveler'),
    frequent('social', .75),
  ].find(Boolean);
  const candidate = combat?.key === 'pair' ? combat : signature ||
    combat || habit('shared') || habit('home') ||
    ((ranks.c.length >= 30 || ranks.c.length * 2 >= n) && habit('roster')) ||
    habit('weekend') || habit('regular') || habit('loyal');
  const identity = n >= 10 ? candidate : null;
  const role = identity ? identity.role : t('探险家', 'Explorer');
  const symbol = identity ? identity.symbol : 'explorer';
  const emblem = identity?.emblem || {
    loyal: identity?.key === 'home' ? t('模式偏好', 'Mode mix') : t('英雄偏好', 'Champion pick'),
    social: t('好友同行', 'Friendship'), explorer: t('年度足迹', 'First steps'),
    roster: t('英雄图鉴', 'Champion pool'), travel: t('模式偏好', 'Mode mix'),
    time: t('活跃节奏', 'Play rhythm'), balanced: t('斗魂竞技场', 'Arena'),
  }[symbol];
  const why = identity ? identity.why : n === 1 ? t(
    `<b>${date(firstGame.date)}</b>，你选择了<b>${label('c', firstGame.c)}</b>，打响今年的第一场${ownGames()}对局。`,
    `On <b>${date(firstGame.date)}</b>, you picked <b>${label('c', firstGame.c)}</b> to open your year.`,
  ) : t(
    `从<b>${date(firstGame.date)}</b>的${label('c', firstGame.c)}开始，你在 ${count(n)}对局里使用了 <b>${ranks.c.length} 位英雄</b>。`,
    `Your year began with ${label('c', firstGame.c)} on <b>${date(firstGame.date)}</b>. You played <b>${ranks.c.length} ${ranks.c.length === 1 ? 'champion' : 'champions'}</b> across ${count(n)}.`,
  );
  // Prefer one event and one recurring pattern over four variations on a total.
  const traits = [...new Set([identity, combat, habit('penta') || habit('arena') || habit('streak'),
    habit('traveler') || habit('shared') || habit('loyal') || habit('roster'), habit('social'),
    habit('night') || habit('weekend'), ...habits].filter(Boolean))].slice(0, 4);
  const hero = identity ? group(identity.matches, 'c')[0]?.[0] || firstGame.c : firstGame.c;
  return { name: rhythm.period + role, role, period: rhythm.period, late: rhythm.late, night: rhythm.night,
    axes, lead, combatTitle: !!combat && identity === combat, traits, tags: traits.map((item) => item.label), symbol, emblem, hero, why };
}

const personaTitle = () => t('年度人格', 'Play style');
const personaMore = () => t('查看画像', 'View profile');
const personaPoster = () => `<button type="button" class="persona-poster" data-poster="profile" aria-haspopup="dialog">
  ${icon('poster')}${t('人格海报', 'Style poster')}</button>`;

function traitList(profile, compact = false) {
  return `<div class="traits${compact ? ' compact' : ''}">${profile.traits.map((item) =>
    `<button type="button" data-trait="${item.key}" aria-haspopup="dialog">
      <span><b>${item.label}</b>${compact ? '' : `<small>${item.caption}</small>`}</span>
      <strong>${escapeText(item.value)}</strong>${nextArrow}</button>`).join('')}</div>`;
}

function personaOverview(profile) {
  return `<section class="persona-banner" aria-label="${personaTitle()}">
    <button class="persona-open" data-profile aria-haspopup="dialog">${personalitySeal(profile.symbol)}
      <span><small>${personaTitle()}</small><b>${profile.name}</b></span>${nextArrow}
    </button>${traitList(profile, true)}
  </section>`;
}

function addPersonality(add) {
  const p = styleProfile();
  add('personality', splash(p.hero), 'cover', personaTitle(), p.name, line(p.why) + traitList(p, true),
    `<button class="radar-card" data-profile aria-label="${personaMore()}" aria-haspopup="dialog">${personalityChart(p)}</button>
    <div class="persona-actions"><button class="text-action" data-profile aria-haspopup="dialog">${personaMore()} →</button>${personaPoster()}</div>`);
}

function profileBody(p) {
  const rows = p.axes.map((a, i) => {
    const link = a.matches.length > 0;
    const tag = link ? `button data-axis="${i}" aria-haspopup="dialog"` : 'div';
    return `<${tag} class="axis-row">
      <b>${a.label}</b><strong>${pct(a.hits, a.total)}</strong>
      <small>${a.total ? fmt(a.hits) + ' / ' + fmt(a.total) : '—'}</small>
      <span>${a.rule}</span>${link ? nextArrow : ''}</${link ? 'button' : 'div'}>`;
  }).join('');
  const standards = pacesHere.length < 2 ? '' : pacesHere.map((k) => {
    const r = paceRules(paces[k] || paces.mayhem);
    return `<p><b>${paceNames()[k] || paceNames().mayhem}</b> · ${[r.damage, r.deaths, r.assists, r.taken].join(t('。', '. '))}</p>`;
  }).join('');
  return `<div class="persona-report">
    <div class="persona-intro">
      <div><h3>${personalitySeal(p.symbol)}${p.emblem}</h3><p>${p.why}</p>${personaPoster()}</div>
      ${personalityChart(p)}
    </div>
    ${traitList(p)}
    <details class="axis-details"><summary>${t('六维数据', 'Six dimensions')}</summary>
      ${rows}<p>${t('柏林时间午夜至凌晨 5 点开局', 'Midnight to 5 am in Berlin')} · ${count(p.late)} · ${pct(p.late, games.length)}</p>
      ${standards}
    </details>
  </div>`;
}

function profileDetails() {
  const profile = styleProfile();
  showGuide(profile.name, modeName() + ' · ' + count(games.length), profileBody(profile), 'profile-notes');
  guideChampion(profile.hero);
}

document.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-profile], button[data-trait], button[data-axis]');
  if (!button) return;
  if (button.hasAttribute('data-profile')) return profileDetails();
  const profile = styleProfile();
  const row = button.hasAttribute('data-axis') ? profile.axes[Number(button.dataset.axis)] :
    profile.traits.find((x) => x.key === button.dataset.trait);
  if (!row?.matches.length) return;
  stopPlay();
  detail('history', 0, row.matches, row.label);
});
