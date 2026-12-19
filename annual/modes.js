'use strict';
// One page load shows one view, either every mode together or a single mode.
// Switching reloads the page, so every script below can derive its constants once.
const data = JSON.parse(document.getElementById('data').textContent);
const pageOptions = typeof location === 'undefined' ? new Map() : new URLSearchParams(location.hash.slice(1));
// Snapshots without mode data contain only ARAM Mayhem.
const modeList = data.Modes || [
  { Key: 'mayhem', Label: 'Mayhem', Names: ['ARAM Mayhem', '海克斯大乱斗'], Short: ['Mayhem', '海斗'] },
];
const combinedNames = data.Edition && modeList.length > 1
  ? [modeList.length + ' modes', modeList.length + ' 种模式']
  : ['All modes', '全部模式'];
const everyMode = { Key: 'all', Label: '', Names: combinedNames, Short: ['League', '英雄联盟'] };
const view =
  modeList.length === 1 ? modeList[0] : modeList.find((m) => m.Key === (pageOptions.get('mode') || data.StartMode)) || everyMode;
const combined = view === everyMode;
const queueOf = (g) => data.Queues?.[g.q] || { Mode: 'mayhem', Pace: 'mayhem', Names: modeList[0].Names };
const games = combined ? data.Games : data.Games.filter((g) => queueOf(g).Mode === view.Key);
if (!combined && data.Modes) Object.assign(data, { Rankings: view.Rankings, Builds: view.Builds });

const inMayhem = (g) => queueOf(g).Mode === 'mayhem';
const mayhemGames = games.filter(inMayhem);
const hasAugments = games.some((g) => g.a.length > 0);
const onAbyss = view.Key === 'mayhem' || view.Key === 'aram';
const severalQueues = new Set(games.map((g) => g.q)).size > 1;

const modeName = (m = view) => t(m.Names[1], m.Names[0]);
// Chinese copy reads "三场海斗" in one mode and "三场对局" across modes.
const ownGames = () => (combined ? '' : view.Short[1]);
const gameNoun = () => ownGames() || '对局';
const gamesEnglish = () => (view.Label ? view.Label + ' games' : 'games');
const modeKicker = () => view.Names[0].toUpperCase();
const queueLabel = (g) => (severalQueues ? escapeText(t(queueOf(g).Names[1], queueOf(g).Names[0])) : '');
const posterSuffix = () => (modeList.length > 1 ? '-' + view.Key : '');

function modeShareText(n, total) {
  if (n > 0 && n * 1000 < total) return '<0.1%';
  if (n < total && (total - n) * 1000 < total) return '>99.9%';
  return pct(n, total);
}

const modeShare = (n, total) => escapeText(modeShareText(n, total));

function viewOptions() {
  const options = new URLSearchParams({ mode: view.Key, lang, page });
  if (storyEdition === 'full' || data.Edition) options.set('edition', storyEdition);
  if (hiddenNames) options.set('masked', '1');
  if (motionChoice) options.set('motion', motionChoice);
  return options;
}
function switchMode(key) {
  // Save the current section for Back, including changes made since the last reload.
  const options = viewOptions();
  if (analysisPanel.open) options.set('analysis', analysisState.tab);
  if (vault.open) options.set('vault', vaultState.tab);
  history.replaceState(null, '', '#' + options);
  options.set('mode', key);
  location.hash = options.toString();
}
globalThis.addEventListener?.('hashchange', () => location.reload());

const modeRows = () => [
  { m: everyMode, list: data.Games },
  ...modeList.map((m) => ({ m, list: data.Games.filter((g) => queueOf(g).Mode === m.Key) })),
];
function modeButtons(rows) {
  const most = Math.max(...rows.map((r) => r.list.length));
  return `<div class="mode-list">${rows
    .map(({ m, list }) => {
      const current = m === view;
      return `<button data-mode="${m.Key}" style="--swatch:${themeFor(m.Key).accent}" ${current ? 'aria-current="true"' : ''}><span><b>${modeName(m)}</b><small>${count(list.length)}${rateLine(list)}</small></span><i style="width:${(100 * list.length) / most}%"></i></button>`;
    })
    .join('')}</div>`;
}
const modeControl = () =>
  modeList.length > 1
    ? `<button class="mode-switch" data-modes aria-haspopup="dialog" aria-controls="guide" aria-label="${t('切换模式', 'Switch mode')} · ${modeName()}">${glyph('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z')}<span>${modeName()}</span></button>`
    : '';
function openModes() {
  showGuide(
    t('选择模式', 'Choose a mode'),
    '',
    modeButtons(modeRows()),
    'modes',
  );
}
// The ring and its legend use the same groups, including the tail of long lists.
function modeDistribution(rows) {
  const total = rows.reduce((sum, row) => sum + row.list.length, 0);
  if (!total) return '';
  const groups = rows.length > 6
    ? [...rows.slice(0, 5), { list: rows.slice(5).flatMap((row) => row.list) }]
    : rows;
  let start = 0;
  const arcs = [], legend = [];
  for (const { m, list } of groups) {
    const color = m ? themeFor(m.Key).accent : '#c1c8d6';
    const share = (100 * list.length) / total;
    arcs.push(`<circle cx="60" cy="60" r="51" pathLength="100" stroke="${color}"
      stroke-dasharray="${share} 100" stroke-dashoffset="${-start}"/>`);
    start += share;
    const action = m ? `data-mode="${m.Key}"` : 'data-modes';
    const name = m ? modeName(m) : t('其余模式', 'Remaining modes');
    legend.push(`<button ${action} style="--swatch:${color}">
      <span><b>${name}</b><small>${count(list.length)}${rateLine(list)}</small></span>
      <strong>${modeShare(list.length, total)}</strong></button>`);
  }
  return `<div class="mode-distribution">
    <div class="mode-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke-width="10">${arcs.join('')}</svg>
      <b>${fmt(total)}</b><small>${t('对局', 'Matches')}</small>
    </div>
    <div class="mode-legend">${legend.join('')}</div>
  </div>`;
}
function addModeChapter(add) {
  if (!combined) return;
  const rows = modeRows().slice(1).sort((a, b) => b.list.length - a.list.length);
  add(
    'modes',
    'Shyvana',
    'ranking',
    t('模式版图', 'Game modes'),
    t('你都在哪里开战？', 'Where you played'),
    line(modeShareLine(rows)),
    modeDistribution(rows) +
      (rows.length > 6
        ? `<button class="text-action" data-modes>${data.Edition ? modeName(everyMode) : t('全部模式', 'All modes')+' · '+rows.length} →</button>`
        : ''),
  );
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-modes')) openModes();
  if (b.dataset.mode === view.Key) guide.close();
  else if (b.dataset.mode) switchMode(b.dataset.mode);
});
