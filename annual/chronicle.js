const chronicle = $('#chronicle');
const chronicleTitle = () => t('年度时间线', 'Year timeline');
const chronicleMark = () => glyph('M12 2a10 10 0 1 1-7.7 3.6M2 3v5h5m5-2v6l4 2');
const chronicleTabs = () => [
  ['month', t('月度故事', 'By month')],
  ['year', t('年度里程碑', 'Milestones')],
  ['days', t('对局日历', 'Calendar')],
];
const chronicleLink = (index = -1, style = 'year-link') =>
  `<button class="${style}" data-chronicle="${index}" aria-haspopup="dialog" aria-controls="chronicle">${chronicleTitle()} ${nextArrow}</button>`;

function chronicleDial(index) {
  // The gold pointer moves one division per calendar month.
  const markers = Array.from({ length: 12 }, (_, i) =>
    `<g transform="rotate(${i * 30})">
      <path d="M0 -268v21M-4 -244l4-6 4 6-4 6zM-2 -228h4" />
      <path fill="currentColor" d="M0 -275l-3 5 3 5 3-5Z"/>
    </g>`).join('');
  return `<svg class="chronicle-dial" aria-hidden="true" viewBox="-300 -300 600 600" fill="none" stroke="currentColor">
    <g opacity=".6"><circle r="270" stroke-width=".6"/><circle r="255" stroke-width="1.5"/>
      <circle r="234" stroke-width=".6"/><circle r="249" pathLength="360" stroke-dasharray=".21 2.79" stroke-width="6"/>
      <circle r="222" pathLength="180" stroke-dasharray=".13 .87" stroke-width="1.8"/>${markers}
    </g>
    <g transform="rotate(${30 * index})" class="chronicle-pointer">
      <path d="M-64.7 -241.5A250 250 0 0 1 64.7 -241.5" stroke-width="3"/>
      <path d="M0 -287l9 23-9 23-9-23Z" fill="currentColor"/><path d="M0 -276l4 12-4 12-4-12Z" fill="#55401d"/>
    </g>
  </svg>`;
}

function chronicleStage(event) {
  const { anchor, title, line, also, cue, rows } = event;
  const name = memoirName(anchor.c);
  const art = splash(anchor.c, null);
  const queue = rows.every((g) => g.q === anchor.q) ? escapeText(modeName(queueOf(anchor))) : modeName();
  const first = rows.at(-1), last = rows[0];
  const when = event.kind === 'day' ? data.Year : first.date !== last.date
    ? date(first.date) + ' – ' + date(last.date) : date(anchor.date);
  const stamp = rows.length === 1 && !data.Anonymous ? ` <time>${clock(anchor)}</time>` : '';
  const feature = event.milestone ? `<button data-chronicle-milestone>
    ${glyph(medalPaths.star)} ${event.milestone.title} ${nextArrow}</button>` : '';
  const other = also.map((e) => `<span>${e.title}</span>`).join('');
  return `<section class="chronicle-scene" ${art ? coverImage(art) : ''} data-cue="${cue}">
    <div class="chronicle-sky" aria-hidden="true">${chronicleDial(monthOf(anchor))}
      ${art ? '' : `<b class="chronicle-monogram">#${anchor.c}</b>`}
      <div class="chronicle-actor"></div>
    </div>
    <div class="chronicle-copy">
      <div class="chronicle-stamp"><span>${when}${stamp}</span><i></i><span>${queue}</span></div>
      <h2>${title}</h2><p>${line}</p>
      ${other || feature ? `<div class="chronicle-also">${other}${feature}</div>` : ''}
      <div class="chronicle-actions">
        <button data-chronicle-evidence aria-haspopup="dialog">${rows.length === 1 ? t('回看这局', 'View match') : t('回看 ' + count(rows.length), 'View ' + count(rows.length))} ${nextArrow}</button>
        <button data-memoir="${anchor.c}" aria-haspopup="dialog" aria-label="${memoirTitle()} · ${name}" title="${memoirTitle()}">${image('c', anchor.c)}${name} ${memoirMark()}</button>
      </div>
    </div></section>`;
}

function chronicleRail(periods) {
  const max = Math.max(...periods.map((p) => p.rows.length));
  const points = periods.map(({ rows, index }) => [50 + 100 * index, 92 - 80 * rows.length / max]);
  let curve = 'M' + points[0].join(' ');
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i];
    curve += ` C${x - 50} ${points[i - 1][1]} ${x - 50} ${y} ${x} ${y}`;
  }
  const labels = months();
  return `<div class="chronicle-rail">
    <button data-chronicle-shift="-1" aria-label="${t('上个月', 'Previous month')}">${prevArrow}</button>
    <div class="chronicle-plot" role="group" aria-label="${t('每月对局', 'Monthly activity')}">
      <svg viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="chronicle-fill" x2="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/>
        </linearGradient></defs>
        <path d="${curve}V100H50Z" fill="url(#chronicle-fill)"/>
        <path d="${curve}" fill="none" stroke="currentColor" stroke-width="1.7" vector-effect="non-scaling-stroke"/>
      </svg>
      ${periods.map(({ index, rows }) => {
        const name = labels[index] + ' · ' + count(rows.length);
        return `<button data-chronicle-month="${index}" ${rows.length ? '' : 'disabled'}
          style="--point:${points[index][1]}%" aria-label="${name}" title="${name}">
          <i><b>${fmt(rows.length)}</b></i><span>${labels[index]}</span></button>`;
      }).join('')}
    </div>
    <button data-chronicle-shift="1" aria-label="${t('下个月', 'Next month')}">${nextArrow}</button>
  </div>`;
}

function chronicleHeading(scope) {
  const name = scope.index === undefined ? data.Year : new Date(Date.UTC(data.Year, scope.index, 1))
    .toLocaleDateString(t('zh-CN', 'en-US'), { month: 'long', timeZone: 'UTC' });
  const stats = [[fmt(scope.rows.length), matchesLabel()], [fmt(scope.active), t('活跃天数', 'Active days')],
    [fmt(scope.champions.length), menu().c]];
  if (scope.rate) stats.push([scope.rate, winLabel()]);
  return `<div class="chronicle-heading"><h2>${name}</h2>
      <button data-chronicle-history aria-haspopup="dialog">${scope.index === undefined ? t('全年对局', 'Year history') : t('本月对局', 'Month history')} ${nextArrow}</button>
    </div>
    <dl class="chronicle-stats">${stats.map(([value, name]) =>
      `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function chronicleList(events) {
  return `<div class="chronicle-list">${events.map(({ anchor, title, rows, also }, i) => {
    const champions = distinct(rows.map((g) => g.c)).length;
    const sub = [champions > 1 ? t(`${champions} 位英雄`, `${champions} champions`) : memoirName(anchor.c)];
    if (rows.length > 1) sub.push(count(rows.length));
    else if (also.length) sub.push(also[0].title + (also.length > 1 ? ' +' + (also.length - 1) : ''));
    else if (outcome(anchor)) sub.push(outcome(anchor));
    return `<button data-chronicle-pick="${i}">
      <time datetime="${anchor.date}">${date(anchor.date)}</time><i></i>${image('c', anchor.c)}
      <span><b>${title}</b><small>${sub.join(' · ')}</small></span>${nextArrow}
    </button>`;
  }).join('')}</div>`;
}

function chronicleCalendar(period) {
  const names = t(['一','二','三','四','五','六','日'], ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']);
  const lookup = new Map(period.dates.map((day, i) => [day.anchor.date, i]));
  const peak = Math.max(...period.dates.map((d) => d.rows.length));
  const dates = calendarDays(data.Year).filter(({ key }) => Number(key.slice(5, 7)) === period.index + 1);
  return `<div class="chronicle-calendar">
    ${names.map((name) => `<b>${name}</b>`).join('')}
    ${dates.map(({ key, day, n }, i) => {
      const col = i ? '' : `grid-column:${day + 1};`;
      const milestone = period.dates[lookup.get(key)]?.milestone;
      const title = date(key) + ' · ' + count(n) + (milestone ? ' · ' + milestone.title : '');
      return n ? `<button style="${col}--heat:${Math.round(9 + 31 * n / peak)}%" data-chronicle-pick="${lookup.get(key)}" aria-label="${title}" title="${title}"${milestone ? ' data-milestone' : ''}>
          ${i + 1}<small>${n}</small></button>` : `<span style="${col}">${i + 1}</span>`;
    }).join('')}
  </div>`;
}

// A month, an event and its evidence always point into the same active mode.
let chronicleData, chronicleTab, chronicleEvent, chronicleTimer;
const chronicleScope = (index) => chronicleTab === 'year' ? chronicleData.annual : chronicleData.periods[index];
const chronicleEvents = (index) => chronicleScope(index)[chronicleTab === 'days' ? 'dates' : 'events'];

function chronicleStep(event, offset) {
  const month = monthOf(event.anchor);
  const current = chronicleEvents(month);
  const next = current[current.indexOf(event) + offset];
  if (next || chronicleTab === 'year') return next;
  const adjacent = chronicleData.active[chronicleData.active.indexOf(chronicleScope(month)) + offset];
  if (adjacent) return chronicleEvents(adjacent.index).at(offset === 1 ? 0 : -1);
}

function chronicleSelect(event, refresh = false, focus = false) {
  if (!event) return;
  const month = monthOf(event.anchor);
  const scope = chronicleScope(month);
  const events = chronicleEvents(month);
  const panel = chronicle.querySelector('.chronicle-index');
  const rebuild = refresh || !chronicleEvent || (chronicleTab !== 'year' && month !== monthOf(chronicleEvent.anchor));
  chronicleEvent = event;
  if (rebuild) {
    panel.innerHTML = chronicleHeading(scope) + `<div class="chronicle-scroll">${chronicleTab === 'days'
      ? chronicleCalendar(scope) : chronicleList(events)}</div>`;
    if (motionEnabled()) {
      let delay = 100;
      for (const n of panel.querySelectorAll('dd')) delay = rollValue(n, delay);
    }
  }
  const stage = chronicle.querySelector('.chronicle-scene');
  if (stage.contains(document.activeElement)) focus = true;
  stage.outerHTML = chronicleStage(event);
  chronicle.querySelector('.chronicle-status').textContent = Array.from(
    chronicle.querySelectorAll('.chronicle-stamp,.chronicle-copy h2,.chronicle-copy p,.chronicle-also'),
    (element) => element.innerText).join(' · ');
  for (const button of chronicle.querySelectorAll('[data-chronicle-tab]'))
    button.setAttribute('aria-pressed', String(button.dataset.chronicleTab === chronicleTab));
  for (const button of chronicle.querySelectorAll('[data-chronicle-month]')) {
    if (+button.dataset.chronicleMonth === month) button.setAttribute('aria-current', 'date');
    else button.removeAttribute('aria-current');
  }
  const play = chronicle.querySelector('[data-chronicle-play]');
  if (play) play.disabled = chronicleTab === 'days' && chronicleData.annual.active < 2;
  const pos = chronicleData.active.indexOf(chronicleData.periods[month]);
  for (const button of chronicle.querySelectorAll('[data-chronicle-shift]')) {
    const end = !chronicleData.active[pos + Number(button.dataset.chronicleShift)];
    if (end && document.activeElement === button) focus = true;
    button.disabled = end;
  }
  panel.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const selected = panel.querySelector(`[data-chronicle-pick="${events.indexOf(event)}"]`);
  selected.setAttribute('aria-current', 'step');
  if (focus) selected.focus({ preventScroll: true });
  const scroller = panel.querySelector('.chronicle-scroll');
  const box = selected.getBoundingClientRect(), viewport = scroller.getBoundingClientRect();
  if (box.bottom > viewport.bottom || box.top < viewport.top)
    scroller.scrollTop += box.top - viewport.top - (viewport.height - box.height) / 2;
}

function chronicleJump(index, focus = false) {
  if (!chronicleData.periods[index]?.rows.length) return;
  chronicleSelect(chronicleEvents(index).find((event) => monthOf(event.anchor) === index), false, focus);
}

function chroniclePlayback(play) {
  clearTimeout(chronicleTimer);
  chronicleTimer = undefined;
  const control = chronicle.querySelector('[data-chronicle-play]');
  if (!control) return;
  const label = play ? t('暂停', 'Pause') : t('自动播放', 'Autoplay');
  control.innerHTML = (play ? pauseShape : playShape) + `<span>${label}</span>`;
  control.title = label;
  control.setAttribute('aria-label', label);
  control.setAttribute('aria-pressed', String(play));
  if (!play) return;
  if (!chronicleStep(chronicleEvent, 1)) chronicleJump(chronicleData.active[0].index);
  chronicleTimer = setTimeout(() => {
    if (!chronicle.open || document.hidden) return chroniclePlayback(false);
    const next = chronicleStep(chronicleEvent, 1);
    chronicleSelect(next);
    chroniclePlayback(!!next && !!chronicleStep(next, 1));
  }, 6200);
}

function openChronicle(index) {
  stopPlay();
  chronicleData = chronicleFacts();
  chronicleTab = 'month';
  chronicleEvent = null;
  chronicle.innerHTML = `<div class="chronicle-head">
      <div class="chronicle-brand">${chronicleMark()}<div>
        <b id="chronicle-title">${chronicleTitle()}</b><small>${data.Year}　/　${escapeText(modeName())}</small>
      </div></div>
      <div class="chronicle-tabs">${chronicleTabs().map(([key, title]) =>
        `<button data-chronicle-tab="${key}">${title}</button>`).join('')}</div>
      <div class="chronicle-tools">
        ${games.length > 1 ? '<button data-chronicle-play></button>' : ''}
        ${motionControl()}${modelControl()}
        <button data-chronicle-close aria-label="${t('关闭时间线', 'Close timeline')}">${glyph('M6 6l12 12M6 18 18 6')}</button>
      </div>
    </div>
    <div class="chronicle-body"><div class="chronicle-scene"></div><section class="chronicle-index"></section></div>
    ${chronicleRail(chronicleData.periods)}
    <div class="chronicle-status" role="status" aria-atomic="true"></div>`;
  chroniclePlayback(false);
  chronicle.showModal();
  chronicleJump(chronicleData.periods[index]?.rows.length ? index : chronicleData.active[0].index);
  chronicle.querySelector('[data-chronicle-tab="month"]').focus({ preventScroll: true });
}

document.addEventListener('click', (event) => {
  const entry = event.target.closest('[data-chronicle]');
  if (entry) openChronicle(Number(entry.dataset.chronicle));
});
chronicle.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-chronicle-play')) return chroniclePlayback(!chronicleTimer);
  if (chronicleTimer) chroniclePlayback(false);
  if (button.hasAttribute('data-chronicle-close')) return chronicle.close();
  const { chronicleTab: tab, chroniclePick: pick, chronicleMonth: target, chronicleShift: shift } = button.dataset;
  const { anchor, rows, title } = chronicleEvent;
  const index = monthOf(anchor);
  if (button.hasAttribute('data-chronicle-milestone')) {
    chronicleTab = 'year';
    return chronicleSelect(chronicleEvent.milestone, true, true);
  }
  if (tab && tab !== chronicleTab) {
    chronicleTab = tab;
    const events = chronicleEvents(index);
    const found = events.find((e) => e.anchor === anchor) || events.find((e) => e.anchor.date === anchor.date)
      || events.find((e) => monthOf(e.anchor) === index);
    chronicleSelect(found, true);
  }
  if (target !== undefined) chronicleJump(+target);
  if (shift) {
    const current = chronicleData.active.indexOf(chronicleData.periods[index]);
    const period = chronicleData.active[current + Number(shift)];
    if (period) chronicleJump(period.index);
  }
  if (pick !== undefined) chronicleSelect(chronicleEvents(index)[+pick]);
  if (button.hasAttribute('data-chronicle-evidence')) {
    const events = [chronicleEvent, ...chronicleEvent.also];
    const stat = events.find((e) => ['damage', 'assists', 'kills', 'taken', 'pentas', 'clean'].includes(e.kind))?.kind;
    const friends = events.some((e) => ['friends', 'together'].includes(e.kind));
    detail('history', null, rows, title, (g) =>
      (stat ? factStats(g, stat === 'clean' ? 'deaths' : stat) : '') + (friends ? memoryRoster(g, false) : ''));
  }
  if (button.hasAttribute('data-chronicle-history')) {
    const scope = chronicleScope(index);
    detail('history', null, scope.rows, scope.index === undefined ? String(data.Year) : months()[scope.index]);
  }
});
chronicle.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const { key } = event;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
  event.preventDefault();
  chroniclePlayback(false);
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    chronicleSelect(chronicleStep(chronicleEvent, key === 'ArrowUp' ? -1 : 1), false, true);
    return;
  }
  const { active, periods } = chronicleData;
  if (key === 'End') return chronicleSelect(chronicleEvents(active.at(-1).index).at(-1), false, true);
  const position = active.indexOf(periods[monthOf(chronicleEvent.anchor)]);
  const target = key === 'Home' ? active[0] : active[position + (key === 'ArrowLeft' ? -1 : 1)];
  if (target) chronicleJump(target.index, true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && chronicleTimer) chroniclePlayback(false);
});
chronicle.addEventListener('close', () => {
  if (chronicle.open) return;
  chroniclePlayback(false);
  chronicleData = chronicleEvent = null;
  chronicle.replaceChildren();
});
