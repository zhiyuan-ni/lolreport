const gallery = $('#gallery');
const galleryTitle = () => t('对局回忆馆', 'Match memories');
const galleryMark = () => glyph('M3 5h14v14H3zM7 2h14v14M3 16l5-5 4 4 2-2 3 3M12 9h1');
const galleryLink = () => `<button class="year-link" data-gallery aria-haspopup="dialog" aria-controls="gallery">${galleryTitle()} ${nextArrow}</button>`;
const galleryGroups = () => ({
  all: t('全部回忆', 'All memories'), time: t('时光', 'Time'), heroes: t('英雄', 'Champions'), people: t('相遇', 'Encounters'),
});
const galleryIcons = { night: 'moon', return: 'retry', sides: 'shield', dawn: 'star', repeat: 'dice',
  once: 'hex', busy: 'flame', win: 'crown', first: 'flag' };
let galleryBooks = [], galleryFilter = 'all', galleryBook, galleryPage, galleryIndex, galleryScroll;

function galleryTools(open) {
  const shuffle = t('随机翻看', 'Surprise me');
  const close = t('关闭回忆馆', 'Close memories');
  return `<div class="gallery-tools">
    ${!open && galleryBooks.length > 1 ? `<button data-gallery-random aria-label="${shuffle}" title="${shuffle}">
      ${glyph('M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3')}<span>${shuffle}</span></button>` : ''}
    ${motionControl()}${open ? modelControl() : ''}
    <button data-gallery-close aria-label="${close}" title="${close}">${glyph('M6 6l12 12M6 18 18 6')}</button>
  </div>`;
}

function galleryCover(book, index) {
  const { kind, title, scenes } = book;
  const { rows, caption } = scenes[0];
  const art = splash(rows[0].c, null);
  const number = pad(index + 1);
  const detail = scenes.length > 1 ? t(`${scenes.length} 段回忆`, `${scenes.length} memories`)
    : kind === 'first' ? memoirName(rows[0].c) : galleryRange(rows);
  return `<button class="gallery-cover" data-gallery-open="${kind}" ${art ? coverImage(art) : ''}>
    <span class="gallery-print" aria-hidden="true">${art ? '' : glyph(medalPaths[galleryIcons[kind]])}</span>
    <span class="gallery-folio">${glyph(medalPaths[galleryIcons[kind]])} ${number}</span>
    <span class="gallery-leaf"><small>${caption}</small><b>${title}</b><span>${detail} ${nextArrow}</span></span>
  </button>`;
}

function galleryShelf(filter, focus) {
  const previous = galleryBook;
  galleryFilter = filter;
  galleryBook = null;
  const books = galleryBooks.filter((book) => filter === 'all' || book.group === filter);
  const groups = distinct(galleryBooks.map((b) => b.group));
  const tabs = groups.length < 2 ? '' : Object.entries(galleryGroups()).filter(([key]) => key === 'all' || groups.includes(key))
    .map(([key, title]) => `<button data-gallery-filter="${key}" aria-pressed="${key === filter}">${title}</button>`).join('');
  gallery.innerHTML = `<div class="gallery-head">
      <div class="gallery-brand">${galleryMark()}<div>
        <b id="gallery-title">${galleryTitle()}</b><small>${data.Year}　/　${escapeText(modeName())}</small>
      </div></div>
      ${tabs ? `<div class="gallery-tabs">${tabs}</div>` : '<div></div>'}
      ${galleryTools(false)}
    </div>
    <div class="gallery-scroll">
      <div class="gallery-grid" data-count="${books.length}">${books.map((book) => galleryCover(book, galleryBooks.indexOf(book))).join('')}</div>
    </div>`;
  if (!gallery.open) gallery.showModal();
  gallery.querySelector('.gallery-scroll').scrollTop = previous ? galleryScroll : 0;
  const back = previous && gallery.querySelector(`[data-gallery-open="${previous.kind}"]`);
  const active = gallery.querySelector('.gallery-tabs [aria-pressed=true]');
  const target = back || (focus && active) || gallery.querySelector('[data-gallery-open]');
  target.focus({ preventScroll: true });
}

function galleryRole(book, scene, g) {
  if (book.kind === 'sides') return g === scene.rows[0] ? t('成为队友', 'Allies') : t('互为对手', 'Opponents');
  if (book.kind === 'return') return g === scene.rows[0] ? t('重逢', 'Return') : t('上一次', 'Previous game');
  if (book.kind === 'repeat') {
    const visitors = galleryVisitors(g);
    const sides = distinct(scene.people.map((p) => visitors.get(p)));
    if (sides.length === 1) return sides[0] ? t('队友', 'Allies') : t('对手', 'Opponents');
  }
  return outcome(g);
}

function galleryPageLink(book, page) {
  if (book.scenes.length < 2) return '';
  const label = t('切换回忆', 'Choose a memory');
  return `<label class="gallery-editions">${galleryMark()}
    <select aria-label="${label}" data-gallery-scene>${book.scenes.map(({ rows, caption }, i) => {
      const field = book.kind === 'return' ? memoirName(rows[0].c) + ' · ' + caption
        : book.kind === 'repeat' ? date(rows[0].date) + ' ' + clock(rows[0]) + ' · ' + caption : galleryRange(rows);
      return `<option value="${i}" ${i === page ? 'selected' : ''}>${pad(i + 1)}　${field}</option>`;
    }).join('')}</select>${glyph('M6 9l6 6 6-6')}</label>`;
}

function galleryReel(book, scene, index) {
  const { rows } = scene;
  if (rows.length === 1) return '';
  // Show the actual matches from left to right in play order.
  const cards = rows.map((g, i) => {
    const role = galleryRole(book, scene, g);
    return `<button data-gallery-match="${i}" ${i === index ? 'aria-current="step"' : ''}>
      ${image('c', g.c)}<span><small>${date(g.date)} · ${clock(g)}</small>
        <b>${memoirName(g.c)}</b>${role ? `<em>${role}</em>` : ''}</span></button>`;
  }).reverse();
  return `<div class="gallery-reel">
    <button data-gallery-step="1" aria-label="${t('上一场', 'Earlier match')}" ${index === rows.length - 1 ? 'disabled' : ''}>${prevArrow}</button>
    <div class="gallery-frames">${cards.join('')}</div>
    <button data-gallery-step="-1" aria-label="${t('下一场', 'Later match')}" ${index === 0 ? 'disabled' : ''}>${nextArrow}</button>
  </div>`;
}

function galleryStage(book, scene, index) {
  const { rows, line } = scene;
  const g = rows[index];
  const art = splash(g.c, null);
  const role = galleryRole(book, scene, g);
  const cue = g.s?.pentas > 0 && g.s.seconds >= recordMinSeconds ? 'spell' : g.s?.won === 1 ? 'dance' : 'idle';
  const details = [score(g), g.s?.seconds && duration(g.s.seconds), outcome(g) !== role ? outcome(g) : ''].filter(Boolean);
  const when = date(g.date) + '　' + clock(g);
  return `<section class="gallery-stage" data-cue="${cue}" ${art ? coverImage(art) : ''}>
    <div class="gallery-visual" aria-hidden="true">${modeScenery()}<div class="gallery-actor"></div>
      ${art ? '' : `<b>#${g.c}</b>`}</div>
    <div class="gallery-copy">
      <div class="gallery-kicker">${glyph(medalPaths[galleryIcons[book.kind]])} ${data.Year}　/　${escapeText(modeName())}</div>
      <h2>${book.title}</h2><p>${line}</p>
      <div class="gallery-game">
        <div class="gallery-when">${when}<span>${escapeText(modeName(queueOf(g)))}</span></div>
        <button data-memoir="${g.c}" aria-haspopup="dialog" aria-label="${memoirTitle()} · ${memoirName(g.c)}">
          ${image('c', g.c)}<span>${memoirName(g.c)}</span> ${memoirMark()}</button>
        <div class="gallery-result">${role ? `<b>${role}</b>` : ''}${details.map((field) => `<span>${field}</span>`).join('')}</div>
      </div>
      <div class="gallery-actions">
        <button data-gallery-record="one" aria-haspopup="dialog">${t('回看这局', 'View match')} ${nextArrow}</button>
        ${rows.length > 1 ? `<button data-gallery-record="all" aria-haspopup="dialog">${count(rows.length)} ${nextArrow}</button>` : ''}
      </div>
    </div>
  </section>`;
}

function centerGallery() {
  const strip = gallery.querySelector('.gallery-frames');
  const current = strip?.querySelector('[aria-current]');
  if (current) strip.scrollLeft = current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2;
}

function showGalleryBook(book, page = 0, index = 0, focus = '') {
  if (!galleryBook) galleryScroll = gallery.querySelector('.gallery-scroll').scrollTop;
  const scene = book.scenes[page];
  if (!scene?.rows[index]) return;
  galleryBook = book;
  galleryPage = page;
  galleryIndex = index;
  gallery.innerHTML = `<div class="gallery-head">
      <button class="gallery-back" data-gallery-back>${prevArrow}<b id="gallery-title">${galleryTitle()}</b></button>
      ${galleryPageLink(book, page) || '<div></div>'}
      ${galleryTools(true)}
    </div>
    ${galleryStage(book, scene, index)}
    ${galleryReel(book, scene, index)}`;
  centerGallery();
  const strip = gallery.querySelector('.gallery-frames');
  // On phones each snap position represents one match. A swipe selects it.
  strip?.addEventListener('scrollend', () => {
    if (!strip.isConnected || strip.firstElementChild.offsetWidth < strip.clientWidth) return;
    const snapped = Array.from(strip.children).find((card) => Math.abs(card.offsetLeft - strip.scrollLeft) < 2);
    if (snapped && !snapped.hasAttribute('aria-current')) snapped.click();
  });
  const target = focus && gallery.querySelector(focus);
  (target || gallery.querySelector('[data-gallery-back]')).focus({ preventScroll: true });
}

function galleryStep(delta) {
  if (!delta) return;
  const next = galleryIndex + delta;
  showGalleryBook(galleryBook, galleryPage, next, '.gallery-frames [aria-current]');
}

function openGallery() {
  stopPlay();
  galleryBooks = galleryFacts();
  galleryBook = null;
  galleryShelf('all');
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-gallery]')) openGallery();
});
gallery.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { galleryFilter: filter, galleryOpen: kind, galleryStep: step, galleryMatch: index, galleryRecord: record } = button.dataset;
  if (button.hasAttribute('data-gallery-close')) return gallery.close();
  if (button.hasAttribute('data-gallery-back')) return galleryShelf(galleryFilter);
  if (filter) return galleryShelf(filter, true);
  if (kind) return showGalleryBook(galleryBooks.find((book) => book.kind === kind));
  if (button.hasAttribute('data-gallery-random')) {
    const pick = (list) => Math.floor(Math.random() * list.length);
    const filtered = galleryBooks.filter((book) => galleryFilter === 'all' || book.group === galleryFilter);
    const book = filtered[pick(filtered)];
    const page = pick(book.scenes);
    return showGalleryBook(book, page, pick(book.scenes[page].rows));
  }
  if (step) return galleryStep(Number(step));
  if (index !== undefined && Number(index) !== galleryIndex) return showGalleryBook(galleryBook, galleryPage, Number(index), '.gallery-frames [aria-current]');
  if (record) {
    const scene = galleryBook.scenes[galleryPage];
    const rows = record === 'all' ? scene.rows : [scene.rows[galleryIndex]];
    detail('history', null, rows, galleryBook.title, (g) => {
      const side = galleryRole(galleryBook, scene, g);
      const mark = side && side !== outcome(g) ? `<b class="gallery-side">${side}</b>` : '';
      return mark + (record === 'one' && g.s ? factStats(g) : '');
    });
  }
});
gallery.addEventListener('change', (event) => {
  if (event.target.matches('[data-gallery-scene]'))
    showGalleryBook(galleryBook, Number(event.target.value), 0, '[data-gallery-scene]');
});
gallery.addEventListener('keydown', (event) => {
  if (!galleryBook || event.altKey || event.ctrlKey || event.metaKey || event.target.matches('select')) return;
  const delta = { ArrowLeft: 1, ArrowRight: -1, Home: galleryBook.scenes[galleryPage].rows.length - 1 - galleryIndex,
    End: -galleryIndex }[event.key];
  if (delta !== undefined) {
    event.preventDefault();
    galleryStep(delta);
  }
});
gallery.addEventListener('cancel', (event) => {
  if (!galleryBook) return;
  event.preventDefault();
  galleryShelf(galleryFilter);
});
gallery.addEventListener('close', () => {
  if (gallery.open) return;
  galleryBooks = [];
  galleryBook = null;
  gallery.replaceChildren();
});
globalThis.addEventListener?.('resize', () => { if (gallery.open) centerGallery(); });
