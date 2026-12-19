// The cover and explorer share a header. The story keeps its compact controls.
const overviewLabel = () => t('年度总览', 'Overview');
function screenControl() {
  if (!document.fullscreenEnabled) return '';
  const full = !!document.fullscreenElement;
  const title = full ? t('退出全屏', 'Exit fullscreen') : t('全屏', 'Fullscreen');
  const corners = full
    ? 'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6'
    : 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6';
  return `<button data-screen title="${title}" aria-label="${title}">${glyph(corners)}</button>`;
}
document.addEventListener('fullscreenchange', () => {
  document.querySelectorAll('[data-screen]').forEach((button) => {
    const focused = document.activeElement === button;
    const parent = button.parentElement;
    button.outerHTML = screenControl();
    if (focused) parent.querySelector('[data-screen]')?.focus({ preventScroll: true });
  });
});
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-screen]');
  if (!button) return;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    showGuide(t('无法全屏', 'Fullscreen unavailable'),
      t('请检查浏览器的全屏权限。', 'Check fullscreen permissions in your browser.'), '', 'screen-error');
  }
});

function renderNavigation() {
  const tabs = (links, current) => Object.entries(links)
    .filter(([k]) => k !== 'a' || hasAugments)
    .map(([k, title]) => `<button data-page="${k}" ${k === current ? 'aria-current="page"' : ''}>${title}</button>`)
    .join('');
  const cover = page === 'overview';
  const sections = { overview: overviewLabel(), story: t('年度故事', 'Year story'), home: t('我的数据', 'My data') };
  $('#nav').innerHTML = tabs(sections, cover ? 'overview' : 'home');
  $('#nav').setAttribute('aria-label', t('年度报告', 'Annual report'));
  $('#data-nav').hidden = cover;
  $('#data-nav').innerHTML = cover ? '' : tabs(menu(), page);
  $('#data-nav').setAttribute('aria-label', sections.home);
  $('#mode-slot').innerHTML = modeControl();
  $('#privacy-slot').innerHTML = social.covered.length ? privacyControl() : '';
  $('#motion-slot').innerHTML = motionControl() + modelControl();
  $('#audio-slot').innerHTML = audioControl();
  $('#screen-slot').innerHTML = screenControl();
  document.querySelectorAll('.languages [data-lang]').forEach((b) => {
    b.hidden = b.dataset.lang === lang;
    b.title = t('切换到英文', 'Switch to Chinese');
  });
}

function coverArt(id = coreID) {
  return id === 126 && view.Key === 'mayhem' && data.Art.Jayce_2 ? 'Jayce_2' : splash(id);
}
const coverImage = (key, palette = modeTheme) =>
  `data-art="${key}" style="--scene:${sceneImage(key)};--swatch:${palette.accent};--crop:${imageFocus(key)}%"`;

function coverStats() {
  const rows = [[fmt(games.length), t('对局场次', 'Games played')]];
  if (timed.length) {
    const seconds = sum(timed, 'seconds');
    const hours = seconds / 3600;
    const value = hours < 1 ? duration(seconds) : hours.toLocaleString('en-US', { maximumFractionDigits: 1 });
    const title = hours < 1 ? t('游戏时长（分:秒）', 'Play time (min:sec)') : t('游戏时长（小时）', 'Hours in game');
    rows.push([value, timed.length === games.length ? title : title + ' · ' + count(timed.length)]);
  }
  rows.push([fmt(active.length), t('活跃天数', 'Active days')], [fmt(ranks.c.length), t('使用英雄', 'Champions')]);
  if (combined) rows.push([modeList.length, t('游戏模式', 'Modes played')]);
  else if (bestFinish) rows.push([outcome(bestFinish), t('最佳名次', 'Best finish')]);
  else if (known.length) rows.push([rate(games), t('胜率', 'Win rate')]);
  return rows;
}

function coverLine(profile, example = profileGame(profile.lead)) {
  if (!profile.combatTitle && profile.symbol !== 'explorer') return profile.why;
  const highlight = profileHighlight(profile.lead, example);
  if (highlight) return highlight;
  if (combined && hasSignature && coreGames.length >= 10 && withStats(coreGames, 'won').length === coreGames.length) {
    const hero = label('c', coreID);
    const wins = sum(coreGames, 'won');
    return t(
      `最常登场的是${hero}。你们一起打了 ${count(coreGames.length)}，拿下 ${count(wins)}胜利。`,
      `${hero} was your most played champion. Together you won ${wins} of ${count(coreGames.length)}.`,
    );
  }
  if (games.length === 1) return t(
    `在 ${date(firstGame.date)} ${clock(firstGame)}，你留下了这一年的首场记录。`,
    `Your first recorded game began on ${date(firstGame.date)} at ${clock(firstGame)}.`,
  );
  if (profile.night) return t(
    `你有 ${count(profile.late)}对局在午夜到凌晨 5 点之间开始。`,
    `${fmt(profile.late)} of your ${fmt(games.length)} games started between midnight and 5 AM.`,
  );
  return t(
    `你最常在 ${pad(peakHour)} 点这一小时开局，共 ${count(hours[peakHour])}。`,
    `Your busiest hour started at ${pad(peakHour)}:00, with ${count(hours[peakHour])}.`,
  );
}

// The cover text, illustration and history link always change together.
function coverSubjects(profile, feature, modelID) {
  const example = feature ? null : profileGame(profile.lead);
  const first = feature?.champion || example?.c || (profile.symbol !== 'explorer' && !feature && profile.hero) || coreID;
  const entries = [];
  function add(id, caption, line) {
    if (!id || entries.some((row) => row.id === id)) return;
    const n = ranks.c.find(([c]) => c === id)?.[1];
    if (n) entries.push({ id, caption, line, n, art: coverArt(id) });
  }
  const signature = hasSignature ? t('本命英雄', 'Most played') : t('年度高光', 'Year highlight');
  add(first, first === coreID ? signature : t('年度高光', 'Year highlight'), lobbyGreeting(profile, feature, example));
  // A mode headline can itself describe one champion's record.
  if (feature?.champion) return entries;
  add(coreID, signature, !hasSignature ? label('c', coreID) + ' · ' + count(coreGames.length) : championLine() || t(
    `${label('c', coreID)}陪你打了 ${count(coreGames.length)}，是你最常选择的英雄。`,
    `${label('c', coreID)} was one of your most played champions with ${count(coreGames.length)}.`,
  ));
  for (const [stat, title] of [['kills', t('最多击杀', 'Most kills')], ['damage', t('最高伤害', 'Most damage')], ['assists', t('最多助攻', 'Most assists')]]) {
    const g = record(stat, fullGames);
    if (!g?.s[stat]) continue;
    const what = { kills: t('次击杀', 'kills'), damage: t('点英雄伤害', 'champion damage'), assists: t('次助攻', 'assists') }[stat];
    add(g.c, title, t(
      `${date(g.date)}，你用${label('c', g.c)}打出 ${fmt(g.s[stat])} ${what}。`,
      `On ${date(g.date)}, you recorded ${fmt(g.s[stat])} ${what} as ${label('c', g.c)}.`,
    ));
  }
  add(firstGame.c, t('首场对局', 'First match'), t(
    `${date(firstGame.date)}，${label('c', firstGame.c)}陪你打下了记录里的第一场对局。`,
    `You started the year’s recorded matches with ${label('c', firstGame.c)} on ${date(firstGame.date)}.`,
  ));
  // Keep the original highlight order and use the final slot for the trial.
  const choices = entries.slice(0, 5);
  if (modelID && !choices.some((row) => row.id === modelID)) {
    const facts = previewFacts(modelID);
    const n = ranks.c.find(([id]) => id === modelID)?.[1];
    if (!n) return choices;
    const line = [label('c', modelID), count(n), facts.summary].filter(Boolean).join(' · ');
    choices.splice(4, 1, { id: modelID, art: coverArt(modelID), n, caption: t('3D 封面', '3D cover'),
      line: facts.memory ? line + '<br>' + facts.memory : line });
  }
  return choices;
}

function subjectLabel({ id, caption, n }) {
  return `<small>${caption}${id === coreID ? ' · ' + count(n) : ''}</small><b>${label('c', id)} ${nextArrow}</b>`;
}
function subjectPicker(entries, current) {
  if (!current) return '';
  const faces = entries.map(({ id, caption }) => {
    const title = caption + ' · ' + label('c', id);
    return `<button data-subject="${id}" aria-pressed="${id === current.id}" aria-label="${title}" title="${title}">${image('c', id)}</button>`;
  });
  return `<div class="year-subject">
    <button class="year-pick" data-memoir="${current.id}" title="${memoirTitle()}" aria-haspopup="dialog" aria-controls="memoir">${subjectLabel(current)}</button>
    ${faces.length > 1 ? `<div class="year-portraits" role="group" aria-label="${t('切换封面英雄', 'Choose cover champion')}">${faces.join('')}</div>` : ''}
  </div>`;
}
let coverChoice, liveChampion;
main.addEventListener('click', (event) => {
  if (event.target.closest('[data-restore-cover]')) {
    liveChampion = null;
    render(false);
    main.querySelector('[data-preview-hero]')?.focus({ preventScroll: true });
    return;
  }
  const button = event.target.closest('[data-subject]');
  if (!button || button.getAttribute('aria-pressed') === 'true') return;
  const subject = coverSubjects(styleProfile(), modeFeature()).find((row) => row.id === Number(button.dataset.subject));
  if (!subject) return;
  coverChoice = subject.id;
  if (liveChampion) {
    liveChampion = null;
    render(false);
    main.querySelector('[data-subject][aria-pressed=true]')?.focus({ preventScroll: true });
    return;
  }
  const root = button.closest('.year-cover');
  setScene(root, subject.art);
  root.querySelector('[data-preview-hero]').dataset.previewHero = String(subject.id);
  root.querySelector('.year-copy').innerHTML = subject.line;
  const link = root.querySelector('.year-pick');
  link.dataset.memoir = subject.id;
  const wing = main.querySelector('[data-wing=memories]');
  wing.querySelector('[data-memoir]').outerHTML = lobbyHeroLink(subject);
  setScene(wing.querySelector('.lobby-banner'), subject.art);
  link.innerHTML = subjectLabel(subject);
  for (const option of root.querySelectorAll('[data-subject]')) option.setAttribute('aria-pressed', String(option === button));
});

function modeGallery() {
  if (!combined) return '';
  const { played: rows, kind } = modeMix();
  const slots = rows.length + (kind === 'dominant' && rows.length > 2 ? 1 : 0);
  return `<section class="year-block">
    <div class="year-heading"><h2>${t('我的游戏模式', 'Your game modes')}</h2>
      <button class="year-link" data-modes aria-haspopup="dialog">${t('模式对比', 'Compare modes')} ${nextArrow}</button></div>
    <div class="year-modes" data-mix="${kind}" style="--columns:${slots > 6 ? Math.ceil(slots / 2) : slots}">
    ${rows.map(({ m, list }) => `<button data-mode="${m.Key}" ${coverImage(splash(group(list, 'c')[0]?.[0], themeFor(m.Key).art), themeFor(m.Key))}>
      ${nextArrow}<b>${modeName(m)}</b><small>${count(list.length)} · ${modeShare(list.length, games.length)}</small>
      <i aria-hidden="true" style="--share:${(100 * list.length) / games.length}%"></i>
    </button>`).join('')}</div></section>`;
}

function yearHighlights() {
  // Reuse record indexes so ties and the five-minute minimum match the story.
  const wall = buildWall();
  const card = (action, name, value, caption, champion) =>
    `<button ${action} ${champion ? coverImage(splash(champion)) : ''} aria-haspopup="dialog"><span>${name}</span><strong>${value}</strong>
      <small>${caption}</small>${nextArrow}</button>`;
  const highlights = [];
  function addRecord(key) {
    const index = wall.findIndex((r) => r.stat === key);
    if (index < 0) return;
    const { name, hits, value } = wall[index];
    const g = hits[0];
    const total = key === 'day' ? days(hits).length : hits.length;
    const mark = key === 'day' ? icon('calendar') : image('c', g.c);
    highlights.push(card(`data-award="${index}"`, name, value, mark + date(g.date) + (total > 1 ? ' +' + (total - 1) : ''), key === 'day' ? null : g.c));
  }
  addRecord('kills');
  addRecord('damage');
  if (streak.length > 1) {
    highlights.push(card('data-winning-run', t('最长连胜', 'Longest win streak'), fmt(streak.length),
      icon('blades') + date(streak[0].date) + ' · ' + clock(streak[0]), streak[0].c));
  } else addRecord('assists');
  const partner = social.partners[0];
  if (partner) {
    highlights.push(card(`data-duo="${partner.id}"`, socialTitle('partners'), fmt(partner.ally.length),
      icon('helmet') + t('同队场次', 'Games together')));
  } else addRecord('day');
  return `<section class="year-block"><div class="year-heading"><h2>${t('年度高光', 'Year highlights')}</h2>
    <button class="year-link" data-medals="all" aria-haspopup="dialog">${t('全部成就', 'All achievements')} ${nextArrow}</button></div>
    <div class="year-records">${highlights.join('')}</div></section>`;
}

document.addEventListener('click', (event) => {
  if (!event.target.closest('[data-winning-run]')) return;
  showGuide(t('最长连胜', 'Longest win streak'), count(streak.length) + ' · ',
    `<div class="highlight-list">${streak.map((g) => factCard(g, 'won')).join('')}</div>`, 'highlights');
});

function yearShortcuts() {
  const labMode = labAvailable('single') ? 'single' : 'build';
  const links = [
    ['data-poster="hero" aria-haspopup="dialog"', posterTitle(), 'poster'],
    ['data-album="c"', albumTitle('c'), 'helmet'],
    mayhemGames.some((g) => g.a.length) && ['data-album="a"', albumTitle('a'), 'gem'],
    labAvailable(labMode) && [`data-lab="${labMode}"`, labName(), 'blades'],
    social.partners.length && ['data-duo-list', t('双人报告', 'Duo recaps'), 'helmet'],
  ].filter(Boolean);
  return `<section class="year-block"><div class="year-heading"><h2>${t('探索更多', 'Explore more')}</h2></div>
    <div class="year-links">${links.map(([attr, title, symbol]) =>
      `<button ${attr}>${icon(symbol)}${title} ${nextArrow}</button>`).join('')}</div></section>`;
}

function archiveYear() {
  if (data.Anonymous || !(data.Years?.length > 1)) return data.Year;
  return `<button data-years aria-haspopup="dialog" aria-controls="guide" aria-label="${t('切换年份', 'Choose year')} · ${data.Year}">${data.Year}${glyph('M5 9l7 7 7-7')}</button>`;
}

function openYears() {
  if (data.Anonymous || !data.Years?.length) return;
  const max = Math.max(...data.Years.map((y) => y.Matches));
  const rows = data.Years.map(({ Year, Matches }) =>
    `<button data-year="${Year}" ${Year === data.Year ? 'aria-current="true"' : ''}>
      <span><b>${Year}</b><small>${count(Matches)}</small></span><i style="width:${100 * Matches / max}%"></i>
    </button>`).join('');
  showGuide(t('历年报告', 'Past years'), t('全部模式', 'All modes'), `${compareLink()}<div class="mode-list">${rows}</div>`, 'modes');
}

function switchYear(year) {
  if (data.Anonymous || !Number.isInteger(year) || !data.Years?.some((y) => y.Year === year)) return;
  guide.close();
  if (year === data.Year) return;
  const options = viewOptions();
  history.replaceState(null, '', '#' + options);
  location.assign(`LOLReport-${year}${data.Offline ? '-offline' : ''}.html#${options}`);
}

function annualOverview() {
  const profile = styleProfile();
  const feature = modeFeature();
  const facts = lobbyFacts();
  const entries = coverSubjects(profile, feature, liveChampion);
  const subject = entries.find((row) => row.id === (liveChampion || coverChoice)) || entries[0];
  const badges = medals();
  const earned = badges.filter((row) => row.earned).length;
  const stats = coverStats();
  const marks = ['flag', ...(timed.length ? ['moon'] : []), 'calendar', 'roster', combined ? 'hex' : 'crown'];
  return `<section class="year-cover" ${coverImage(subject?.art || modeTheme.art)}><div class="year-wrap">
    ${lobbyCover(profile, feature, entries, subject, facts)}
    <div class="year-totals">
      <dl class="year-stats">${stats.map(([n, title], i) => `<div><dt>${glyph(medalPaths[marks[i]])}${title}</dt><dd>${n}</dd></div>`).join('')}</dl>
      <button class="year-crest" data-vault="case" aria-haspopup="dialog" aria-controls="vault">
        <canvas width="440" height="320" aria-hidden="true"></canvas>
        <span><b>${earned} <small>/ ${badges.length}</small></b>${vaultTitle()} ${nextArrow}</span>
      </button>
    </div>
    </div></section>
    <div class="year-wrap lobby-content">
      ${lobbyDirectory(facts, profile, subject, earned, badges.length)}
      ${modeGallery()}${modeStoryOverview()}${feature ? featureSection(feature) : ''}
      ${personaOverview(profile)}${yearHighlights()}${memoryOverview()}${yearShortcuts()}${sharePanel()}
      ${projectLinks()}
    </div>`;
}
