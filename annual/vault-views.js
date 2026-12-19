const vaultMark = () => glyph('M12 2l2.5 5.3L20 8l-4 4 1 5-5-2.6L7 17l1-5-4-4 5.5-.7L12 2ZM2 12q0 8 10 10 10-2 10-10');
const vaultLink = (tab = 'case') => `<button class="year-link" data-vault="${tab}" aria-haspopup="dialog" aria-controls="vault">${vaultTitle()} ${nextArrow}</button>`;
const vaultPinMark = () => glyph('M6 3h12v18l-6-4-6 4z');
const vaultArt = (entry, large = false) => `<img alt="" class="vault-art" ${large ? '' : 'loading="lazy"'} src="${vaultArtwork(entry, large)}">`;
const vaultCloseMark = () => glyph('M6 6l12 12M6 18 18 6');
const vaultPlacement = (state, entry) => state.winners.get(entry.id) || 0;

function vaultHeader(state) {
  const tabs = Object.entries(vaultTabs()).filter(([key]) => key === 'case' || state.book[key].length);
  return `<div class="analysis-head">
    <div class="analysis-brand">${vaultMark()}<div>
      <b id="vault-title">${vaultTitle()}</b><small>${data.Year}　/　${escapeText(modeName())}</small>
    </div></div>
    <div class="analysis-tabs">${tabs.map(([key, title]) =>
      `<button data-vault-tab="${key}" aria-pressed="${key === state.tab}">${title}</button>`).join('')}</div>
    <div class="analysis-tools">${modeControl()}${motionControl()}${modelControl()}
      <button data-vault-close aria-label="${t('关闭收藏馆', 'Close collection')}">${vaultCloseMark()}</button>
    </div>
  </div>`;
}

function vaultFilters(state) {
  const { book, filter, tab, pins } = state;
  const select = (options, title) => `<label class="analysis-field"><select data-vault-filter aria-label="${title}">
    ${options.map(([value, name]) => `<option value="${value}" ${value === filter ? 'selected' : ''}>${name}</option>`).join('')}
    </select>${glyph('M6 9l6 6 6-6')}</label>`;
  if (tab === 'medals') return select([
    ['all', t('全部勋章', 'All medals')], ['earned', t('已解锁', 'Earned')],
    ['next', t('接近解锁', 'Closest first')], ['locked', t('未解锁', 'Locked')],
  ], trophyTitle());
  if (tab === 'cards') {
    const hint = t('搜索英雄或编号', 'Champion or ID');
    const levels = distinct(book.cards.map((e) => e.level)).sort((a, b) => b - a);
    return `<label class="vault-search">${glyph('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6')}
      <input type="search" data-vault-search autocomplete="off" placeholder="${hint}" aria-label="${hint}" value="${escapeText(state.search)}"></label>
      ${select([['all', t('全部等级', 'All levels')], ...levels.map((n) => [String(n), vaultLevel(n)])], t('等级', 'Card level'))}`;
  }
  if (tab === 'case') {
    const changed = pins.join() !== book.picks.join() || state.winners.size;
    return `${changed ? `<button class="vault-reset" data-vault-reset>${glyph(medalPaths.retry)} ${t('恢复推荐', 'Restore picks')}</button>` : ''}
      ${pins.length ? `<button class="vault-export" data-vault-print aria-haspopup="dialog">
      ${glyph('M15 4H5v15h15V9M13 2h9v9m0-9L11 13')}${t('展柜海报', 'Showcase print')}</button>` : ''}`;
  }
  return tab === 'cups' ? `<button data-ceremony>${cupIcon()}${ceremonyTitle()} ${nextArrow}</button>` : '';
}

function vaultToolbar(state) {
  const { tab, book } = state;
  const heading = {
    case: t('陈列席位', 'On display'), medals: t('成就进度', 'Medals earned'), records: t('年度个人纪录', 'Personal records'),
    cards: t('英雄收藏卡', 'Champion cards'), cups: t('年度荣誉榜', 'Annual honors'),
  }[tab];
  const count = tab === 'medals' ? book.unlocked.length + ' / ' + book.medals.length :
    tab === 'case' ? state.pins.length + ' / ' + vaultCapacity : book[tab].length;
  return `<div class="vault-bar"><h3>${heading}<small>${count}</small></h3>
    <div class="vault-controls">${vaultFilters(state)}</div></div>`;
}

function vaultShelfItem(entry, state) {
  const { medal, award, record, level, rows, id, earned } = entry;
  const pinned = state.pins.includes(id);
  const position = vaultPlacement(state, entry);
  const caption = medal ? medalTiers()[medal.tier] + ' · ' + (earned ? t('已解锁', 'Earned') : medalProgress(medal)) :
    award ? awardResult(award.joint[position]?.winner || award.winner, award.tied) :
    record ? fmt(record.value) : vaultLevel(level) + ' · ' + count(rows.length);
  const active = id === state.selected;
  const corner = state.tab === 'case' ? pad(state.pins.indexOf(id) + 1) :
    pinned ? vaultPinMark() : earned ? '' : glyph('M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3');
  return `<button class="vault-tile" data-vault-id="${id}" aria-pressed="${active}"
      style="--stone:${vaultStones[entry.tint][0]}" ${earned ? '' : 'data-locked'}>
    <span class="vault-corner" aria-hidden="true">${corner}</span>
    <span class="vault-sculpture">${vaultArt(entry)}</span>
    <b>${entry.title}</b><small>${caption}</small></button>`;
}

function vaultGrid(state) {
  const { entries, tab } = state;
  if (!entries.length) return `<div class="vault-empty">${tab === 'case'
    ? `<button data-vault-tab="cups">${t('从奖杯中挑选', 'Choose a trophy')} ${nextArrow}</button>`
    : t('没有匹配的藏品', 'No matching honors')}</div>`;
  const openSlots = tab === 'case' ? vaultCapacity - entries.length : 0;
  return `<div class="vault-grid" data-kind="${tab}">${entries.map((e) => vaultShelfItem(e, state)).join('')}
    ${Array.from({ length: openSlots }, () => `<button class="vault-empty-slot" data-vault-tab="cups">
      ${glyph('M12 4v16M4 12h16')}${t('挑选荣誉', 'Add an honor')}</button>`).join('')}</div>`;
}

function vaultActions(entry, subject, state) {
  const { rows, hero } = subject;
  const pinned = state.pins.includes(entry.id);
  let primary;
  if (entry.award) primary = `<button data-vault-replay>${playShape}${t('回放颁奖', 'Replay award')}</button>`;
  if (entry.hero) primary = `<button data-vault-card>${memoirMark()}${t('打开收藏卡', 'Open card')}</button>`;
  const evidence = rows.length ? `<button data-vault-evidence="all">${primary ? '' : glyph('M4 4h16v16H4zM8 9h8M8 13h8')}
    ${t('查看对局', 'Matches')} · ${fmt(rows.length)}</button>` : '';
  const pick = entry.earned ? `<button data-vault-pin aria-pressed="${pinned}">${vaultPinMark()}
    ${pinned ? t('移出展柜', 'Remove') : t('放入展柜', 'Display')}</button>` : '';
  const memoir = !primary && !evidence && hero && ranks.c.some(([id]) => id === hero) ? memoirButton(hero) : '';
  return `<div class="vault-actions">${primary || ''}${evidence}${pick}${memoir}</div>`;
}

function vaultHeroLine(entry, subject, state) {
  const { hero, milestone } = subject;
  if (entry.award?.tied > 1) {
    const pos = vaultPlacement(state, entry);
    return `<div class="vault-tied"><button data-vault-joint="-1" aria-label="${t('上一位获奖者', 'Previous winner')}">${prevArrow}</button>
      ${t('并列获奖', 'Co-winner')}　${pos + 1} / ${entry.award.tied}
      <button data-vault-joint="1" aria-label="${t('下一位获奖者', 'Next winner')}">${nextArrow}</button></div>`;
  }
  if (!milestone) return '';
  const text = entry.medal ? t('达成对局', 'Milestone match') : vaultLevel(entry.level);
  return `<button class="vault-milestone" data-vault-evidence="one">
    ${hero ? image('c', hero) : ''}${text} · ${date(milestone.date)}${hero ? ' · ' + memoirName(hero) : ''} ${nextArrow}</button>`;
}

function vaultStage(entry, state) {
  if (!entry) return '';
  const subject = vaultSubject(entry, vaultPlacement(state, entry));
  const { hero, subtitle, metric, line, cue } = subject;
  const art = hero && splash(hero, null);
  const tag = entry.medal ? subtitle + ' · ' + (entry.earned ? t('已解锁', 'Earned') : t('未解锁', 'Locked')) :
    entry.hero ? vaultLevel(entry.level) + ' · ' + subtitle : subtitle;
  const name = vaultTabs()[entry.kind];
  const m = entry.medal;
  const progress = m && m.value !== null ?
    `<span class="vault-meter"><i style="width:${100 * Math.min(m.value / m.goal, 1)}%"></i></span>` : '';
  const palette = vaultStones[entry.tint];
  return `<section class="vault-stage" ${art ? coverImage(art) : ''} data-cue="${cue}" ${entry.earned ? '' : 'data-locked'}>
    <div class="vault-light" style="--stone:${palette[0]};--glaze:${palette[2]}">
      <div class="vault-scenery" aria-hidden="true">${art ? '<div class="vault-actor"></div>' : modeScenery()}</div>
      <div class="vault-object" aria-hidden="true"><div class="vault-orbit"></div>
        <div class="vault-plinth"></div>${vaultArt(entry, true)}</div>
      <div class="vault-copy">
        <div class="vault-heading"><div class="vault-kicker">${name} <i></i> ${tag}</div>
        <h2>${entry.title}</h2>
        <div class="vault-metric"><strong>${metric}</strong>${progress}</div></div>
        <p>${line}</p>${vaultHeroLine(entry, subject, state)}
        ${vaultActions(entry, subject, state)}
      </div>
      ${art && ranks.c.some(([id]) => id === hero) ? `<button class="vault-hero" data-memoir="${hero}" aria-haspopup="dialog">${memoirMark()}${memoirName(hero)}</button>` : ''}
    </div></section>`;
}

function vaultSwap(state) {
  return `<h2 id="vault-extra-title">${t('选择要替换的展品', 'Choose an honor to replace')}</h2>
    <div class="vault-choices">${state.pins.map((id, i) => {
      const current = state.book.byId.get(id);
      return `<button data-vault-swap="${i}">${vaultArt(current)}<span>${current.title}</span></button>`;
    }).join('')}</div>`;
}
