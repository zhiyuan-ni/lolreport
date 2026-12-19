const sections = () => [
  [t('年度回忆', 'Year in review'), modeTheme.art],
  [t('英雄故事', 'Champion stories'), 'Jayce'],
  [hasAugments ? t('海克斯收藏', 'Augment collection') : t('出装研究', 'Builds'), 'Ornn'],
  [t('趣味统计', view.Key === 'mayhem' ? 'Mayhem moments' : 'Fun stats'), 'Ashe'],
  [t((ownGames() || '我的') + '朋友圈', 'Friends & rivals'), 'Nunu'],
  [t('个人荣誉', 'Personal records'), 'Yasuo'],
  [t('人格与名片', 'Personality & card'), 'Bard'],
];

// Each record is independent. Short games and missing fields cannot win a category.
const recordMinSeconds = 300;
const recordChoice = { loss: 'kills', win: 'kills' };
function extremes(won) {
  const pool = known.filter((g) => g.s.won === won && g.s.seconds >= recordMinSeconds);
  const candidates = {};
  for (const k of ['kills', 'damage']) {
    const tie = k === 'kills' ? 'damage' : 'kills';

    const rows = withStats(pool, k);
    rows.sort((a, b) => {
      const primary = a.s[k] - b.s[k];
      if (primary) return won ? primary : -primary;
      const complete = Number.isFinite(b.s[tie]) - Number.isFinite(a.s[tie]);
      const secondary = (a.s[tie] ?? 0) - (b.s[tie] ?? 0);
      return complete || (won ? secondary : -secondary);
    });
    if (rows.length) candidates[k] = rows[0];
  }
  return candidates;
}
const performances = { loss: extremes(0), win: extremes(1) };
function addPerformance(add, side) {
  const win = side === 'win',
    candidates = performances[side],
    keys = Object.keys(candidates);
  if (!keys.length) return;
  const key = candidates[recordChoice[side]] ? recordChoice[side] : keys[0];
  const g = candidates[key];
  const options = keys
    .map((k) => {
      const r = candidates[k];
      const metric =
        k === 'kills'
          ? t(win ? '最少击杀' : '最多击杀', win ? 'Fewest kills' : 'Most kills')
          : t(win ? '最低伤害' : '最高伤害', win ? 'Least damage' : 'Most damage');
      return `<button data-side="${side}" data-metric="${k}" aria-pressed="${k === key}"><span>${metric}</span><b>${fmt(r.s[k])}</b>${image('c', r.c)}</button>`;
    })
    .join('');
  const name = label('c', g.c);
  const time = duration(g.s.seconds);
  const number = fmt(g.s[key]);
  const stat =
    key === 'kills'
      ? t(`<b>${number}</b> 杀`, `<b>${number}</b> ${g.s.kills === 1 ? 'kill' : 'kills'}`)
      : t(`<b>${number}</b> 点对英雄伤害`, `<b>${number}</b> damage to champions`);
  const withAssists = win && g.s.assists > 0;
  const text = win
    ? t(
        `${name}这局打了 ${time}，交出 ${stat}${withAssists ? ' 和 <b>' + g.s.assists + '</b> 次助攻' : ''}。胜利照样到手。`,
        `In ${time} as ${name}, you won with ${stat}${withAssists ? ' and <b>' + g.s.assists + '</b> assists' : ''}.`,
      )
    : t(
        `你用${name}打了 ${time}，交出 ${stat}，最终还是输掉了这场比赛。`,
        `Even with ${stat} in ${time} as ${name}, the win slipped away.`,
      );
  const heading = win
    ? withAssists && g.s.kills === 0 && key === 'kills'
      ? t('助攻也是本事', 'All about assists')
      : t('这把，队友带飞', 'Along for the win')
    : t('输了，也尽力了', 'So close, yet so far');
  add(
    side,
    splash(g.c, win ? 'Braum' : 'Katarina'),
    'record',
    t(win ? '躺赢也是实力' : '尽力局之王', win ? 'A win is a win' : 'Heroic defeats'),
    heading,
    line(text),
    `<div class="record-switch">${options}</div>` + gameCard(g),
  );
}

function rankingInfo(kind) {
  if (kind === 'Enemy')
    return {
      title: t('你的天敌', 'Your nemesis'),
      art: 'Alistar',
      summary: (hero, n, w) =>
        t(
          `对面有${hero}的 <b>${n}</b> 场里，你赢了 <b>${w}</b> 场。`,
          `You won <b>${w}</b> of <b>${n}</b> games against ${hero}.`,
        ),
    };
  if (kind === 'Ally')
    return {
      title: t('最佳拍档', 'Best teammates'),
      art: 'Ambessa',
      summary: (hero, n, w) =>
        t(
          `${hero}和你并肩打了 <b>${n}</b> 场，一起赢了 <b>${w}</b> 场。`,
          `You won <b>${w}</b> of <b>${n}</b> games with ${hero} on your side.`,
        ),
    };
  return {
    title: t('又菜又爱玩', 'Can’t quit this pick'),
    art: 'Rumble',
    summary: (hero, n, w) =>
      t(
        `输了 <b>${n - w}</b> 场，你还是爱选${hero}。这一年共玩了 <b>${n}</b> 场。`,
        `Even with <b>${n - w}</b> losses, you kept coming back to ${hero} for <b>${n}</b> games in all.`,
      ),
  };
}
function resultRow(kind, row, i) {
  const { c, n, w } = row;
  const tag = kind === 'Personal' ? 'button' : 'div';
  const attrs = tag === 'button' ? `data-key="c" data-id="${c}"` : '';
  return `<${tag} ${attrs} class="result-row"><span>${pad(i + 1)}</span>${image('c', c)}<b>${label('c', c)}</b><small>${t(`${w} 胜 ${n - w} 负`, `${w}W · ${n - w}L`)}</small><strong>${pct(w, n)}</strong></${tag}>`;
}
function addStanding(add, kind) {
  const rows = data.Rankings?.[kind];
  if (!rows?.length) return;
  const info = rankingInfo(kind);
  const { c, n, w } = rows[0];
  const hero = label('c', c);
  const baseline = rate(known);
  const list = rows
    .slice(0, 3)
    .map((r, i) => resultRow(kind, r, i))
    .join('');
  add(
    kind.toLowerCase(),
    splash(c, info.art),
    'comparison',
    info.title,
    hero,
    line(info.summary(hero, n, w)),
    `<div class="comparison"><b>${pct(w, n)}</b><span>${t('你的胜率', 'Your win rate')}<small>${t('年度胜率', 'Yearly average')} · ${baseline}</small></span></div>
  <div class="rate-track" aria-hidden="true"><i style="width:${pct(w, n)}"></i>${known.length ? `<em style="left:${baseline}"></em>` : ''}</div>
  <div class="podium">${list}</div>
  <button data-standings="${kind}" class="more">${t('完整榜单', 'All champions')} · ${rows.length} →</button>`,
  );
}

const guide = $('#guide');
guide.addEventListener('close', () => {
  if (!guide.open) guide.replaceChildren();
});
function guideChampion(id, cue = 'idle') {
  const head = guide.querySelector('.guide-head');
  setScene(head, id && splash(id, null));
  head.dataset.cue = cue;
}
function showGuide(title, subtitle, body, kind, tools = '') {
  stopPlay();
  guide.className = kind;
  guide.innerHTML = `<div class="guide-top"><div class="guide-head"><div><h2 id="guide-title">${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
 <button class="dismiss" aria-label="${t('关闭', 'Close')}">${glyph('M6 6l12 12M6 18L18 6')}</button></div>${tools}</div>${body}`;
  const pick = guide.querySelector('.gamecard [data-key="c"]');
  if (pick) guideChampion(Number(pick.dataset.id));
  guide.showModal();
  guide.scrollTop = 0;
}
function showStandings(kind) {
  const rows = data.Rankings[kind],
    info = rankingInfo(kind);
  const search = t('搜索英雄', 'Find a champion');
  showGuide(
    info.title,
    '',
    '<div id="ranking-rows"></div>',
    'standings',
    `<div class="standings-filter"><input type="search" aria-label="${search}" placeholder="${search}" autocomplete="off"><span>${t('你的胜率', 'Your win rate')}</span></div>`,
  );
  const field = guide.querySelector('input');
  const filter = () => {
    const q = field.value.trim().toLowerCase();
    guide.scrollTop = 0;
    let subject;
    $('#ranking-rows').innerHTML =
      rows
        .map((row, i) => {
          const entry = data.Catalog['c' + row.c] || [];
          if (![entry[0], entry[1], entry[3], String(row.c)].some((s) => s?.toLowerCase().includes(q)))
            return '';
          subject ??= row.c;
          return resultRow(kind, row, i);
        })
        .join('') || `<p>${t('没有匹配的英雄。', 'No matching champions.')}</p>`;
    guideChampion(subject);
  };
  field.addEventListener('input', filter);
  filter();
}
guide.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (e.target === guide) {
    const r = guide.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) guide.close();
  }
  if (!button) return;
  if (button.classList.contains('dismiss')) guide.close();
  if (button.dataset.edition) switchStoryEdition(button.dataset.edition);
  if (button.dataset.extended) switchStoryEdition('full', button.dataset.extended);
  if (button.hasAttribute('data-story-section')) showStorySection(Number(button.dataset.storySection));
  if (button.hasAttribute('data-destination')) {
    guide.close();
    goTo(Number(button.dataset.destination));
    story.querySelector('[data-contents]').focus({ preventScroll: true });
  }
});
