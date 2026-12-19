// The layout is assigned by each chapter builder, independent of order and language.
function storySpread({ section, title, heading, lead, detail }) {
  return `<div class="story-lead">
    <div class="kicker">${sectionMark(section)}<span>${title}</span></div>
    <h1>${heading}</h1>${lead}
  </div>${detail ? `<div class="story-detail">${detail}</div>` : ''}`;
}

// Show only collected entries from the same reference list as the coverage number.
function albumPreview({ rows, key }) {
  const tiles = rows
    .filter((r) => r.current && r.n)
    .slice(0, 16)
    .map(({ id, n }) => {
      const title = label(key, id) + ' · ' + count(n);
      return `<button data-key="${key}" data-id="${id}" title="${title}" aria-label="${title}">${image(key, id)}</button>`;
    });
  return tiles.length ? `<div class="album-preview">${tiles.join('')}</div>` : '';
}

// A sample sits at the center of each equal-width, keyboard-selectable column.
function hourlyCurve(series, max) {
  const width = series.length * 2;
  const points = series.map((n, i) => (2 * i + 1) + ' ' + (100 - (100 * n) / max)).join(' L');
  return `<svg class="hour-curve" viewBox="0 0 ${width} 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="hour-fill" x2="0" y2="1">
      <stop stop-color="currentColor" stop-opacity=".47"/>
      <stop offset="1" stop-color="currentColor" stop-opacity=".03"/>
    </linearGradient></defs>
    <path d="M${points} V100 H1Z" fill="url(#hour-fill)"/>
    <path d="M${points}" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke" fill="none"/>
  </svg>`;
}

function timeline(series, labels, peak) {
  const hours = series.length === 24;
  const max = Math.max(1, ...series);
  const total = series.reduce((a, b) => a + b, 0);
  const caption = (i) => labels[i] + (hours ? ':00' : '') + ' · ' + count(series[i]);
  const bars = series.map((n, i) => {
    const tick = !hours || i % 3 === 0 ? labels[i] : '';
    return `<button role="radio" aria-label="${caption(i)}" aria-checked="${i === peak}" tabindex="${i === peak ? 0 : -1}"
      data-share="${pct(n, total)}" style="--level:${(100 * n) / max}%" title="${caption(i)}">
      <i></i><span>${tick}</span>
    </button>`;
  });
  return `<div class="timeline-chart ${hours ? 'hourly' : 'monthly'}">
    <div class="time-readout">${glyph(medalPaths[hours ? 'moon' : 'calendar'])}<output>${caption(peak)}</output>
      <strong>${pct(series[peak], total)}</strong><small>${t('占全部对局', 'of matches')}</small></div>
    <div class="time-plot">
      ${hours ? hourlyCurve(series, max) : ''}
      <div class="time-bars" role="radiogroup" aria-label="${menu().time}">${bars.join('')}</div>
    </div>
  </div>`;
}

function inspectTime(bar) {
  stopPlay();
  const group = bar.parentElement;
  const previous = group.querySelector('[aria-checked=true]');
  if (previous === bar) return;
  previous.setAttribute('aria-checked', 'false');
  previous.tabIndex = -1;
  bar.setAttribute('aria-checked', 'true');
  bar.tabIndex = 0;
  const chart = group.closest('.timeline-chart');
  const link = chart.parentElement.querySelector('[data-chronicle]');
  if (link) {
    const index = [...group.children].indexOf(bar);
    link.dataset.chronicle = index;
    link.disabled = !monthly[index];
  }
  chart.querySelector('output').textContent = bar.getAttribute('aria-label');
  chart.querySelector('.time-readout strong').textContent = bar.dataset.share;
}

// Touch browsers keep reporting the first button during a drag. Use the actual
// pointer position for each sample, including the click generated on release.
function scrubTime(event) {
  const group = event.target.closest('.time-bars');
  if (!group || (event.type === 'pointermove' && event.buttons !== 1)) return;
  const { left, width } = group.getBoundingClientRect();
  const bars = group.children;
  const index = Math.floor(((event.clientX - left) / width) * bars.length);
  const target = event.type === 'click' && !event.detail
    ? event.target.closest('button')
    : bars[Math.max(0, Math.min(index, bars.length - 1))];
  if (target) {
    inspectTime(target);
    if (group.contains(document.activeElement)) target.focus({ preventScroll: true });
  }
}
story.addEventListener('click', scrubTime);
story.addEventListener('pointermove', scrubTime);
// A tap immediately after a swipe can end without a synthesized click.
story.addEventListener('pointerup', (event) => {
  if (event.pointerType === 'touch') scrubTime(event);
});
story.addEventListener('keydown', (event) => {
  const bar = event.target.closest('.time-bars button');
  if (!bar || event.altKey || event.ctrlKey || event.metaKey) return;
  const bars = [...bar.parentElement.children];
  const i = bars.indexOf(bar);
  const next = {
    ArrowLeft: i - 1,
    ArrowUp: i - 1,
    ArrowRight: i + 1,
    ArrowDown: i + 1,
    Home: 0,
    End: bars.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  const target = bars[(next + bars.length) % bars.length];
  inspectTime(target);
  target.focus();
});
