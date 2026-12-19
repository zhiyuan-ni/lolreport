function storyForward(slides, index) {
  if (!index) return t('开启年度故事', 'Begin story');
  const next = slides[index + 1];
  const within = next.section === slides[index].section;
  const cue = within ? t('下一页', 'Next') : t('下一章', 'Next chapter');
  const title = within ? next.title : sections()[next.section][0];
  return `<span class="story-next"><small>${cue}</small><b>${title}</b></span>`;
}

function storyGroups(slides) {
  const groups = new Map();
  slides.forEach((s, i) => {
    if (!groups.has(s.section)) groups.set(s.section, []);
    groups.get(s.section).push(i);
  });
  return [...groups].map(([section, pages]) => ({ section, pages }));
}

function storySectionNav(groups, selected) {
  const names = sections();
  return groups.map(({ section, pages }, order) => {
    const start = pad(pages[0] + 1);
    const range = pages.length === 1 ? start : start + ' – ' + pad(pages.at(-1) + 1);
    return `<button data-story-section="${order}" aria-pressed="${selected === order}"
        aria-controls="story-pages" style="--tint:${storyScenes[section].light}">
      ${sectionMark(section, false)}
      <span>${names[section][0]}</span><small>${range}</small>
    </button>`;
  }).join('');
}

// Only the selected chapter needs a splash. The headings are the same
// localized, escaped strings as on the page, including masked social names.
function storySectionPages(groups, order) {
  const { section, pages } = groups[order];
  const [name, fallback] = sections()[section];
  const art = deck[pages.includes(chapter) ? chapter : pages[0]].art || fallback;
  const chapterLabel = t(`第 ${pad(order + 1)} 章`, `Chapter ${pad(order + 1)}`);
  const items = pages.map((i) => {
    const s = deck[i];
    const current = i === chapter;
    const title = i ? s.title : t('封面', 'Cover');
    const game = s.section === 5 && storyAnchor(s.id);
    const heading = game ? [date(game.date), game.c > 0 && label('c', game.c)].filter(Boolean).join(' · ')
      : storyPage(deck, i).heading.replace(/<br\s*\/?>/gi, t('', ' '));
    return `<button data-destination="${i}" ${current ? 'aria-current="step"' : ''}>
      <small>${pad(i + 1)}</small><b>${title}</b>
      <span>${heading === title ? '' : heading}</span>${current ? playShape : nextArrow}
    </button>`;
  }).join('');
  return `<div class="story-index-art" style="--portrait:${sceneImage(art)};--crop:${imageFocus(art)}%">
    <small>${chapterLabel}</small><h3>${name}</h3></div>
    <div class="story-page-list">${items}</div>`;
}

function storyCompanions() {
  if (storyEdition !== 'highlights') return '';
  const links = deck[chapter].extras
    .map((s) => `<button data-extended="${s.id}">${s.title} ${nextArrow}</button>`);
  if (!links.length) return '';
  return `<div class="story-companions"><small>${t('完整报告', 'Full report')}</small>${links.join('')}</div>`;
}

function showStorySection(order) {
  const groups = storyGroups(deck);
  const group = groups[order];
  if (!group) return;
  const links = guide.querySelectorAll('[data-story-section]');
  links.forEach((link, i) => link.setAttribute('aria-pressed', String(order === i)));
  const panel = guide.querySelector('#story-pages');
  panel.style.setProperty('--tint', storyScenes[group.section].light);
  panel.innerHTML = storySectionPages(groups, order) + (group.pages.includes(chapter) ? storyCompanions() : '');
  centerStoryIndex();
  guide.scrollTop = 0;
}

function centerStoryIndex() {
  const target = guide.querySelector('[data-story-section][aria-pressed=true]');
  if (!target) return;
  const rail = target.parentNode;
  rail.scrollLeft = target.offsetLeft + (target.offsetWidth - rail.clientWidth) / 2;
  const current = guide.querySelector('[data-destination][aria-current]');
  if (!current) return;
  const list = current.parentNode;
  list.scrollTop = current.offsetTop - (list.clientHeight - current.offsetHeight) / 2;
}

if (typeof ResizeObserver !== 'undefined') new ResizeObserver(centerStoryIndex).observe(guide);

function openContents() {
  const groups = storyGroups(deck);
  const selected = groups.findIndex((g) => g.pages.includes(chapter));
  showGuide(
    t('章节目录', 'Contents'),
    `${data.Year}　/　${modeKicker()}　·　${pad(chapter + 1)} / ${pad(deck.length)}`,
    `<div class="story-index">
      <div class="story-section-nav" role="group" aria-label="${t('篇章', 'Chapters')}">${storySectionNav(groups, selected)}</div>
      <section id="story-pages" aria-live="polite"></section>
    </div>`,
    'contents',
    editionPicker(),
  );
  showStorySection(selected);
  guide.querySelector('[data-destination][aria-current]').focus({ preventScroll: true });
}
