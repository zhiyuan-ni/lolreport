const vault = $('#vault');
const vaultExtra = $('#vault-extra');
let vaultState, vaultLocal;

// The app window supplies an opaque name because the report URL expires on
// close. Standalone files still have a separate cabinet per file, year and view.
function vaultStorageKey() {
  const scope = inReportWindow() ? window.name : location.pathname;
  return ['AramReport.showcase.1', scope, data.Year, view.Key].join('|');
}
function vaultRead(book) {
  let saved = vaultLocal;
  if (!data.Anonymous && !saved) {
    try { saved = JSON.parse(localStorage.getItem(vaultStorageKey())); } catch {}
  }
  const pins = vaultSelection(book, saved?.pins);
  const winners = new Map();
  for (const id of pins) {
    const position = saved?.winners?.[id];
    const total = book.byId.get(id).award?.tied;
    if (Number.isInteger(position) && position > 0 && position < total) winners.set(id, position);
  }
  return { pins, winners };
}
function vaultSave() {
  const pins = [...vaultState.pins];
  const winners = Object.fromEntries([...vaultState.winners].filter(([id]) => pins.includes(id)));
  vaultLocal = { pins, winners };
  if (!data.Anonymous) {
    try { localStorage.setItem(vaultStorageKey(), JSON.stringify(vaultLocal)); } catch {}
  }
}
function vaultActive() {
  return vaultState.book.byId.get(vaultState.selected);
}

function vaultExhibit(entry, animate = true) {
  // Replace the direct child so the shared stage observer can transfer the
  // canvas even if the previous exhibit used the same champion.
  const slot = document.createElement('div');
  slot.className = 'vault-slot';
  slot.setAttribute('aria-live', 'polite');
  slot.innerHTML = vaultStage(entry, vaultState);
  vault.querySelector('.vault-slot').replaceWith(slot);
  if (!entry || !animate) return;
  if (motionEnabled()) {
    const number = slot.querySelector('.vault-metric strong');
    const leading = number?.textContent.match(/^[\d,]+(?=\s|$)/)?.[0];
    if (leading) {
      number.firstChild.splitText(leading.length);
      rollValue(number, 100);
    }
  }
  if (entry.earned) soundCue('medal');
}

function vaultRefresh(keepSelection, animate) {
  const state = vaultState;
  state.entries = vaultEntries(state);
  if (!keepSelection || !state.entries.some((entry) => entry.id === state.selected))
    state.selected = state.entries[0]?.id;
  vault.querySelector('.vault-shelves').innerHTML = vaultGrid(state);
  vaultExhibit(vaultActive(), animate);
}

function renderVault(focus, keepSelection = false) {
  const state = vaultState;
  const scroll = keepSelection && vault.querySelector('.vault-shelves')?.scrollTop;
  vault.innerHTML = vaultHeader(state) + `<div class="vault-slot"></div>
    <div class="vault-library">${vaultToolbar(state)}<div class="vault-shelves"></div></div>`;
  vaultRefresh(keepSelection, !keepSelection);
  if (!vault.open) vault.showModal();
  if (scroll) vault.querySelector('.vault-shelves').scrollTop = scroll;
  else vault.scrollTop = 0;
  const target = focus && vault.querySelector(focus);
  (target || vault.querySelector('.analysis-tabs [aria-pressed=true]')).focus({ preventScroll: true });
}

function vaultTab(key) {
  const state = vaultState;
  state.tab = Object.hasOwn(vaultTabs(), key) && (key === 'case' || state.book[key].length) ? key : 'case';
  state.filter = 'all';
  state.search = '';
  renderVault();
}

function openVault(tab) {
  stopPlay();
  if (guide.open) guide.close();
  if (ceremony.open) ceremony.close();
  if (!vault.open) {
    const book = vaultCollection();
    vaultState = { book, ...vaultRead(book) };
  }
  vaultTab(tab);
}

function vaultChoose(id, keyboard = false) {
  const entry = vaultState.entries.find((candidate) => candidate.id === id);
  if (!entry) return;
  if (id !== vaultState.selected) {
    vaultState.selected = id;
    for (const tile of vault.querySelectorAll('[data-vault-id]'))
      tile.setAttribute('aria-pressed', String(tile.dataset.vaultId === id));
    vaultExhibit(entry);
  }
  const active = vault.querySelector('[data-vault-id][aria-pressed=true]');
  if (keyboard) {
    active.focus({ preventScroll: true });
    active.scrollIntoView({ block: 'nearest' });
  } else vault.scrollTop = 0;
}

function vaultOverlay(body) {
  vaultExtra.innerHTML = `<button data-vault-dismiss aria-label="${t('关闭', 'Close')}">${vaultCloseMark()}</button>${body}`;
  vaultExtra.showModal();
  vaultExtra.scrollTop = 0;
}

function vaultPin(slot) {
  const state = vaultState, entry = vaultActive();
  if (!entry?.earned) return;
  const index = state.pins.indexOf(entry.id);
  if (index >= 0) state.pins.splice(index, 1);
  else if (state.pins.length < vaultCapacity) state.pins.push(entry.id);
  else if (Number.isInteger(slot) && slot >= 0 && slot < vaultCapacity) state.pins[slot] = entry.id;
  else return vaultOverlay(vaultSwap(state));
  vaultSave();
  renderVault('[data-vault-pin]', true);
}

function vaultEvidence(single) {
  const entry = vaultActive();
  const subject = vaultSubject(entry, vaultPlacement(vaultState, entry));
  const rows = single ? [subject.milestone] : subject.rows;
  if (!rows[0]) return;
  const title = entry.award ? entry.title + ' · ' + subject.subtitle : entry.title;
  detail('history', null, rows, title, (g) => subject.stat && g.s ? factStats(g, subject.stat) : '');
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('[data-vault]');
  if (link) openVault(link.dataset.vault);
});
vault.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.vaultClose !== undefined) return vault.close();
  if (d.vaultTab) return vaultTab(d.vaultTab);
  if (d.vaultId) return vaultChoose(d.vaultId);
  if (d.vaultReset !== undefined) {
    vaultState.pins = [...vaultState.book.picks];
    vaultState.winners.clear();
    vaultSave();
    return renderVault();
  }
  const item = vaultActive();
  if (!item) return;
  if (d.vaultPin !== undefined) return vaultPin();
  if (d.vaultEvidence) return vaultEvidence(d.vaultEvidence === 'one');
  if (d.vaultCard !== undefined) return showMemoir(item.hero, 'card');
  if (d.vaultPrint !== undefined) return openVaultPrint(vaultState);
  const position = vaultPlacement(vaultState, item);
  if (d.vaultReplay !== undefined) return openCeremony(item.index, position);
  if (d.vaultJoint) {
    const total = item.award.tied;
    const next = (position + Number(d.vaultJoint) + total) % total;
    if (next) vaultState.winners.set(item.id, next);
    else vaultState.winners.delete(item.id);
    if (vaultState.pins.includes(item.id)) vaultSave();
    renderVault(`[data-vault-joint="${d.vaultJoint}"]`, true);
  }
});
vault.addEventListener('change', (event) => {
  if (!event.target.matches('[data-vault-filter]')) return;
  vaultState.filter = event.target.value;
  vaultRefresh(false, false);
  vault.querySelector('.vault-shelves').scrollTop = 0;
});
vault.addEventListener('input', (event) => {
  if (!event.target.matches('[data-vault-search]')) return;
  vaultState.search = event.target.value;
  vaultRefresh(false, false);
  vault.querySelector('.vault-shelves').scrollTop = 0;
});
vault.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey || event.target.matches('input,select')) return;
  const entries = vaultState.entries;
  if (!entries.length) return;
  const index = entries.findIndex((e) => e.id === vaultState.selected);
  const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: entries.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  if (entries[next]) vaultChoose(entries[next].id, true);
});
vaultExtra.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { vaultDismiss, vaultSwap: slot } = button.dataset;
  if (vaultDismiss !== undefined) return vaultExtra.close();
  if (slot !== undefined) {
    vaultExtra.close();
    vaultPin(Number(slot));
  }
});
vaultExtra.addEventListener('close', () => { if (!vaultExtra.open) vaultExtra.replaceChildren(); });
vault.addEventListener('close', () => {
  if (vault.open) return;
  vaultState = null;
  vault.replaceChildren();
  if (new URLSearchParams(location.hash.slice(1)).has('vault')) history.replaceState(null, '', '#' + viewOptions());
});
