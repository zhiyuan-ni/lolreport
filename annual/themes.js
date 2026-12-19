// Each mode supplies an illustration, highlight, button shade and stage colors.
const modeThemes = {
  all:     { art: 'opening',    accent: '#78d8ff', ink: '#1046bd', night: '#090d16', trim: '#e9c779' },
  mayhem:  { art: 'Rumble',     accent: '#bf9aff', ink: '#6434b8', night: '#100c1e', trim: '#ffe29a' },
  aram:    { art: 'Ashe',       accent: '#83dcff', ink: '#05628d', night: '#071523', trim: '#e4f6ff' },
  ranked:  { art: 'Yasuo',      accent: '#e7bf72', ink: '#845207', night: '#12100f', trim: '#ffeac0' },
  normal:  { art: 'Lux',        accent: '#62dfb0', ink: '#006746', night: '#071712', trim: '#bcf7dc' },
  clash:   { art: 'Leona',      accent: '#ff938b', ink: '#a12b35', night: '#1b0e17', trim: '#ffd997' },
  arena:   { art: 'Pantheon',   accent: '#e492ff', ink: '#7b269e', night: '#10091f', trim: '#75f5ef' },
  classic: { art: 'Ezreal',     accent: '#75ddd7', ink: '#056565', night: '#061615', trim: '#f7d686' },
  urf:     { art: 'Ziggs',      accent: '#ed8ce7', ink: '#95248c', night: '#190d20', trim: '#ffec86' },
  brawl:   { art: 'Milio',      accent: '#b3e579', ink: '#406423', night: '#10170a', trim: '#fff2a1' },
  bots:    { art: 'Blitzcrank', accent: '#9abaff', ink: '#3454ad', night: '#0a1121', trim: '#adf1ff' },
  other:   { art: 'Bard',       accent: '#aab5ec', ink: '#534799', night: '#101323', trim: '#e3dcff' },
};
const themeFor = (key) => Object.hasOwn(modeThemes, key) ? modeThemes[key] : modeThemes.other;
const modeTheme = themeFor(view.Key);
const arenaFinishes = view.Key === 'arena' ? games.filter((g) => Number.isInteger(g.s?.placement) && g.s.placement > 0) : [];
const bestFinish = arenaFinishes.reduce((best, g) =>
  !best || g.s.placement < best.s.placement ? g : best, null);
const artBytes = (key) => data.Art[key] || data.Catalog[key]?.[2] || data.Art.opening;
const sceneImage = (key) => `url('data:image/webp;base64,${artBytes(key)}')`;
function setScene(element, key) {
  if (!key) {
    delete element.dataset.art;
    element.style.removeProperty('--scene');
    element.style.removeProperty('--crop');
  } else if (element.dataset.art !== key) {
    element.dataset.art = key;
    element.style.setProperty('--scene', sceneImage(key));
    element.style.setProperty('--crop', imageFocus(key) + '%');
  }
}
// New centered splashes use the midpoint. Older panoramic scenes have custom focal points.
const imageFocus = (key) => ({
  opening: 82, Jayce: 82, Jayce_2: 90, Ashe: 55, Rumble: 76, Ornn: 45, Yasuo: 80,
  Blitzcrank: 75, Katarina: 72, Leona: 79, Rakan: 70, Viktor: 48, Pantheon: 63,
  Lux: 62, Milio: 60, Ezreal: 80, Kled: 71, Bard: 50, TwistedFate: 74,
  Ziggs: 74, Azir: 65, Nunu: 65, Taric: 65, Amumu: 64, Zed: 63, Shen: 62,
  Ryze: 90, Heimerdinger: 86, Draven: 84, Kindred: 65, Alistar: 68, Ambessa: 53,
  Shyvana: 54, TahmKench: 84, Mel: 40, Sylas: 67, Xayah: 53, Nautilus: 76,
  Braum: 72, Ekko: 73, Jinx: 55, Aurora: 45,
})[key] ?? 50;

function applyModeTheme() {
  const root = document.documentElement;
  root.dataset.theme = view.Key;
  const { accent, night, ink, trim, art } = modeTheme;
  for (const [name, value] of Object.entries({
    accent, night, trim, 'chapter-ink': ink, 'mode-art': sceneImage(art), 'mode-focus': imageFocus(art) + '%',
  })) root.style.setProperty('--' + name, value);
}

// Shared by the opening figures and the data summary, independent of the year card.
function modeMetric() {
  if (combined) return [modeList.length, t('游戏模式', 'Modes')];
  if (view.Key === 'ranked' && streak.length) return [streak.length, t('最长连胜', 'Best win streak')];
  if (bestFinish) return [bestFinish.s.placement, t('最佳名次', 'Best finish')];
  if (view.Key === 'clash' && social.covered.length) {
    return [social.partners.length, t('同队好友', 'Allied friends')];
  }
  if (['normal', 'classic', 'bots'].includes(view.Key)) {
    return [ranks.c.filter(([, n]) => n === 1).length, t('仅玩一次的英雄', 'One-time picks')];
  }
  return hasAugments ? [ranks.a.length, t('强化符文种类', 'Augments')] : [ranks.i.length, t('装备种类', 'Items')];
}

// A mode feature is a headline and one drill-down list. Reuse the current view's
// game objects so filters, details and privacy controls have the same scope.
function featurePick(key, id, n) {
  return {
    action: `data-key="${key}" data-id="${id}"`, mark: image(key, id),
    title: label(key, id), detail: count(n),
  };
}
function featureMatch(g, metric) {
  return {
    games: [g], mark: image('c', g.c), title: metric,
    detail: date(g.date) + ' · ' + label('c', g.c),
  };
}
function queueFeature() {
  const rows = buckets(games, (g) => g.q).map((list) => {
    const names = queueOf(list[0]).Names;
    const outcomes = withStats(list, 'won');
    const wins = sum(outcomes, 'won');
    const losses = outcomes.length - wins;
    const results = outcomes.length ? t(` · ${wins} 胜 ${losses} 负`, ` · ${wins}W ${losses}L`) : '';
    return {
      games: list, title: escapeText(t(names[1], names[0])), mark: icon('blades'),
      detail: count(list.length) + results,
    };
  });
  const title = t('队列战绩', 'Queue results');
  if (view.Key === 'ranked' && streak.length >= 2) {
    return {
      first: t('最长', 'Best run'), second: t(streak.length + ' 连胜', streak.length + ' wins'),
      champion: streak[0].c,
      line: t(`这波连胜从 ${date(streak[0].date)} ${clock(streak[0])} 开始，首场使用的是${label('c', streak[0].c)}。`,
        `Your streak began on ${date(streak[0].date)} at ${clock(streak[0])} with ${label('c', streak[0].c)}.`),
      title, rows,
    };
  }
  return {
    first: t('共计', 'On record'), second: count(games.length),
    line: t(`第一场对局在 ${date(firstGame.date)} ${clock(firstGame)} 开始，队列为${escapeText(queueOf(firstGame).Names[1])}。`,
      `Your first recorded game started on ${date(firstGame.date)} at ${clock(firstGame)} in ${escapeText(queueOf(firstGame).Names[0])}.`),
    title, rows,
  };
}

function modeFeature() {
  if (combined) return null;
  if (view.Key === 'mayhem' && ranks.a.length) {
    const [id, n] = ranks.a[0];
    const top = label('a', id);
    const favorite = n > 1 && n > (ranks.a[1]?.[1] || 0);
    return {
      first: t(fmt(ranks.a.length) + ' 种', fmt(ranks.a.length)), second: t('强化符文', ranks.a.length === 1 ? 'augment' : 'augments'),
      line: t(`你选择了「${top}」，共 ${count(n)}。`,
        `You picked ${top} in ${count(n)}.`),
      title: favorite ? t('常选强化符文', 'Favorite augments') : t('强化符文记录', 'Augment picks'),
      link: ['data-album="a"', albumTitle('a')],
      rows: ranks.a.slice(0, 4).map(([id, n]) => featurePick('a', id, n)),
    };
  }
  if (bestFinish) {
    return {
      first: t('最佳名次', 'Best finish'), second: outcome(bestFinish),
      champion: bestFinish.c,
      line: t(`${date(bestFinish.date)}，你使用${label('c', bestFinish.c)}打出了这份记录中的最佳名次。`,
        `Your best recorded finish came on ${date(bestFinish.date)} with ${label('c', bestFinish.c)}.`),
      title: t('竞技场名次', 'Arena finishes'),
      rows: arenaFinishes.map((g) => featureMatch(g, outcome(g))),
    };
  }
  if (view.Key === 'clash' && social.together.length) {
    const n = social.together.length;
    return {
      first: t('好友同队', 'With friends'), second: count(n),
      line: t(`你和 ${social.partners.length} 位当前好友做过队友。`,
        `You played alongside ${social.partners.length} current ${social.partners.length === 1 ? 'friend' : 'friends'}.`),
      title: t('同队好友人数', 'Friends on your team'),
      link: ['data-duo-list', t('双人报告', 'Duo recaps')],
      rows: social.sizes.map((list, i) => ({
        action: `data-size="${i}"`, mark: icon('helmet'), title: sizeLabel(i),
        detail: list.length ? count(list.length) + rateLine(list) : '',
      })).filter((row) => row.detail),
    };
  }
  if (['aram', 'urf', 'brawl'].includes(view.Key)) {
    const key = view.Key === 'aram' ? 'assists' : view.Key === 'urf' ? 'kills' : 'damage';
    const title = { assists: t('单局助攻', 'Assists'), kills: t('单局击杀', 'Kills'), damage: t('英雄伤害', 'Damage') }[key];
    const list = withStats(fullGames, key).sort((a, b) => b.s[key] - a.s[key]);
    if (list.length) return {
      first: fmt(list[0].s[key]), second: title,
      champion: list[0].c,
      line: t(`${date(list[0].date)}，你用${label('c', list[0].c)}创下个人最高纪录。`,
        `${label('c', list[0].c)} set your high on ${date(list[0].date)}.`),
      title: t('个人高光排行', 'Top performances') + ' · ' + title,
      rows: list.slice(0, 4).map((g) => featureMatch(g, fmt(g.s[key]))),
    };
  }
  if (['normal', 'classic', 'bots'].includes(view.Key) && coreID) {
    const unique = ranks.c.length;
    return {
      first: t(unique + ' 位', fmt(unique)), second: t('登场英雄', unique === 1 ? 'champion' : 'champions'),
      champion: coreID,
      line: t(`你使用${label('c', coreID)}，共 ${count(coreGames.length)}，占这个模式的 ${pct(coreGames.length, games.length)}。`,
        `You played ${label('c', coreID)} in ${count(coreGames.length)}, or ${pct(coreGames.length, games.length)} of this mode.`),
      title: t('常用英雄', 'Most played champions'), link: ['data-page="c"', t('英雄榜', 'Rankings')],
      rows: ranks.c.slice(0, 4).map(([id, n]) => featurePick('c', id, n)),
    };
  }
  return queueFeature();
}

function featureSection(feature) {
  const { title, rows, link } = feature;
  const more = link || (rows.length > 4 ? ['data-feature="all"', t('查看全部', 'View all')] : null);
  return `<section class="year-block spotlight"><div class="year-heading"><h2>${title}</h2>
    ${more ? `<button class="year-link" ${more[0]}>${more[1]} ${nextArrow}</button>` : ''}</div>
    <div class="spotlight-list">${rows.slice(0, link ? 5 : 4).map((row, i) =>
      `<button ${row.action || `data-feature="${i}"`} aria-haspopup="dialog">
        ${row.mark}<span><b>${row.title}</b><small>${row.detail}</small></span>${nextArrow}</button>`).join('')}
    </div></section>`;
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-feature]');
  if (!button) return;
  const { rows, title } = modeFeature();
  const index = button.dataset.feature;
  const row = rows[index];
  const list = index === 'all' ? rows.flatMap((item) => item.games) : row.games;
  showGuide(row?.title || title, row?.detail || count(list.length),
    '<div class="highlight-list"></div><button class="social-more"></button>', 'highlights');
  fillGames(list, (g) => factCard(g, 'placement'));
});
