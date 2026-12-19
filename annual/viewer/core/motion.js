// The report is self-contained. Storage can be unavailable for local files.
const motionMedia = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const motionKey = 'AramReport.motion';
function readMotionChoice() {
  let choice;
  try {
    choice = localStorage.getItem(motionKey);
  } catch {
    choice = pageOptions.get('motion');
  }
  return ['on', 'off'].includes(choice) ? choice : null;
}
let motionChoice = readMotionChoice();
const motionEnabled = (choice = motionChoice, reduced = motionMedia?.matches) =>
  choice ? choice === 'on' : !reduced;

function motionControl() {
  const active = motionEnabled();
  const action = active ? t('关闭动效', 'Turn motion off') : t('开启动效', 'Turn motion on');
  const mark = active ? 'M2 12h4l3-8 5 16 3-8h5' : 'M3 3l18 18M2 12h4l1-3m9 6 1-3h5';
  return `<button data-motion-toggle aria-label="${t('动效', 'Motion')}" aria-pressed="${active}" title="${action}">${glyph(mark)}</button>`;
}

function syncMotion() {
  const enabled = motionEnabled();
  document.documentElement.dataset.motion = enabled ? 'on' : 'off';
  if (!enabled) resetMotion();
  for (const button of document.querySelectorAll('[data-motion-toggle]')) {
    const focused = document.activeElement === button;
    const parent = button.parentElement;
    button.outerHTML = motionControl();
    if (focused) parent.querySelector('[data-motion-toggle]').focus({ preventScroll: true });
  }
}

motionMedia?.addEventListener('change', () => {
  if (!motionChoice) syncMotion();
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('[data-motion-toggle]')) return;
  const next = !motionEnabled();
  // Returning to the system setting releases the explicit override.
  motionChoice = next === !motionMedia?.matches ? null : next ? 'on' : 'off';
  try {
    if (motionChoice) localStorage.setItem(motionKey, motionChoice);
    else localStorage.removeItem(motionKey);
  } catch {
    // switchMode also passes the preference through the local URL fragment.
  }
  syncMotion();
  if (next && !ceremony.open && !chronicle.open && !gallery.open && !analysisPanel.open && !comparePanel.open && !vault.open) revealMotion(page === 'story' ? story : main);
});

// Each column passes through consecutive digits, including the wrap from 9 to 0.
function numberSteps(text, delay, headline) {
  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?%?$/.test(text) || !/[1-9]/.test(text)) return null;
  const duration = headline ? 340 : 150;
  const turns = headline ? 3 : 2;
  const digits = text.match(/[,.]?\d%?/g).map((digit, i) => {
    const target = Number(digit.match(/\d/)[0]);
    const frames = Array.from({ length: turns + 1 }, (_, j) => (target + 10 - turns + j) % 10);
    return { digit, frames, start: delay + i * duration };
  });
  return { digits, duration, next: delay + digits.length * duration + 45 };
}

function rollValue(element, delay, headline = element.matches('.figure')) {
  const text = element.firstChild;
  if (text?.nodeType !== Node.TEXT_NODE) return delay;
  const steps = numberSteps(text.data, delay, headline);
  if (!steps) return delay;

  // Keep the original text in flow for layout, copying and assistive technology.
  const box = document.createElement('bdi');
  const reel = document.createElement('i');
  box.className = 'number-roll';
  reel.setAttribute('aria-hidden', 'true');
  reel.style.setProperty('--digit-duration', steps.duration + 'ms');
  let lastDigit;
  for (const step of steps.digits) {
    for (const char of step.digit) {
      const column = document.createElement('bdi');
      column.style.setProperty('--digit-delay', step.start + 'ms');
      if (/\d/.test(char)) {
        column.dataset.digit = char;
        column.dataset.frames = step.frames.join('\n');
        lastDigit = column;
      } else {
        column.dataset.symbol = char;
      }
      reel.append(column);
    }
  }
  lastDigit.addEventListener('animationend', (event) => {
    if (event.animationName === 'number-roll') box.replaceWith(text);
  });
  text.replaceWith(box);
  box.append(text, reel);
  return steps.next;
}

let motionObserver;
function resetMotion() {
  clearChapterCut();
  motionObserver?.disconnect();
  motionObserver = null;
  for (const root of [main, story, ceremony, memoir, chronicle, gallery, analysisPanel, comparePanel, vault]) {
    root.removeAttribute('data-enter');
    for (const target of root.querySelectorAll('[data-reveal]')) target.removeAttribute('data-reveal');
    for (const box of root.querySelectorAll('.number-roll')) box.replaceWith(box.firstChild);
  }
}

function revealMotion(root, direction = 1, startDelay = 0) {
  if (!motionEnabled()) return;
  root.dataset.enter = direction < 0 ? 'back' : 'forward';
  // Share one timeline across the headline, details and groups revealed while scrolling.
  let nextRoll = startDelay ? (document.timeline.currentTime ?? performance.now()) + startDelay : 0;
  function revealGroup(group) {
    group.dataset.reveal = 'shown';
    const now = document.timeline.currentTime ?? performance.now();
    let delay = Math.max(60, nextRoll - now);
    const values =
      '.board-ring strong, .board-totals h1 span, dd, .year-records strong, .figure, .sheet b, .statline strong, .album-number strong, .comparison b';
    for (const value of group.querySelectorAll(values)) delay = rollValue(value, delay);
    nextRoll = now + delay;
  }
  const groups = root.querySelectorAll(
    '.year-stats, .year-records, .recent-numbers, .board-head, .metrics:not(.board-head .metrics), .story-lead, .story-detail, .plot, .leaders, .data-panel:has(.day)',
  );
  if (globalThis.IntersectionObserver) {
    motionObserver = new IntersectionObserver((entries, observer) => {
      if (observer !== motionObserver) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        revealGroup(entry.target);
      }
    });
  }
  for (const group of groups) {
    const bars = group.querySelectorAll(
      '.bar, .monthly .time-bars i, .meter i, .classes i, .class-coverage em, .solo-bars em, .mode-list i, .rank-meter',
    );
    bars.forEach((bar, i) => bar.style.setProperty('--delay', Math.min(20 * i, 280) + 'ms'));
    const bounds = group.getBoundingClientRect();
    if (!motionObserver || (bounds.top < innerHeight && bounds.bottom > 0)) revealGroup(group);
    else motionObserver.observe(group);
  }
}
