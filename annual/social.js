// Contacts are local to this report. The game data uses indexes rather than player IDs.
function buildSocial(list, contacts, yearGames = list) {
  const people = contacts.map((who, id) => ({ ...who, id, ally: [], enemy: [], pairs: new Map() }));
  const covered = list.filter((g) => g.r);
  const sizes = Array.from({ length: 5 }, () => []);
  for (const g of covered) {
    const friends = g.r.a;
    sizes[friends.length].push(g);
    for (const id of friends) {
      const p = people[id];
      p.ally.push(g);
      for (const other of friends) {
        if (id === other) continue;
        if (!p.pairs.has(other)) p.pairs.set(other, []);
        p.pairs.get(other).push(g);
      }
    }
    for (const id of g.r.e) people[id].enemy.push(g);
  }
  for (const p of people) {
    p.results = withStats(p.ally, 'won');
    p.wins = sum(p.results, 'won');
    p.losses = p.results.length - p.wins;
  }
  const byGames = (a, b) => b.ally.length - a.ally.length || a.id - b.id;
  const byEnemy = (a, b) => b.enemy.length - a.enemy.length || a.id - b.id;
  const partners = people.filter((p) => p.friend && p.ally.length).sort(byGames);
  const golden = partners
    .filter((p) => p.results.length >= 10)
    .sort(
      (a, b) =>
        b.wins * a.results.length - a.wins * b.results.length ||
        b.results.length - a.results.length ||
        byGames(a, b),
    );
  const trouble = partners.filter((p) => p.losses > 0).sort((a, b) => b.losses - a.losses || byGames(a, b));
  const rivals = people.filter((p) => p.enemy.length >= 2).sort(byEnemy);
  const versus = people.filter((p) => p.friend && p.enemy.length).sort(byEnemy);
  // A contact keeps the same alias throughout a year, even when switching modes.
  // Sort aliases by annual encounters, independently of the visible leaderboard.
  const totals = people.map(() => [0, 0]);
  for (const { r } of yearGames) {
    if (!r) continue;
    for (const id of r.a) totals[id][0]++;
    for (const id of r.e) totals[id][1]++;
  }
  const byYear = (a, b) => totals[b.id][0] - totals[a.id][0] ||
    totals[b.id][1] - totals[a.id][1] || a.id - b.id;
  for (const friend of [true, false]) {
    people.filter((p) => Boolean(p.friend) === friend).sort(byYear).forEach((p, i) => (p.alias = i + 1));
  }
  const together = covered.filter((g) => g.r.a.length);
  const across = covered.filter((g) => g.r.e.some((id) => people[id].friend));
  const edges = partners.reduce((n, p) => n + p.pairs.size, 0) / 2;
  return { people, covered, partners, golden, trouble, rivals, versus, sizes, together, across, edges };
}
const social = buildSocial(games, data.Contacts || [], data.Games);
let hiddenNames = data.Anonymous || pageOptions.get('masked') === '1';
const socialAlias = (p) => (p.friend ? t('好友', 'Friend') : t('对手', 'Rival')) + ' ' + pad(p.alias);
const nicknameCounts = new Map();
for (const p of social.people) {
  if (p.name) nicknameCounts.set(p.name, (nicknameCounts.get(p.name) || 0) + 1);
}
function nameOf(p) {
  if (hiddenNames || !p.name) return socialAlias(p);
  return nicknameCounts.get(p.name) > 1 ? p.name + ' · ' + socialAlias(p) : p.name;
}
const nick = (p) => escapeText(nameOf(p));
const socialTitle = (k) =>
  ({
    partners: t('年度最佳搭子', 'Most games together'),
    golden: t('黄金搭档', 'Golden duo'),
    trouble: t('患难之交', 'Through the losses'),
    network: t((ownGames() || '我的') + '朋友圈', 'Friend network'),
    rivals: t('宿命对手', 'Recurring rivals'),
    versus: t('相爱相杀', 'Friends as foes'),
    solo: t('同队好友人数', 'Friends on your team'),
  })[k];
const against = (k) => k === 'rivals' || k === 'versus';
const personGames = (p, k) =>
  against(k)
    ? p.enemy
    : k === 'trouble'
      ? p.ally.filter((g) => g.s?.won === 0)
      : k === 'golden'
        ? p.results
        : p.ally;
function privacyControl() {
  if (data.Anonymous) return '';
  const text = hiddenNames ? t('显示昵称', 'Show names') : t('隐藏昵称', 'Hide names');
  const path =
    'M2 12Q12 -3 22 12Q12 27 2 12 M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12' + (hiddenNames ? 'M3 3L21 21' : '');
  return `<button type="button" class="privacy" data-privacy aria-label="${text}" title="${text}" aria-pressed="${hiddenNames}">${glyph(path)}<span>${text}</span></button>`;
}
const contactMark = (p) =>
  `<i class="contact-mark tone-${p.id % 5}" aria-hidden="true">${hiddenNames || !p.name ? pad(p.alias) : escapeText(Array.from(p.name)[0].toUpperCase())}</i>`;
const contactButton = (key, p, body, cls) =>
  `<button class="${cls}" data-social-games="${key}" data-who="${p.id}" aria-haspopup="dialog">${body}</button>`;
function socialRow(p, k, i) {
  const list = against(k) ? p.enemy : p.ally;
  const metric =
    k === 'golden' ? rate(list) : k === 'trouble' ? t(p.losses + ' 负', p.losses + ' L') : count(list.length);
  const sub =
    k === 'golden' || k === 'trouble'
      ? t(`${p.wins} 胜 · ${p.losses} 负`, `${p.wins} W · ${p.losses} L`)
      : t('胜率 ', 'Win rate ') + rate(list);
  return contactButton(
    k,
    p,
    `<em>${pad(i + 1)}</em>${contactMark(p)}<span><b>${nick(p)}</b><small>${sub}</small></span><strong>${metric}</strong>`,
    'social-row',
  );
}
function socialBoard(k) {
  const rows = social[k];
  return `<div class="social-preview">${rows
    .slice(0, 3)
    .map((p, i) => socialRow(p, k, i))
    .join('')}</div>
 <button class="text-action" data-social-board="${k}">${t('完整榜单', 'See all')} · ${rows.length} →</button>`;
}
function addSocialChapters(add) {
  const { covered, partners, golden, trouble, rivals, versus, sizes, together, across, edges } = social;
  if (!covered.length) return;
  const page = (art, layout, key, title, body, detail) =>
    add(
      key,
      art,
      layout,
      socialTitle(key),
      title,
      detail ? body : '',
      `<div class="social-page">${detail || body}</div>`,
    );
  const best = partners[0];
  if (best) {
    const list = best.ally;
    page(
      'Nunu',
      'number',
      'partners',
      partners[1]?.ally.length === list.length ? t('并列最多同队', 'A shared lead') : t('最常并肩的你们', 'Side by side'),
      contactButton(
        'partners',
        best,
        `${contactMark(best)}<b>${nick(best)}</b>${nextArrow}`,
        'partner-name',
      ) +
        fig(list.length, t('场同队', 'games together')) +
        line(
          t(
            `从 ${date(list.at(-1).date)} 到 ${date(list[0].date)}，你们在 <b>${days(list).length}</b> 天里一起上过${onAbyss ? '桥' : '场'}。`,
            `You played together on <b>${days(list).length}</b> days, from ${date(list.at(-1).date)} to ${date(list[0].date)}.`,
          ),
        ),
      grid([
        [best.results.length ? best.wins : '—', t('共同胜利', 'Wins')],
        [rate(list), t('同队胜率', 'Win rate')],
        [partners.length, t('同队好友总数', 'Friends played with')],
      ]) +
        `<div class="duo-links"><button class="text-action" data-duo="${best.id}">${t('双人报告', 'Duo recap')} →</button><button class="text-action" data-social-board="partners">${t('全部搭子', 'All teammates')} →</button></div>`,
    );
  }
  if (golden.length) {
    page(
      'Taric',
      'ranking',
      'golden',
      t('默契满分', 'In sync'),
      line(
        t(
          `和 <b>${nick(golden[0])}</b> 同队时，你们赢下了 ${golden[0].results.length} 场中的 <b>${golden[0].wins}</b> 场。`,
          `You and <b>${nick(golden[0])}</b> won <b>${golden[0].wins}</b> of ${golden[0].results.length} games.`,
        ),
      ) +
        socialBoard('golden'),
    );
  }
  if (trouble.length) {
    page(
      'Amumu',
      'ranking',
      'trouble',
      t('输也一起扛', 'Through thick and thin'),
      line(
        t(
          `和 <b>${nick(trouble[0])}</b> 并肩输过 <b>${trouble[0].losses}</b> 场，也一起赢过 <b>${trouble[0].wins}</b> 场。`,
          `You and <b>${nick(trouble[0])}</b> shared <b>${trouble[0].losses}</b> losses and <b>${trouble[0].wins}</b> wins.`,
        ),
      ) +
        socialBoard('trouble'),
    );
  }
  if (partners.length) {
    page(
      'Milio',
      'comparison',
      'network',
      t((ownGames() || '我的') + '朋友圈', 'Your circle'),
      `<div class="circle-caption">${t(`<b>${partners.length}</b> 位好友同队 · <b>${edges}</b> 对好友同场`, `<b>${partners.length}</b> teammates · <b>${edges}</b> pairs`)}</div>` +
        networkChart(null) +
        `<button class="text-action" data-net="all">${t('探索全部好友', 'Explore all friends')} →</button>`,
    );
  }
  if (rivals.length) {
    page(
      'Zed',
      'ranking',
      'rivals',
      t('又遇见你了', 'We meet again'),
      line(
        t(
          `有 <b>${rivals.length}</b> 位对手不止一次站在${onAbyss ? '桥的另一端' : '你的对面'}。`,
          `You faced <b>${rivals.length}</b> opponents more than once.`,
        ),
      ) +
        socialBoard('rivals') + memoryLink('opponents'),
    );
  }
  if (versus.length) {
    page(
      'Rakan',
      'ranking',
      'versus',
      t('好友在对面', 'On opposite sides'),
      line(
        t(
          `<b>${across.length}</b> 场里，<b>${versus.length}</b> 位好友成了你的对手。`,
          `In <b>${across.length}</b> games you faced <b>${versus.length}</b> current friends.`,
        ),
      ) +
        socialBoard('versus') + memoryLink('opponents'),
    );
  }
  if (!together.length) return;
  const solo = sizes[0];
  const bars = sizes
    .map(
      (rows, i) =>
        `<button data-size="${i}" ${!rows.length ? 'disabled' : ''}><span>${sizeLabel(i)}</span><i><em style="width:${(100 * rows.length) / covered.length}%"></em></i><b>${fmt(rows.length)}</b><small>${rate(rows)}</small></button>`,
    )
    .join('');
  page(
    'Shen',
    'comparison',
    'solo',
    t('身边的队友', 'On your side'),
    fig(pct(solo.length, covered.length), '') +
      line(
        t(
          `<b>${solo.length}</b> 场没有好友同队，另有 <b>${together.length}</b> 场身边有好友。`,
          `<b>${solo.length}</b> games without friends, <b>${together.length}</b> with friends.`,
        ),
      ),
    `<div class="solo-bars"><div><span>${t('同队好友', 'Friends')}</span><i></i><b>${t('场次', 'Games')}</b><small>${t('胜率', 'Win rate')}</small></div>${bars}</div>`,
  );
}
const sizeLabel = (n) =>
  n ? t(n + ' 位好友', n + (n === 1 ? ' friend' : ' friends')) : t('没有好友', 'No friends');

function neighbours(hub) {
  if (!hub) return social.partners.map((p) => ({ p, n: p.ally.length }));
  return [...hub.pairs]
    .map(([id, rows]) => ({ p: social.people[id], n: rows.length }))
    .sort((a, b) => b.n - a.n || a.p.id - b.p.id);
}
function networkChart(hub) {
  const list = neighbours(hub).slice(0, 6);
  const points = [
    [50, 14],
    [83, 32],
    [83, 72],
    [50, 88],
    [17, 72],
    [17, 32],
  ];
  const coords = list.map((_, i) => points[Math.floor((i * 6) / list.length)]);
  const links = [];
  function connect([x, y], [a, b], n, spoke) {
    links.push(
      `<line class="${spoke ? 'spoke' : 'bridge'}" x1="${x}%" y1="${y}%" x2="${a}%" y2="${b}%" stroke-width="${Math.min(7, 0.8 + Math.sqrt(n) * 0.42)}"><title>${count(n)}</title></line>`,
    );
  }
  list.forEach(({ p, n }, i) => {
    connect([50, 51], coords[i], n, true);
    for (let j = 0; j < i; j++) {
      const games = p.pairs.get(list[j].p.id);
      if (games) connect(coords[i], coords[j], games.length, false);
    }
  });
  const bubble = (p, n, [x, y], center = false) =>
    `<button type="button" class="circle-person ${center ? 'hub' : ''}" style="left:${x}%;top:${y}%" data-net="${center ? 'all' : p.id}" title="${p ? nick(p) : t('我', 'Me')} · ${count(n)}">${p ? contactMark(p) : ' <i class="contact-mark">✦</i>'}<span><b>${p ? nick(p) : t('我', 'Me')}</b> ${fmt(n)}</span></button>`;
  return `<div class="circle-map"><svg aria-hidden="true">${links.join('')}</svg>${bubble(hub, hub ? hub.ally.length : social.together.length, [50, 51], true)}${list.map(({ p, n }, i) => bubble(p, n, coords[i])).join('')}</div>`;
}

let lastSocialView;
let privacyTimer;
function privacyNotice() {
  clearTimeout(privacyTimer);
  document.querySelectorAll('.privacy-notice').forEach((el) => el.remove());
  if (!hiddenNames) return;
  const notice = document.createElement('div');
  notice.className = 'privacy-notice';
  notice.setAttribute('role', 'status');
  notice.textContent = t(
    '仅隐藏了屏幕上的昵称。如需分享，请在年度总览导出匿名版 HTML 或海报。',
    'Names hidden on screen only. Export an anonymous HTML copy or poster from Overview to share.',
  );
  (guide.open ? guide : document.body).append(notice);
  privacyTimer = setTimeout(() => notice.remove(), 4200);
}
function showSocial(view, title, subtitle, body, tools = '') {
  lastSocialView = view;
  showGuide(title, subtitle, body, 'social-dialog', tools);
  guide.querySelector('.dismiss').insertAdjacentHTML('beforebegin', privacyControl());
}
function openSocialBoard(k) {
  const list = social[k];
  const prompt = data.Anonymous ? t('搜索代号', 'Find an alias') : t('搜索昵称或代号', 'Find a player');
  showSocial(
    () => openSocialBoard(k),
    socialTitle(k),
    '',
    `<div class="social-list"></div>`,
    `<div class="album-fields social-search"><input type="search" autocomplete="off" placeholder="${prompt}" aria-label="${prompt}"><span aria-live="polite"></span></div>`,
  );
  const field = guide.querySelector('input');
  const update = () => {
    const q = field.value.trim().toLowerCase();
    let total = 0;
    guide.querySelector('.social-list').innerHTML =
      list
        .map((p, i) => {
          if (!nameOf(p).toLowerCase().includes(q) && !socialAlias(p).toLowerCase().includes(q)) return '';
          total++;
          return socialRow(p, k, i);
        })
        .join('') || t('没有匹配的玩家。', 'No players match your search.');
    guide.querySelector('.social-search span').textContent = total + ' / ' + list.length;
    guide.scrollTop = 0;
  };
  field.addEventListener('input', update);
  update();
}
function openNetwork(id) {
  const hub = id === 'all' ? null : social.people[+id];
  const list = neighbours(hub);
  const items = list
    .map(
      ({ p, n }) =>
        `<div class="connection"><button data-net="${p.id}">${contactMark(p)}<b>${nick(p)}</b></button><button data-pair="${p.id}" data-center="${id}">${count(n)} →</button></div>`,
    )
    .join('');
  showSocial(
    () => openNetwork(id),
    hub ? nick(hub) : socialTitle('network'),
    '',
    `<div class="network-panel"><div>${networkChart(hub)}</div>
  <div class="connections"><button class="network-home" data-net="all">${hub ? t('← 回到我的朋友圈', '← Back to my circle') : t('全部同队好友', 'All teammates')} · ${list.length}</button>
  ${items || t('没有其他好友与这位玩家同时出现在你队里。', 'No other friends were on your team with this player.')}</div></div>`,
    `<button class="return-link" data-memories>← ${memoryTitle()}</button>${hub ? `<button class="return-link duo-link" data-duo="${hub.id}">${t('双人报告', 'Duo recap')} →</button>` : ''}`,
  );
}
function openSocialGames(k, id, center) {
  let list,
    title,
    back = '';
  if (k === 'size') {
    list = social.sizes[id];
    title = sizeLabel(id);
  } else {
    const p = social.people[id];
    title = nick(p);
    if (k === 'pair') {
      const hub = center === 'all' ? null : social.people[+center];
      list = hub ? hub.pairs.get(p.id) : p.ally;
      if (hub) title = nick(hub) + ' × ' + title;
      back = `<button class="return-link" data-net="${center}">← ${socialTitle('network')}</button>`;
    } else {
      list = personGames(p, k);
      back = `<button class="return-link" data-social-board="${k}">← ${socialTitle(k)}</button>`;
    }
  }
  if (!list?.length) return;
  if (k !== 'size' && k !== 'pair' && social.people[id].ally.length)
    back += `<button class="return-link duo-link" data-duo="${id}">${t('双人报告', 'Duo recap')} →</button>`;
  const side = against(k)
    ? t('对阵', 'Against')
    : k === 'size'
      ? t('同队好友人数', 'Friends on your team')
      : t('同队', 'Together');
  const dateRange = date(list.at(-1).date) + ' – ' + date(list[0].date);
  showSocial(
    () => openSocialGames(k, id, center),
    title,
    side + ' · ' + count(list.length) + rateLine(list) + ' · ' + dateRange,
    `<div class="highlight-list"></div><button class="social-more"></button>`,
    back,
  );
  fillGames(list, gameCard);
}
function fillGames(list, draw) {
  if (list.length && list.every((g) => g.c === list[0].c)) guideChampion(list[0].c);
  const more = guide.querySelector('.social-more');
  let limit = 0;
  function loadMore() {
    const rows = list.slice(limit, limit + 12);
    guide.querySelector('.highlight-list').insertAdjacentHTML('beforeend', rows.map(draw).join(''));
    limit += rows.length;
    more.hidden = limit >= list.length;
    more.textContent = t('加载更多', 'Load more') + ' · ' + limit + ' / ' + list.length;
  }
  more.onclick = loadMore;
  loadMore();
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (!data.Anonymous && d.privacy !== undefined) {
    hiddenNames = !hiddenNames;
    stopPlay();
    if (page === 'story') renderStory();
    else if (page === 'overview') render(false);
    else renderNavigation();
    if (comparePanel.open) renderComparison('[data-privacy]', true);
    else if (guide.open && guide.classList.contains('social-dialog')) lastSocialView();
    else
      $(page === 'story' ? '#story [data-privacy]' : '#privacy-slot button')?.focus({ preventScroll: true });
    privacyNotice();
  }
  if (d.socialBoard) openSocialBoard(d.socialBoard);
  if (d.net !== undefined) openNetwork(d.net);
  if (d.socialGames) openSocialGames(d.socialGames, +d.who);
  if (d.pair !== undefined) openSocialGames('pair', +d.pair, d.center);
  if (d.size !== undefined) openSocialGames('size', +d.size);
});
