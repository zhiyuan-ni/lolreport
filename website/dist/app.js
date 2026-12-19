'use strict';

const header = document.querySelector('#header');
const menu = header.querySelector('.toggle');
const nav = header.querySelector('nav');
const links = [...nav.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));
const preference = 'lolreport.site.language';
let language = 'en';

function initialLanguage() {
  const requested = new URLSearchParams(location.search).get('lang');
  if (requested === 'zh' || requested === 'en') return requested;
  try {
    return localStorage.getItem(preference) === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

// Keep the original English copy in the document as the no-script fallback.
const copy = [...document.querySelectorAll('[data-zh]')].map(el => [el, el.textContent]);
const labels = [...document.querySelectorAll('[data-zh-label]')].map(el => [el, el.getAttribute('aria-label')]);
const metadata = [...document.querySelectorAll('[data-zh-content]')].map(el => [el, el.content]);
const local = (english, chinese) => language === 'zh' ? chinese : english;

function picture(container, option) {
  // Resolve the language before the browser starts downloading a screenshot.
  let img = container.querySelector('img');
  if (!img) {
    img = new Image(1360, 840);
    img.loading = 'lazy';
    container.prepend(img);
  }
  const { view, tab, alt, zhAlt } = option.dataset;
  const path = 'assets/' + (view || tab) + local('.jpg', '-zh.jpg');
  img.alt = local(alt, zhAlt);
  if (img.getAttribute('src') !== path) img.src = path;
}

function setMenu(open) {
  header.classList.toggle('expanded', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? local('Close menu', '关闭菜单') : local('Open menu', '打开菜单'));
}

menu.addEventListener('click', () => {
  const open = !header.classList.contains('expanded');
  setMenu(open);
  if (open) links[0].focus({ preventScroll: true });
});
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && header.classList.contains('expanded')) {
    setMenu(false);
    menu.focus();
  }
});
header.addEventListener('focusout', event => {
  if (!header.contains(event.relatedTarget)) setMenu(false);
});
matchMedia('(max-width: 820px)').addEventListener('change', () => setMenu(false));

let ticking = false;
function updateHeader() {
  const edge = header.offsetHeight + 64;
  let section = 0;
  sections.forEach((element, index) => {
    if (element.getBoundingClientRect().top <= edge) section = index;
  });
  header.classList.toggle('solid', scrollY > 26);
  links.forEach((link, index) => {
    if (index === section) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  ticking = false;
}
function scheduleHeader() {
  if (!ticking) requestAnimationFrame(updateHeader);
  ticking = true;
}
addEventListener('resize', scheduleHeader);
addEventListener('scroll', scheduleHeader, { passive: true });
addEventListener('pageshow', updateHeader);
updateHeader();

// Each group allows direct selection, arrow keys and Home / End.
function choices(selector, select, root = document) {
  const buttons = [...root.querySelectorAll(selector)];
  function choose(button) {
    for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    select(button);
  }
  buttons.forEach((button, index) => {
    button.addEventListener('click', () => choose(button));
    button.addEventListener('keydown', event => {
      const keys = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: index + 1,
        ArrowUp: index - 1, Home: 0, End: buttons.length - 1 };
      if (!Object.hasOwn(keys, event.key)) return;
      event.preventDefault();
      const next = buttons[(keys[event.key] + buttons.length) % buttons.length];
      next.focus({ preventScroll: true });
      choose(next);
    });
  });
}

const artwork = [...document.querySelectorAll('[data-art]')];
const caption = document.querySelector('.caption');
function showCaption(button) {
  caption.querySelector('strong').textContent = button.getAttribute('aria-label');
  caption.querySelector('span').textContent = local(button.dataset.title, button.dataset.zhTitle);
}
let change = 0;
choices('[data-champion]', async button => {
  const ticket = ++change;
  const name = button.dataset.champion;
  const image = artwork.find(item => item.dataset.art === name);
  if (!image.src) image.src = image.dataset.src;
  try {
    await image.decode();
  } catch {
    if (ticket === change) {
      const active = document.querySelector('.portrait.current').dataset.art;
      document.querySelectorAll('[data-champion]').forEach(pick =>
        pick.setAttribute('aria-pressed', String(pick.dataset.champion === active)));
    }
    return;
  }
  if (ticket !== change) return;
  for (const art of artwork) art.classList.toggle('current', art === image);
  showCaption(button);
});

const screen = document.querySelector('#screen');
function showChapter(button) {
  const title = button.querySelector('b').textContent;
  picture(screen.querySelector('.shot'), button);
  screen.querySelector('.selected-title').textContent = title;
  screen.querySelector('.shot').setAttribute('aria-label',
    local('Open ' + title + ' in the sample report', '在示例报告中打开「' + title + '」'));
  for (const anchor of screen.querySelectorAll('a')) anchor.href = button.dataset.link;
}
choices('[data-tab]', showChapter);

// The enlarged view can step through the full set without changing the page beneath it.
const gallery = document.querySelector('#gallery');
const slides = [...document.querySelectorAll('[data-view]')];
const viewport = gallery.querySelector('.gallery-viewport');
const zoom = gallery.querySelector('.gallery-zoom');
const zoomToggle = gallery.querySelector('.zoom-toggle');
let currentSlide = 0;

function setZoom(enlarged, x = .5, y = .5) {
  zoom.classList.toggle('zoomed', enlarged);
  zoomToggle.textContent = enlarged ? local('Zoom out', '缩小') : local('Zoom in', '放大');
  zoom.setAttribute('aria-label', zoomToggle.textContent);
  if (enlarged) {
    viewport.scrollTo(x * zoom.offsetWidth - viewport.clientWidth / 2,
      y * zoom.offsetHeight - viewport.clientHeight / 2);
  } else {
    viewport.scrollTo(0, 0);
  }
}

function showSlide(index) {
  currentSlide = (index + slides.length) % slides.length;
  const selected = slides[currentSlide];
  const title = selected.closest('.feature').querySelector('.eyebrow').textContent;
  gallery.querySelector('#gallery-title').textContent = title + ' · ' + selected.textContent;
  gallery.querySelector('.gallery-count').textContent = (currentSlide + 1) + ' / ' + slides.length;
  setZoom(false);
  picture(zoom, selected);
}

function showFeature(button) {
  const shot = button.closest('figure').querySelector('.shot');
  picture(shot, button);
  shot.setAttribute('aria-label', local('Enlarge ' + button.textContent + ' screenshot', '放大「' + button.textContent + '」截图'));
}
for (const figure of document.querySelectorAll('.feature figure')) {
  const shot = figure.querySelector('.shot');
  choices('[data-view]', showFeature, figure);
  function openGallery() {
    showSlide(slides.indexOf(figure.querySelector('[aria-pressed=true]')));
    gallery.showModal();
  }
  shot.addEventListener('click', openGallery);
  figure.querySelector('.enlarge').addEventListener('click', openGallery);
}
gallery.querySelector('.close-gallery').addEventListener('click', () => gallery.close());
gallery.querySelector('.previous').addEventListener('click', () => showSlide(currentSlide - 1));
gallery.querySelector('.next').addEventListener('click', () => showSlide(currentSlide + 1));
gallery.addEventListener('keydown', event => {
  if (zoom.classList.contains('zoomed')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    showSlide(currentSlide + (event.key === 'ArrowRight' ? 1 : -1));
  }
});
gallery.addEventListener('click', event => {
  if (event.target !== gallery) return;
  const bounds = gallery.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) gallery.close();
});
zoomToggle.addEventListener('click', () => setZoom(!zoom.classList.contains('zoomed')));
zoom.addEventListener('click', event => {
  // Keep the area that was clicked in view, including on narrow touchscreens.
  const bounds = zoom.getBoundingClientRect();
  const x = event.detail ? (event.clientX - bounds.left) / bounds.width : .5;
  const y = event.detail ? (event.clientY - bounds.top) / bounds.height : .5;
  setZoom(!zoom.classList.contains('zoomed'), x, y);
});

function setLanguage(next) {
  language = next;
  document.documentElement.lang = local('en', 'zh-CN');
  for (const button of header.querySelectorAll('[data-language]')) {
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
  }
  for (const [el, english] of copy) el.textContent = local(english, el.dataset.zh);
  for (const [el, english] of labels) el.setAttribute('aria-label', local(english, el.dataset.zhLabel));
  for (const [el, english] of metadata) el.content = local(english, el.dataset.zhContent);
  for (const link of document.querySelectorAll('a[href^="sample.html#"], [data-link]')) {
    const attr = link.hasAttribute('data-link') ? 'data-link' : 'href';
    link.setAttribute(attr, link.getAttribute(attr).replace(/#lang=(en|zh)\b/, '#lang=' + language));
  }
  setMenu(false);
  showCaption(document.querySelector('[data-champion][aria-pressed=true]'));
  showChapter(document.querySelector('[data-tab][aria-pressed=true]'));
  document.querySelectorAll('[data-view][aria-pressed=true]').forEach(showFeature);
  if (gallery.open) showSlide(currentSlide);
  scheduleHeader();
}

choices('[data-language]', button => {
  const next = button.dataset.language;
  const url = new URL(location.href);
  url.searchParams.set('lang', next);
  if (url.protocol !== 'file:') history.replaceState(history.state, '', url);
  try {
    localStorage.setItem(preference, next);
  } catch {
    // The URL still carries the selection when storage is disabled.
  }
  setLanguage(next);
});
addEventListener('popstate', () => {
  const next = initialLanguage();
  if (next !== language) setLanguage(next);
});
setLanguage(initialLanguage());
