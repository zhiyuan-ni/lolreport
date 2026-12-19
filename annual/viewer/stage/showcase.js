// A separate comparison view leaves the report, its saved art and its data intact.
const showcase = $('#showcase');
const cubeMark = glyph('M12 2 3 7v10l9 5 9-5V7L12 2Zm-9 5 9 5 9-5M12 12v10M7.5 4.5l9 5');
const previewChampion = (id = 53) => ranks.c.some(([c]) => c === id) ? id : coreID;
// Models are bundled for the whole year. Only offer a rig for a pick in this mode.
function previewModel(id) {
  if (previewChampion(id) !== id) return;
  if (idleFile(id)) return id;
  if (!data.IdleLibrary && id === 53) return data.ChampionModels?.[id];
}
function canUseCover(id) {
  if (page !== 'overview' || !previewModel(id)) return false;
  const feature = modeFeature();
  return !feature?.champion || feature.champion === id;
}
function previewButton(id) {
  return id ? `<button data-preview-hero="${id}" aria-haspopup="dialog" aria-controls="showcase">${cubeMark}${t('3D 预览', '3D preview')}</button>` : '';
}

function previewFacts(id) {
  const list = games.filter((g) => g.c === id);
  const known = withStats(list, 'won');
  const wins = sum(known, 'won');
  const numbers = [[fmt(list.length), matchesLabel()]];
  if (known.length) numbers.push([rate(known), winLabel()]);
  if (kdaRatio(list) != null) numbers.push([kda(list), 'KDA']);
  const best = record('assists', list.filter((g) => g.s?.seconds >= recordMinSeconds));
  return {
    numbers,
    summary: known.length ? resultText(wins, known.length - wins) : '',
    activeDays: days(list).length,
    memory: best?.s.assists > 0 ? t(
      `${date(best.date)}，你在一场对局中送出了 ${best.s.assists} 次助攻。`,
      `On ${date(best.date)}, you recorded ${best.s.assists} assists in a single match.`,
    ) : '',
  };
}

function stagePalette() {
  const names = { dawn: t('晨曦', 'Dawn'), dusk: t('暮光', 'Dusk'), flare: t('烈焰', 'Flare'),
    gold: t('鎏金', 'Gold'), moon: t('月夜', 'Moonlight') };
  const lighting = t('舞台灯光', 'Lighting');
  return `<div class="stage-palette" role="group" aria-label="${lighting}" hidden>
    <span>${lighting}</span>${Object.entries(stageLights).map(([key, palette]) =>
      `<button type="button" data-lighting-choice="${key}" title="${names[key]}" aria-label="${names[key]}"
        style="--jewel:#${palette.rim.toString(16).padStart(6, '0')};--shade:${palette.haze}"></button>`).join('')}
    <output></output>
  </div>`;
}

function stageTurntable() {
  const label = t('拖动旋转英雄，双击复位', 'Drag to rotate. Double-click to reset');
  return `<div class="stage-turn" hidden role="slider" tabindex="0" aria-label="${label}" title="${label}"
      aria-valuemin="-180" aria-valuemax="180" aria-valuenow="0" aria-orientation="horizontal">
    <span>${glyph('M7 6 3 10l4 4m10-8 4 4-4 4M3 10a9 4 0 0 0 18 0M9 18h6')}
      ${t('拖动旋转', 'Drag to rotate')}</span></div>`;
}

// Pointer capture only applies inside the portrait, leaving vertical touch
// scrolling and the other preview controls available on narrow screens.
function connectTurntable(area, listen, rotate) {
  let drag, degrees = 0;
  function set(value) {
    const next = Math.max(-180, Math.min(180, Math.round(value)));
    rotate((next - degrees) * Math.PI / 180);
    degrees = next;
    area.setAttribute('aria-valuenow', String(degrees));
    area.setAttribute('aria-valuetext', degrees + '°');
  }
  listen(area, 'pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    area.setPointerCapture(event.pointerId);
    drag = { start: event.clientX, angle: degrees, pointer: event.pointerId };
    area.classList.add('turning');
  });
  listen(area, 'pointermove', (event) => {
    if (drag?.pointer !== event.pointerId) return;
    const move = (event.clientX - drag.start) * 360 / Math.max(1, area.clientWidth);
    set(((drag.angle - move + 180) % 360 + 360) % 360 - 180);
  });
  listen(area, 'lostpointercapture', () => {
    drag = null;
    area.classList.remove('turning');
  });
  listen(area, 'dblclick', () => set(0));
  listen(area, 'keydown', (event) => {
    const value = { ArrowLeft: degrees - 15, ArrowRight: degrees + 15, ArrowUp: degrees + 15,
      ArrowDown: degrees - 15, Home: -180, End: 180, Enter: 0 }[event.key];
    if (value === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    set(value);
  });
  return () => set(0);
}

function openShowcase(id) {
  if (!id || showcase.open) return;
  stopPlay();
  const facts = previewFacts(id);
  const embedded = previewModel(id);
  const original = typeof embedded === 'number';
  const demo = original ? t('默认皮肤 · 游戏待机', 'Base skin · Game idle') :
    embedded ? t('布里茨 · 默认皮肤', 'Blitzcrank · Base skin') : t('示例模型 · 机械鸮', 'Demo model · Clockwork owl');
  const own = t('本地模型', 'Local model');
  const illustration = t('英雄原画', 'Champion art');
  const back = t('返回报告', 'Back to report');
  const historyLabel = t('查看对局', 'View matches');
  const importText = t('载入 GLB', 'Open GLB');
  const help = t('选择内含全部纹理的本地 GLB 2.0 文件。仅本次预览使用。',
    'Choose a local GLB 2.0 with embedded textures. It stays in this preview.');
  const subject = label('c', id);
  const dates = t(`${facts.activeDays} 个活跃日`, `${facts.activeDays} active ${facts.activeDays === 1 ? 'day' : 'days'}`);
  showcase.innerHTML = `<div class="stage-shell" ${coverImage(splash(id))}>
    <div class="stage-art" aria-hidden="true"><canvas></canvas></div>
    ${original ? stageTurntable() : ''}
    <div class="stage-top">
      <div class="stage-brand"><img alt="" src="${$('.top .brand img').src}">LOLReport</div>
      ${original ? `<div class="stage-select stage-lenses" hidden role="group" aria-label="${t('镜头', 'Camera')}">
        <button data-lens="full" aria-pressed="true">${t('全身', 'Full body')}</button>
        <button data-lens="close" aria-pressed="false">${t('特写', 'Close-up')}</button>
        <button data-lens="orbit" aria-pressed="false">${t('环绕', 'Orbit')}</button>
      </div>` : ''}
      <button data-stage-close aria-label="${back}" autofocus>${glyph('M18 6 6 18M6 6l12 12')}<span>${back}</span></button>
    </div>
    <div class="stage-content">
      <div class="year-kicker">${data.Year} &nbsp;/&nbsp; ${modeName()}<span>/ &nbsp;${t('英雄回顾', 'Champion recap')}</span></div>
      <h2 id="showcase-name">${subject}</h2>
      <p class="stage-result">${[facts.summary, dates].filter(Boolean).join(' &nbsp;·&nbsp; ')}</p>
      <dl>${facts.numbers.map(([n, tag]) => `<div><dt>${tag}</dt><dd>${n}</dd></div>`).join('')}</dl>
      ${facts.memory ? `<p class="stage-memory">${facts.memory}</p>` : ''}
      ${original ? stagePalette() : ''}
      <div class="stage-actions">
        ${!popup.open && canUseCover(id) && (!original || +main.querySelector('.year-pick')?.dataset.id !== id) ? `<button data-stage-cover>${t('用作封面', 'Use as cover')} ${nextArrow}</button>` : ''}
        <button data-stage-history>${historyLabel} ${nextArrow}</button>
      </div>
    </div>
    <div class="stage-controls">
      <div class="stage-select" role="group" aria-label="${t('选择背景', 'Select background')}">
        <button data-stage-choice="3d">${cubeMark} 3D</button>
        <button data-stage-choice="art">${t('原画', 'Artwork')}</button>
      </div>
      <div class="stage-model">
        <button data-stage-play></button><span class="stage-caption" aria-live="polite"></span>
        ${original ? `<div class="stage-select stage-clips" hidden role="group" aria-label="${t('英雄动作', 'Champion animation')}">
          <button data-clip-choice="idle">${t('待机', 'Idle')}</button>
          <button data-clip-choice="spell">${t('施法', 'Cast')}</button>
          <button data-clip-choice="dance">${t('跳舞', 'Dance')}</button>
        </div>` : ''}
        <button data-stage-reset hidden>${embedded ? t('恢复默认', 'Reset') : t('恢复示例', 'Use demo')}</button>
      </div>
      <input type="file" accept=".glb,model/gltf-binary" hidden>
      <button data-stage-import title="${help}" aria-label="${importText}. ${help}">${glyph('M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5')}${importText}</button>
    </div>
    <p class="stage-notice" role="status"></p>
  </div>`;
  const find = (selector) => showcase.querySelector(selector);
  const shell = find('.stage-shell');
  const canvas = find('canvas');
  const play = find('[data-stage-play]');
  const input = find('input');
  const pick = find('[data-stage-import]');
  const reset = find('[data-stage-reset]');
  const cover = find('[data-stage-cover]');
  const notice = find('.stage-notice');
  const choices = [...showcase.querySelectorAll('[data-stage-choice]')];
  const clips = [...showcase.querySelectorAll('[data-clip-choice]')];
  const lenses = [...showcase.querySelectorAll('[data-lens]')];
  const colors = [...showcase.querySelectorAll('[data-lighting-choice]')];
  const turntable = find('.stage-turn');
  function light(key) {
    if (!original || !stage) return;
    stage.design(key, { clock: key === 'moon' });
    shell.style.setProperty('--stage-haze', stageLights[key].haze);
    for (const button of colors) {
      const current = key === button.dataset.lightingChoice;
      button.setAttribute('aria-pressed', String(current));
      if (current) find('.stage-palette output').textContent = button.title;
    }
  }
  function markClip(action) {
    for (const b of clips) b.setAttribute('aria-pressed', String(b.dataset.clipChoice === action));
  }
  let stage, loaded = false, art = false, playing = motionEnabled(), pending = !!embedded;
  const controls = new AbortController();
  const listen = (target, key, handler) => target.addEventListener(key, handler, { signal: controls.signal });
  function sync() {
    shell.classList.toggle('still-art', art);
    choices.forEach((b) => b.setAttribute('aria-pressed', String(art === (b.dataset.stageChoice === 'art'))));
    choices[0].disabled = !stage;
    pick.disabled = !stage || pending || input.disabled;
    reset.hidden = !loaded || art || input.disabled;
    if (cover) cover.hidden = loaded || art || pending || !stage || input.disabled;
    play.hidden = art;
    play.title = playing ? t('暂停背景', 'Pause background') : t('播放背景', 'Play background');
    play.setAttribute('aria-label', play.title);
    play.innerHTML = playing ? pauseShape : playShape;
    shell.dataset.model = art ? 'art' : loaded ? 'local' : pending ? 'loading' : original ? 'champion' : embedded ? 'blitzcrank' : 'owl';
    find('.stage-caption').textContent = art ? illustration : loaded ? own : pending ? t('加载模型…', 'Loading model…') : demo;
    if (original) {
      const available = !art && !loaded && !pending && !!stage;
      find('.stage-clips').hidden = !available || !(stage.has('spell') || stage.has('dance'));
      find('.stage-lenses').hidden = !available;
      find('.stage-palette').hidden = !available;
      turntable.hidden = !available;
      find('.stage-caption').hidden = !!available;
      for (const b of clips) b.disabled = input.disabled || !stage?.has(b.dataset.clipChoice);
    }
    stage?.setState(playing, !art);
  }
  function failed() {
    stage?.dispose();
    stage = null;
    art = true;
    notice.textContent = t('当前无法使用 WebGL 2，已显示原画。', 'WebGL 2 unavailable. Showing champion art.');
    sync();
  }
  function cleanup() {
    clearCues();
    controls.abort();
    stage?.dispose();
    shell.remove();
  }
  listen(showcase, 'close', cleanup);
  if (cover) listen(cover, 'click', () => {
    liveChampion = id;
    showcase.close();
    render(false);
    window.scrollTo(0, 0);
    main.querySelector('[data-restore-cover]').focus({ preventScroll: true });
  });
  listen(find('[data-stage-close]'), 'click', () => showcase.close());
  listen(find('[data-stage-history]'), 'click', () => {
    showcase.close();
    if (!popup.open) detail('c', id);
  });
  listen(play, 'click', () => { playing = !playing; sync(); });
  const center = turntable && connectTurntable(turntable, listen, (angle) => stage?.turnBy(angle));
  for (const b of colors) listen(b, 'click', () => light(b.dataset.lightingChoice));
  for (const b of lenses) listen(b, 'click', () => {
    center?.();
    stage.lens(b.dataset.lens);
    for (const item of lenses) item.setAttribute('aria-pressed', String(item === b));
    if (b.dataset.lens === 'orbit') playing = true;
    sync();
  });
  for (const b of clips) listen(b, 'click', () => {
    stage.cue(b.dataset.clipChoice);
    playing = true;
    sync();
  });
  for (const b of choices) listen(b, 'click', () => {
    art = b.dataset.stageChoice === 'art';
    if (stage) notice.textContent = '';
    sync();
  });
  listen(reset, 'click', () => {
    stage.reset();
    loaded = false;
    notice.textContent = '';
    sync();
  });
  listen(pick, 'click', () => input.click());
  listen(input, 'change', async () => {
    const file = input.files[0];
    if (!file || !stage) return;
    input.value = '';
    notice.textContent = t('正在读取本地模型…', 'Reading local model…');
    const owner = stage;
    pick.setAttribute('aria-busy', 'true');
    input.disabled = true;
    sync();
    try {
      await owner.load(file);
      if (controls.signal.aborted || stage !== owner) return;
      loaded = true;
      art = false;
      notice.textContent = '';
    } catch {
      if (stage === owner) notice.textContent = t('无法载入。请选择内嵌贴图的未压缩 GLB 2.0 文件。',
        'Could not load this file. Choose an uncompressed GLB 2.0 with embedded textures.');
    } finally {
      input.disabled = false;
      pick.removeAttribute('aria-busy');
      if (!controls.signal.aborted && stage === owner) sync();
    }
  });
  listen(shell, 'pointermove', (event) => {
    if (!playing || art || event.pointerType === 'touch' || turntable?.classList.contains('turning')) return;
    stage?.point(2 * event.clientX / innerWidth - 1, 2 * event.clientY / innerHeight - 1);
  });
  listen(shell, 'pointerleave', () => stage?.point(0, 0));
  if (motionMedia) listen(motionMedia, 'change', () => {
    if (!motionChoice) { playing = motionEnabled(); sync(); }
  });
  showcase.showModal();
  showcase.scrollTop = 0;
  try {
    stage = createStage(canvas, failed, embedded, markClip, () => soundCue('impact'));
    if (!stage) return failed();
    light(stageLightFor('lobby', view.Key, false));
    sync();
    if (embedded) stage.prepare().then(() => {
      if (controls.signal.aborted || !stage) return;
      pending = false;
      sync();
    }).catch(() => {
      if (!controls.signal.aborted && stage) {
        failed();
        notice.textContent = t('模型加载失败，已显示原画。', 'Model unavailable. Showing champion art.');
      }
    });
  } catch {
    failed();
  }
}

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-preview-hero]');
  if (trigger) openShowcase(+trigger.dataset.previewHero);
});

// The cover is opt-in and lasts only in the open report. Keep its static art
// underneath until the first rendered frame is ready.
let stopCover;
function unmountCoverStage() {
  stopCover?.();
  stopCover = null;
}
function mountCoverStage(id) {
  const root = main.querySelector('.year-cover');
  const embedded = previewModel(id);
  if (!root || !embedded) return;
  const canvas = document.createElement('canvas');
  root.querySelector('.year-backdrop').appendChild(canvas);
  let stage, inView = true;
  const sync = () => stage?.setState(motionEnabled() && inView && !document.querySelector('dialog[open]'), true);
  const observe = new MutationObserver(sync);
  observe.observe(document.documentElement, { attributeFilter: ['data-motion'] });
  for (const dialog of document.querySelectorAll('dialog')) observe.observe(dialog, { attributeFilter: ['open'] });
  const viewport = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
  viewport.observe(root);
  function point(event) {
    if (event.pointerType === 'touch' || !motionEnabled()) return;
    const box = root.getBoundingClientRect();
    stage?.point((event.clientX - box.left) / box.width * 2 - 1, (event.clientY - box.top) / box.height * 2 - 1);
  }
  root.addEventListener('pointermove', point);
  const dispose = () => {
    viewport.disconnect();
    observe.disconnect();
    root.removeEventListener('pointermove', point);
    stage?.dispose();
    canvas.remove();
    root.removeAttribute('data-live');
  };
  stopCover = dispose;
  try {
    stage = createStage(canvas, dispose, embedded);
    if (!stage) return dispose();
    sync();
    stage.prepare().then(() => {
      if (canvas.isConnected) root.dataset.live = String(id);
    }).catch(dispose);
  } catch {
    dispose();
  }
}
