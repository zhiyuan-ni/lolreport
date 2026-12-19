// A section's number selects its artwork, not its position in the book.
// Use only the active view and never infer a preference from a handful of games.
function storyFocus() {
  const n = games.length;
  if (n < 5) return 'short';
  if (social.together.length * 2 >= n) return 'team';
  if (hasSignature && coreGames.length >= 3 && coreGames.length * 3 >= n) return 'main';
  if (games.filter((g) => g.a.some((id) => id > 0)).length * 2 >= n) return 'augments';
  if (combined && modeMix().played.length > 1) return 'tour';
  return 'season';
}

function storyHeading(focus, fallback) {
  const title = {
    team: t([combined ? '这一年' : view.Short[1], '并肩而战'], [combined ? 'A year' : view.Short[0], 'together']),
    main: t(['一次次', '选中你'], ['My go-to', 'champion']),
    augments: t(['这一年', '奇招不断'], ['A year of', 'experiments']),
    tour: t(['换个战场', '继续出发'], ['Across the', 'battlefields']),
  }[focus];
  return title ? `${title[0]}<br><em>${title[1]}</em>` : fallback;
}

function storyOpening(focus) {
  if (focus === 'team') {
    const n = days(social.together).length;
    if (n > 1) return t(
      `有 <b>${n}</b> 天，开局时你身边都有好友。`,
      `You teamed up with friends on <b>${n}</b> different days.`,
    );
    return t(`${date(social.together[0].date)}，你和好友并肩打了 <b>${count(social.together.length)}</b>。`,
      `You teamed up with friends for <b>${count(social.together.length)}</b> on ${date(social.together[0].date)}.`);
  }
  if (focus === 'main') {
    const hero = label('c', coreID);
    return t(`每当<b>${hero}</b>登场，你的故事就多了一页。`,
      `Every game as <b>${hero}</b> added a page to your story.`);
  }
  if (focus === 'augments' && combined)
    return t(`这一年，你试过 <b>${ranks.a.length}</b> 种强化符文。`,
      `You tried <b>${ranks.a.length}</b> ${ranks.a.length === 1 ? 'augment' : 'different augments'} this year.`);
  if (focus === 'short' && bestFinish && games.length > 1 && view.Key === 'arena')
    return t(`${date(firstGame.date)}，你的擂台故事从这里开始。`,
      `Your first trip to the ring was on ${date(firstGame.date)}.`);
  return openingLine();
}

function storyAnchor(id) {
  if (id === 'streak') return streak[0];
  if (id === 'recovery') return recovery?.wins[0];
  return storyRecords[id];
}

function storyOrder(slides) {
  const focus = storyFocus();
  const middle = focus === 'team' ? [4, 1, 2, 3] : focus === 'augments' ? [2, 1, 3, 4] : [1, 2, 3, 4];
  const order = [0, ...middle, 5, 6];
  // Games are newest first, including ties on a date. This also survives
  // minute redaction. The wall, moments and awards close the record section.
  const positions = new Map(games.map((game, i) => [game, i]));
  const position = (slide) => positions.get(storyAnchor(slide.id)) ?? -1;
  return slides.slice().sort((a, b) => {
    if (a.section !== b.section) return order.indexOf(a.section) - order.indexOf(b.section);
    return a.section === 5 ? position(b) - position(a) : 0;
  });
}

// Keys can be either a topic string or an actual match object. The latter
// avoids conflating two games with the same date, champion or hidden clock.
function storySubjects({ id, subject }) {
  const topics = {
    modes: 'mode-map', signature: 'champion-' + coreID, score: 'results', calendar: 'dates',
    partners: 'team', friends: 'team', wall: 'records', moments: 'records',
    roster: 'roster', champions: 'roster', pair: 'build', lab: 'build',
  };
  const keys = [...(subject?.topics || []), ...(subject?.matches || [])];
  if (topics[id]) keys.push(topics[id]);
  if (performances[id]) keys.push(...Object.values(performances[id]));
  keys.push(storyAnchor(id));
  return keys.filter(Boolean);
}

// The letter follows one thread from the first session to a later encounter.
// Leave the record totals and rankings for their own pages.
function openingChampionReturn() {
  if (games.length >= 5 && firstGame.c > 0)
    return games.find((g) => g.c === firstGame.c && g.date !== firstGame.date);
}

function storyLetter() {
  const opening = firstGame.c > 0 && `<b>${label('c', firstGame.c)}</b>`;
  const start = date(firstGame.date);
  const again = openingChampionReturn();
  const lines = [];
  if (again) {
    lines.push(t(
      `${start}，你用${opening}开场。翻到${date(again.date)}，战绩里又出现了这张熟悉的面孔。`,
      `You opened with ${opening} on ${start}. On ${date(again.date)}, you played the same champion again.`,
    ));
  } else if (opening) {
    const picks = distinct(games.filter((g) => g.date === firstGame.date && g.c > 0).map((g) => g.c));
    if (picks.length > 1) lines.push(t(
      `${start}，从${opening}开始，光是这一天你就用过 ${picks.length} 位英雄。`,
      `You started with ${opening} on ${start} and played ${picks.length} different champions that day alone.`,
    ));
  }
  if (!lines.length) lines.push(championLine());
  const duoDays = days(social.partners[0]?.ally || []);
  if (duoDays.length >= 2 && storyFocus() === 'team') {
    lines.push(t(
      `有一位老搭档，${date(duoDays.at(-1))}和你并肩上场。到了${date(duoDays[0])}，你们又成了队友。`,
      `One friend teamed up with you on ${date(duoDays.at(-1))}. Come ${date(duoDays[0])}, the two of you were back on the same side.`,
    ));
  } else {
    const firstMode = combined && queueOf(firstGame).Mode;
    const change = firstMode && games.findLast((g) => queueOf(g).Mode !== firstMode);
    if (change) {
      const mode = (game) => modeName(modeList.find((m) => m.Key === queueOf(game).Mode));
      lines.push(t(
        `第一场打的是${mode(firstGame)}。${date(change.date)}，你第一次换了玩法，走进了<b>${mode(change)}</b>。`,
        `You began in ${mode(firstGame)}. Your first change of scene came on ${date(change.date)}, with a game of <b>${mode(change)}</b>.`,
      ));
    } else lines.push(modeLine());
  }
  return lines;
}

// Transitions refer to neighboring pages in this edition, never a hidden one.
function storyPage(slides, index) {
  const slide = slides[index];
  if (slide.id === 'card') return storyEnding(slide, slides.some((s) => s.id === 'personality'));
  if (slide.section !== 5) return slide;
  const game = storyAnchor(slide.id);
  if (!game) return slide;
  const prior = slides[index - 1];
  const before = prior?.section === slide.section && storyAnchor(prior.id);
  let when = date(game.date);
  if (before) {
    const gap = galleryGap(game, before);
    if (game === before) when = t('同一场', 'Same game');
    else if (gap === 0) when = t('同一天', 'Same day');
    else if (gap === 1) when = t('第二天', 'The next day');
    else if (gap > 1) when = t(`${gap} 天后`, `${gap} days later`);
  }
  return { ...slide, title: when + ' · ' + slide.title };
}

function storyEnding(slide, revealed) {
  if (games.length < 2) return slide;
  const link = (side, game, caption) =>
    `<button data-bookend="${side}" aria-haspopup="dialog">${game.c > 0 ? image('c', game.c) : ''}
      <span>${caption}<small>${date(game.date)} · ${clock(game)}</small></span>${nextArrow}</button>`;
  const gamesLink = `<div class="story-bookends">
    ${link('first', firstGame, t('第一场', 'First game'))}
    ${link('last', lastGame, t('最近一场', 'Latest game'))}
  </div>`;
  return { ...slide,
    heading: revealed ? t('下一局，再见', 'Until next game') : slide.heading,
    lead: (revealed ? line(farewell()) : slide.lead) + gamesLink,
  };
}

function openBookend(side) {
  const first = side === 'first';
  const g = first ? firstGame : lastGame;
  showGuide(first ? t('第一场', 'First game') : t('最近一场', 'Latest game'),
    modeName(modeList.find((m) => m.Key === queueOf(g).Mode)) + ' · ' + date(g.date) + ' ' + clock(g),
    `<div class="highlight-list">${factCard(g, 'won')}</div>`, 'highlights');
}
