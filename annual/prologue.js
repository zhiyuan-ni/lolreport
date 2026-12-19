// The opening belongs to this tab, never to the exported data or story deck.
const prologue = $('#prologue');
const prologueKey =
  'AramReport.intro.' + data.Year + '.' + data.Games.length + (data.Anonymous ? '.copy' : '');
function shouldOpenPrologue() {
  if (page !== 'overview' || pageOptions.has('mode') || pageOptions.has('page') || pageOptions.has('soundtrack') || pageOptions.has('vault') || pageOptions.has('compare') || !motionEnabled())
    return false;
  try {
    return sessionStorage.getItem(prologueKey) !== 'seen';
  } catch {
    return globalThis.performance?.getEntriesByType?.('navigation')[0]?.type !== 'reload';
  }
}

function prologueCopy() {
  const title = styleProfile().name;
  const stats = [
    [games.length, t('记录对局', 'Games recorded')],
    [active.length, t('活跃天数', 'Active days')],
    [ranks.c.length, t('使用英雄', 'Champions')],
  ];
  return `<div class="opening-copy">
    <div class="opening-caption">${modeOverture()} <i></i> ${modeName()}</div>
    <h2 id="prologue-title"><span class="opening-year">${data.Year}</span><span class="opening-title">${title}</span></h2>
    <dl>${stats.map(([value, name]) => `<div><dt>${name}</dt><dd>${fmt(value)}</dd></div>`).join('')}</dl>
  </div>`;
}

function pausePrologue(paused) {
  prologue.classList.toggle('paused', paused);
  const control = prologue.querySelector('[data-pause-intro]');
  const action = paused ? t('继续播放', 'Resume intro') : t('暂停播放', 'Pause intro');
  control.innerHTML = paused ? playShape : pauseShape;
  control.setAttribute('aria-label', action);
  control.title = action;
}

function openPrologue(automatic = false) {
  if (prologue.open || page !== 'overview') return;
  const animate = motionEnabled();
  const exit = animate ? t('跳过开场', 'Skip intro') : t('进入报告', 'View report');
  prologue.className = animate ? 'playing' : '';
  prologue.classList.toggle('initial', automatic);
  prologue.innerHTML = `<div class="opening-art" aria-hidden="true"></div>
    ${prologueCopy()}
    <div class="opening-bar">
      <b>${glyph(medalPaths.star)}LOLReport</b>
      ${audioControl()}
      <button data-exit-intro autofocus>${exit} ${nextArrow}</button>
    </div>
    ${
      animate
        ? `<div class="opening-timeline">
      <button data-pause-intro></button>
      <div class="opening-track" aria-hidden="true"><i></i></div>
    </div>`
        : ''
    }`;
  prologue.querySelector('.opening-art').append($('#horizon-template').content.cloneNode(true));
  prologue.querySelector('.opening-art').insertAdjacentHTML('beforeend', modeScenery());
  if (animate) {
    pausePrologue(false);
    prologue.classList.toggle('background', document.hidden);
    rollValue(prologue.querySelector('.opening-year'), 220, true);
    let next = 3210;
    for (const value of prologue.querySelectorAll('dd')) next = rollValue(value, next);
    prologue.style.setProperty('--running-time', Math.max(7600, next + 2600) + 'ms');
  }
  prologue.showModal();
  if (automatic) {
    try {
      sessionStorage.setItem(prologueKey, 'seen');
    } catch {
      // Direct navigation and mode changes bypass the intro even without storage.
    }
  } else if (animate) soundCue('opening');
  prologue.addEventListener(
    'close',
    () => {
      if (prologue.open) return;
      prologue.replaceChildren();
      clearCues();
      if (automatic && page === 'overview') revealMotion(main);
    },
    { once: true },
  );
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-prologue]')) openPrologue();
});
prologue.addEventListener('click', (event) => {
  if (event.target.closest('[data-exit-intro]')) prologue.close();
  if (event.target.closest('[data-pause-intro]')) pausePrologue(!prologue.classList.contains('paused'));
});
prologue.addEventListener('animationend', (event) => {
  if (event.animationName === 'intro-progress' && prologue.open) prologue.close();
});
document.addEventListener('visibilitychange', () => {
  if (prologue.open) prologue.classList.toggle('background', document.hidden);
});
motionMedia?.addEventListener('change', () => {
  if (prologue.open && !motionEnabled()) prologue.close();
});
