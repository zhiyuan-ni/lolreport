// Reuse the opening's painted ridges with a separate SVG namespace so a
// replay can coexist with the cover without referring to hidden gradients.
function mountLobbyHorizon() {
  const panel = main.querySelector('.lobby-horizon');
  const template = $('#horizon-template');
  panel.innerHTML = template.innerHTML.replaceAll('id="', 'id="lobby-')
    .replaceAll('url(#', 'url(#lobby-').replaceAll('href="#', 'href="#lobby-');
}

// Keep the cover interactive without rebuilding the story, model or crest
// when a reader turns to another recommendation.
let lobbyIndex = 0;
let lobbyItems = [];

function lobbySpotlight() {
  const item = lobbyItems[lobbyIndex];
  const target = item.action || 'data-lobby-evidence';
  const position = lobbyIndex + 1;
  return `<button class="lobby-find" ${target} aria-haspopup="dialog">
      <i aria-hidden="true">${glyph(medalPaths[item.icon])}</i>
      <span aria-live="polite" aria-atomic="true"><b>${item.title}</b><small>${item.caption}</small></span>${nextArrow}
    </button>
    ${lobbyItems.length > 1 ? `<div class="lobby-paging" role="group" aria-label="${t('切换年度高光', 'Browse highlights')}">
      ${lobbyItems.map((o, i) => `<button data-lobby-pick="${i}" aria-pressed="${position === i + 1}"
        aria-label="${o.title}" title="${o.title}"></button>`).join('')}</div>` : ''}`;
}

main.addEventListener('click', (event) => {
  const choice = event.target.closest('[data-lobby-pick]');
  if (choice) {
    lobbyIndex = Number(choice.dataset.lobbyPick);
    const root = choice.closest('.lobby-spotlight');
    root.innerHTML = lobbySpotlight();
    root.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  }
  if (event.target.closest('[data-lobby-evidence]')) {
    const { rows, title, key } = lobbyItems[lobbyIndex];
    const stat = ['kills', 'damage', 'assists', 'pentas'].includes(key);
    detail('history', null, rows, title, (g) => stat ? factStats(g, key) : '');
    trail[0].fromLobby = true;
  }
});

function lobbyHeroLink(subject) {
  return `<button data-memoir="${subject.id}" aria-haspopup="dialog" aria-controls="memoir">
    <b>${memoirTitle()}</b><small>${memoirName(subject.id)} · ${count(subject.n)}</small>${nextArrow}</button>`;
}

function lobbyDirectory(facts, profile, subject, earned, total) {
  const row = (action, title, preview) =>
    `<button ${action} ${action.startsWith('data-page') ? '' : 'aria-haspopup="dialog"'}>
      <b>${title}</b><small>${preview}</small>${nextArrow}</button>`;
  const panel = (id, title, icon, art, primary, rest) =>
    `<section class="lobby-wing" data-wing="${id}">
      <div class="lobby-banner" ${coverImage(art)}>
        <h2>${icon}${title}</h2>${primary}
      </div>
      <div class="lobby-links">${rest.filter(Boolean).join('')}</div>
    </section>`;
  const awards = ceremonyAwards().length;
  const records = buildWall().filter((r) => r.hits.length).length;
  const packs = galleryFacts().length;
  const monthsPlayed = monthly.filter(Boolean).length;
  const tab = memoryTabs[0];
  const memory = tab && row(`data-memories="${tab.key}"`, memoryTitle(), count(tab.games.length));
  const memoirEntry = subject && lobbyHeroLink(subject);
  const highlightSocial = tab && social.together.length >= 2 && social.together.length * 2 >= games.length;
  const galleryEntry = row('data-gallery', galleryTitle(), t(`${packs} 段回忆`, `${packs} ${packs === 1 ? 'story' : 'stories'}`));
  const timeline = row('data-chronicle="-1"', chronicleTitle(),
    t(`${monthsPlayed} 个月`, `${monthsPlayed} ${monthsPlayed === 1 ? 'month' : 'months'}`));
  const memories = [highlightSocial && memory, memoirEntry, timeline, galleryEntry, !highlightSocial && memory].filter(Boolean);
  const analysisKey = analysisKeys(games)[0];
  const series = analysisSeries(games, analysisKey);
  const recent = t(`近 ${series.size} 场`, `Last ${series.size}`) + ' · ' + analysisLabel(analysisKey) +
    ' ' + analysisFormat(analysisKey, series.points.at(-1));
  const analysis = row('data-analysis="curve"', analysisTitle(), recent);
  const comparison = facts.years && row('data-compare', comparisonTitle(), facts.years.years.join(' → '));
  const dataLinks = [
    comparison || analysis, comparison && analysis,
    row('data-page="home"', t('战绩总览', 'Performance'), count(games.length)),
    modeList.length > 1 && row('data-modes', t('模式对比', 'Compare modes'), modeName()),
    (!comparison || modeList.length === 1) && row('data-page="time"', t('活跃时间', 'Activity'), t(`${active.length} 天`, `${active.length} active days`)),
  ].filter(Boolean);
  const chapters = [
    panel('journey', t('年度旅程', 'Year journey'), glyph('M12 2 3 21l9-4 9 4zM12 2v15'),
      'opening', row('data-ceremony', ceremonyTitle(), awardCount(awards)), [
        row('data-profile', personaTitle(), profile.name),
        row('data-page="story" data-letter', letterTitle(), data.Year),
        row('data-prologue', t('重播开场', 'Replay intro'), playShape),
      ]),
    panel('memories', t('我的回忆', 'Memories'), memoirMark(), subject?.art || modeTheme.art, memories[0], memories.slice(1)),
    panel('honors', t('我的荣誉', 'Honors'), cupIcon(), 'Leona',
      row('data-vault="case"', vaultTitle(), t(`已解锁 ${earned} 枚勋章`, `${earned} of ${total} medals`)), [
        row('data-vault="records"', t('个人纪录', 'Personal records'), t(`${records} 项`, fmt(records))),
        row('data-vault="medals"', t('成就勋章', 'Medals'), earned + ' / ' + total),
        subject && row('data-vault="cards"', t('英雄收藏卡', 'Champion cards'), t(`${ranks.c.length} 张`, fmt(ranks.c.length))),
      ]),
    panel('data', t('我的数据', 'My data'), analysisMark(), 'Viktor', dataLinks[0], dataLinks.slice(1)),
  ];
  return `<div class="year-range lobby-directory">${chapters.join('')}</div>`;
}

function lobbyCover(profile, feature, entries, subject, facts) {
  const { world, picks } = facts;
  lobbyItems = picks;
  if (!picks[lobbyIndex]) lobbyIndex = 0;
  const theme = themeFor(world.Key);
  const range = firstGame.date === lastGame.date ? date(firstGame.date) : `${date(firstGame.date)} – ${date(lastGame.date)}`;
  const line = subject?.line || feature?.line || coverLine(profile);
  const name = combined ? t('英雄联盟年度报告', 'Year in review') : escapeText(modeName());
  const first = feature ? feature.first : profile.period;
  const second = feature ? feature.second : profile.role;
  const preview = liveChampion
    ? `<button data-restore-cover>${cubeMark}${t('恢复封面', 'Restore cover')}</button>`
    : previewButton(subject?.id || previewChampion());
  return `<div class="year-stage" data-world="${world.Key}"
      style="--accent:${theme.accent};--trim:${theme.trim};--night:${theme.night};--sky:${theme.accent}">
    <div class="year-backdrop" aria-hidden="true">
      <div class="lobby-horizon"></div>${modeScenery(world.Key)}
      <div class="lobby-dust"></div>
    </div>
    <div class="year-intro">
      <div class="edition-line">
        <div class="year-kicker">${archiveYear()} <i></i> ${name}</div>
        ${compareLink()}
      </div>
      <h1 class="${lang === 'zh' && (first + second).length <= 6 ? 'brief' : ''}">${first}<span>${second}</span></h1>
      <p class="year-copy" aria-live="polite" aria-atomic="true">${line}</p>
      <div class="year-actions">
        <div class="story-choices">
          <button class="year-start" data-page="story" data-edition="highlights">${playShape}${editionLabel('highlights', true)}</button>
          <button class="story-full" data-page="story" data-edition="full">${memoirMark()}${editionLabel('full', true)}</button>
        </div>
      </div>
      <div class="lobby-spotlight">${lobbySpotlight()}</div>
    </div>
    ${subjectPicker(entries, subject)}
    <div class="lobby-caption"><span>${reportLabel()} <i></i> ${range}</span>${preview}</div>
  </div>`;
}
