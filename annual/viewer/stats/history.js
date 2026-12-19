// History retains the source scope, filter and visible rows on each navigation step.
function historyMatches(key, id, scope) {
  if (key === 'history') return scope;
  if (key === 'band') return scope.filter((g) => Math.floor(g.hour / 2) === id);
  if (key === 'day') return scope.filter((g) => g.date === id);
  return scope.filter((g) => [].concat(g[key]).includes(id));
}

function relatedPicks(key, id, list) {
  const keys = key === 'c' ? ['i', 'a'] : key === 'i' ? ['c', 'i', 'a'] : ['c', 'a', 'i'];
  return keys
    .map((k) => ({
      key: k,
      rows: group(list, k)
        .filter(([pick]) => k !== key || pick !== id)
        .slice(0, 4),
    }))
    .filter((group) => group.rows.length);
}

function detail(key, id, scope = games, title, extraRow) {
  if (trail.length) trail.at(-1).scroll = popup.scrollTop;
  const list = historyMatches(key, id, scope);
  const related = relatedPicks(key, id, list);
  trail.push({ key, id, list, related, title, extraRow, tab: 0, filter: 'all', limit: pageSize, scroll: 0 });
  renderHistory();
}

function historyTitle(key, id) {
  if (key === 'day') return date(id);
  if (key === 'band') return monthLabel() + ' · ' + hourBand(id);
  if (key === 'history') return page === 'time' ? monthLabel() : t('全部对局', 'All matches');
  return label(key, id);
}

function historySlots(g, key) {
  if (!g[key].length) return '';
  const slots = g[key]
    .map((id) => {
      const title = label(key, id);
      return `<button class="slot" data-key="${key}" data-id="${id}" title="${title}" aria-label="${title}">${image(key, id)}</button>`;
    })
    .join('');
  return `<div class="slots" role="group" aria-label="${menu()[key]}">${slots}</div>`;
}

function matchRow(g, extra = '') {
  const result = g.s?.won === 1 ? 'win' : g.s?.won === 0 ? 'loss' : 'unknown';
  const queue = queueLabel(g);
  const when = `${data.Recent ? recentSpan([g]) : date(g.date)} · ${clock(g)}${queue ? ` <span>${queue}</span>` : ''}`;
  const info = [
    g.s?.seconds != null ? duration(g.s.seconds) : '',
    g.s?.damage != null ? t('伤害 ', 'Damage ') + fmt(g.s.damage) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<article class="record ${result}">
    <button class="match-pick" data-key="c" data-id="${g.c}">${image('c', g.c)}
      <span>${label('c', g.c)} <b>${outcome(g)}</b><small>${when}</small></span></button>
    <div class="score">${score(g) || '—'}<small>${info}</small></div>
    <div class="inventory">${historySlots(g, 'i')}${historySlots(g, 'a')}</div>${extra}
  </article>`;
}

function historyFilters(list) {
  const outcomes = withStats(list, 'won');
  const wins = sum(outcomes, 'won');
  return [
    ['all', t('全部', 'All'), list.length],
    ['win', t('胜利', 'Wins'), wins],
    ['loss', t('失利', 'Losses'), outcomes.length - wins],
    ['unknown', t('未知', 'Unknown'), list.length - outcomes.length],
  ].filter(([, , n]) => n);
}

function filterMatches(list, filter) {
  if (filter === 'all') return list;
  return list.filter((g) =>
    filter === 'unknown' ? g.s?.won == null : g.s?.won === (filter === 'win' ? 1 : 0),
  );
}

function renderChips() {
  const { tab, related } = trail.at(-1);
  if (!related.length) return;
  const { key, rows } = related[tab];
  popup
    .querySelectorAll('[data-related]')
    .forEach((b, i) => b.setAttribute('aria-pressed', String(i === tab)));
  popup.querySelector('.chips').innerHTML = rows
    .map(
      ([id, n]) =>
        `<button class="chip" data-key="${key}" data-id="${id}">${image(key, id)}
      <span>${label(key, id)}</span><b>${fmt(n)}</b></button>`,
    )
    .join('');
}

function renderRecords(start = 0) {
  const { list, filter, limit, extraRow } = trail.at(-1);
  const rows = filterMatches(list, filter);
  popup
    .querySelectorAll('[data-outcome]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outcome === filter)));
  const records = popup.querySelector('.records');
  if (start) records.querySelector('.more-rows').remove();
  else records.replaceChildren();
  records.insertAdjacentHTML(
    'beforeend',
    rows.slice(start, limit).map((g) => matchRow(g, extraRow?.(g))).join('') + moreRows('history', limit, rows.length),
  );
}

function renderHistory() {
  const { key, id, list, related, scroll } = trail.at(-1);
  const title = trail.at(-1).title || historyTitle(key, id);
  const subject = key === 'c' ? id : list.length && list.every((g) => g.c === list[0].c) ? list[0].c : null;
  const art = splash(subject);
  const filters = historyFilters(list);
  const mark = ['c', 'a', 'i'].includes(key) ? image(key, id) : icon('calendar');
  const stats = [count(list.length), days(list).length + t(' 个活跃日', ' active days')];
  if (withStats(list, 'won').length) stats.push(winLabel() + ' ' + rate(list));
  const ratio = kda(list);
  if (ratio !== '—') stats.push(ratio + '&nbsp;KDA');
  popup.innerHTML = `<div class="dialogbar">
      ${trail.length > 1 ? `<button class="back link">${prevArrow} ${t('返回', 'Back')}</button>` : `<span>${data.Recent ? recentTitle() : modeName()+' · '+data.Year}</span>`}
      <button class="close" aria-label="${t('关闭', 'Close')}">${glyph('M6 6l12 12M18 6L6 18')}</button>
    </div>
    <div class="detailtop" ${coverImage(art)}>
      <div class="focus">${mark}<div><h2 id="modal-title">${title}</h2><p>${stats.map(value => `<span>${value}</span>`).join('')}</p></div></div>
      ${key === 'c' && list.length ? `<div class="history-hero-actions">${data.Recent ? '' : memoirButton(id)}${previewButton(id)}</div>` : ''}
    </div>
    ${
      related.length
        ? `<div class="related"><div class="filter-row">
      <h3>${t('常用搭配', 'Frequently paired')}</h3>
      ${related.map(({ key }, i) => `<button data-related="${i}">${menu()[key]}</button>`).join('')}
      </div><div class="chips"></div></div>`
        : ''
    }
    <div class="filter-row history-filters"><h3>${t('对局记录', 'Match history')}</h3>
      ${filters.length > 2 ? filters.map(([key, title, n]) => `<button data-outcome="${key}">${title} ${fmt(n)}</button>`).join('') : ''}
    </div>
    <div class="records"></div>`;
  renderChips();
  renderRecords();
  popup.setAttribute('aria-labelledby', 'modal-title');
  if (!popup.open) popup.showModal();
  popup.scrollTop = scroll;
  popup.querySelector('.close').focus({ preventScroll: true });
}

popup.addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (!b) return;
  const state = trail.at(-1);
  const { related, outcome, moreRows } = b.dataset;
  if (related !== undefined) {
    state.tab = Number(related);
    renderChips();
  } else if (outcome) {
    state.filter = outcome;
    state.limit = pageSize;
    if (trail[0].fromData) {
      // Keep related counts and their destination aligned with the visible records.
      const current = state.related[state.tab]?.key;
      state.related = relatedPicks(state.key, state.id, filterMatches(state.list, outcome));
      state.tab = Math.max(0, state.related.findIndex(row => row.key === current));
      state.scroll = popup.scrollTop;
      renderHistory();
      popup.querySelector(`[data-outcome="${outcome}"]`)?.focus({ preventScroll: true });
    } else renderRecords();
  } else if (moreRows === 'history') {
    const start = state.limit;
    state.limit += pageSize;
    renderRecords(start);
    popup.querySelector(`.record:nth-child(${start + 1}) button`)?.focus({ preventScroll: true });
  }
});
