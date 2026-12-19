'use strict';

const header = document.querySelector('#header');
const menu = header.querySelector('.toggle');
const nav = header.querySelector('nav');
const links = [...nav.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));

function setMenu(open) {
  header.classList.toggle('expanded', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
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
  caption.querySelector('strong').textContent = name;
  caption.querySelector('span').textContent = button.dataset.title;
});

const screen = document.querySelector('#screen');
choices('[data-tab]', button => {
  const title = button.querySelector('b').textContent;
  const { tab, link, alt } = button.dataset;
  const preview = screen.querySelector('img');
  preview.alt = alt;
  preview.src = 'assets/' + tab + '.jpg';
  screen.querySelector('.selected-title').textContent = title;
  screen.querySelector('.shot').setAttribute('aria-label', 'Open ' + title + ' in the sample report');
  for (const anchor of screen.querySelectorAll('a')) anchor.href = link;
});

// The enlarged view can step through the full set without changing the page beneath it.
const gallery = document.querySelector('#gallery');
const slides = [...document.querySelectorAll('[data-view]')];
const viewport = gallery.querySelector('.gallery-viewport');
const zoom = gallery.querySelector('.gallery-zoom');
const zoomToggle = gallery.querySelector('.zoom-toggle');
let currentSlide = 0;

function setZoom(enlarged, x = .5, y = .5) {
  zoom.classList.toggle('zoomed', enlarged);
  zoomToggle.textContent = enlarged ? 'Zoom out' : 'Zoom in';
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
  const image = zoom.querySelector('img');
  image.alt = selected.dataset.alt;
  image.src = 'assets/' + selected.dataset.view + '.jpg';
}

for (const figure of document.querySelectorAll('.feature figure')) {
  const shot = figure.querySelector('.shot');
  const preview = shot.querySelector('img');
  choices('[data-view]', button => {
    preview.alt = button.dataset.alt;
    preview.src = 'assets/' + button.dataset.view + '.jpg';
    shot.setAttribute('aria-label', 'Enlarge ' + button.textContent + ' screenshot');
  }, figure);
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
