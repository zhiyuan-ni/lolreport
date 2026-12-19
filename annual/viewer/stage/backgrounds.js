// Resolve the same key used by the illustration, including the alternate Jayce art.
const rigIDs = new Map(Object.entries(data.ChampionArt || {}).map(([id, name]) => [name, Number(id)]));
function sceneChampion(art) {
  if (art === 'opening') return coreID;
  if (art === 'Jayce_2') return 126;
  if (/^c\d+$/.test(art)) return Number(art.slice(1));
  return rigIDs.get(art);
}

function idleFile(id) {
  if (data.Anonymous) return;
  const name = data.IdleLibrary?.Files?.[id];
  if (name?.startsWith(id + '-') && /^\d+-[a-f0-9]+-[a-f0-9]+(?:-[a-f0-9]{8})?\.html$/.test(name)) return name;
}

// A file:// document cannot fetch adjacent GLBs. Isolate the local data page
// in an opaque sandbox and accept a reply only from that exact window.
const recentRigs = new Map();
let warming;
function cancelWarmup(keep) {
  if (!warming || warming.id === keep) return;
  clearTimeout(warming.timer);
  warming.controller.abort();
  warming = null;
}

// Warm just the next GLB, never its effects, textures or a second WebGL
// context. A foreground read can adopt the same pending local frame.
function warmNext(id) {
  cancelWarmup(id);
  if (!idleFile(id) || warming || recentRigs.has(id) || document.hidden ||
      navigator.connection?.saveData || (location.protocol !== 'file:' && !inReportWindow())) return;
  const job = warming = { id, controller: new AbortController() };
  job.timer = setTimeout(() => {
    if (document.hidden) return cancelWarmup();
    job.promise = loadRig(id, job.controller.signal);
    job.promise.catch(() => {}).finally(() => { if (warming === job) warming = null; });
  }, 180);
}
async function readIdle(id, signal) {
  if (!idleFile(id) || signal.aborted) throw new Error('Missing local asset');
  if (recentRigs.has(id)) {
    const blob = recentRigs.get(id);
    recentRigs.delete(id);
    recentRigs.set(id, blob);
    return blob;
  }
  if (warming?.id === id && warming.promise) {
    const job = warming;
    warming = null;
    const abort = () => job.controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    try { return await job.promise; }
    catch (error) {
      if (signal.aborted) throw error;
      return loadRig(id, signal);
    }
    finally { signal.removeEventListener('abort', abort); }
  }
  cancelWarmup();
  return loadRig(id, signal);
}
async function loadRig(id, signal) {
  const raw = await readStagePage(data.IdleLibrary?.Base, idleFile(id), signal);
  if (signal.aborted || !raw.startsWith('Z2xURg')) throw new Error('Invalid local model');
  const blob = modelBlob(raw);
  recentRigs.set(id, blob);
  if (recentRigs.size > 3) recentRigs.delete(recentRigs.keys().next().value);
  return blob;
}

function readStagePage(base, file, signal, timeout = 4200) {
  // The app window serves only inert packets from this report's local index.
  if (!data.Anonymous && base && file && inReportWindow()) {
    return fetch('stage/' + file, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
      credentials: 'omit', mode: 'same-origin', redirect: 'error',
    }).then(response => {
      if (!response.ok) throw new Error('Local asset unavailable');
      return response.text();
    });
  }
  return new Promise((resolve, reject) => {
    if (data.Anonymous || !base || !file || location.protocol !== 'file:' || signal.aborted)
      return reject(new Error('Missing local asset'));
    const url = new URL(base + file, location.href);
    if (url.protocol !== 'file:' || url.host !== location.host) return reject(new Error('Invalid model path'));
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.title = 'Local champion asset';
    const timer = setTimeout(fail, timeout);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', fail);
      window.removeEventListener('message', receive);
      frame.remove();
    }
    function fail() {
      done();
      reject(new Error('Local asset unavailable'));
    }
    function receive(event) {
      if (event.source !== frame.contentWindow || event.origin !== 'null') return;
      if (typeof event.data !== 'string') return fail();
      done();
      resolve(event.data);
    }
    window.addEventListener('message', receive);
    signal.addEventListener('abort', fail, { once: true });
    frame.onerror = fail;
    frame.src = url.href;
    document.body.appendChild(frame);
  });
}

let useRigs = true;
try { useRigs = localStorage.getItem('AramReport.3d') !== 'off'; } catch {}
function modelControl() {
  if (!data.IdleLibrary) return '';
  const label = t('3D 背景', '3D backgrounds');
  return `<button data-rigs aria-pressed="${useRigs}" aria-label="${label}" title="${label}">${cubeMark}</button>`;
}

function replayCastButton() {
  const label = t('重播施法动作', 'Replay cast');
  return `<button class="round" data-replay-cast hidden aria-label="${label}" title="${label}">${glyph('M3 10a9 9 0 1 1 1.4 7M3 4v6h6M14 7l-4 6h4l-3 5')}</button>`;
}

function followChampions() {
  if (!data.IdleLibrary || data.Anonymous) return;
  const dialogs = [];
  const performed = new WeakSet();
  let canvas, stage, root, host, pending, selected, active, generation = 0, visible = true, disabled = false;
  captureActor = () => {
    if (!active || !visible || root !== story || !canvas?.isConnected) return;
    try {
      const still = stage.still();
      if (!still) return;
      const style = getComputedStyle(canvas);
      for (const key of ['left', 'top', 'width', 'height', 'maskImage']) still.style[key] = style[key];
      return still;
    } catch { return; }
  };
  function play() {
    stage?.setState(motionEnabled() && visible && active, !!active);
  }
  const viewport = new IntersectionObserver((entries) => {
    const last = entries.at(-1);
    if (last.target !== canvas) return;
    visible = last.isIntersecting;
    play();
  });
  // Offset coordinates stay stable during entrance transforms. The portrait
  // must clear the chart or scorecard even after a font or language change.
  function frameAboveCard() {
    if (root !== story || !canvas?.isConnected || !host) return;
    const top = (element) => {
      let y = 0;
      for (let el = element; el && el !== story; el = el.offsetParent) y += el.offsetTop;
      return y;
    };
    const bar = root.querySelector('.storybar');
    const start = top(bar) + bar.offsetHeight;
    const narrow = matchMedia('(max-width: 860px), (max-aspect-ratio: 10/11)').matches;
    const panel = root.matches('.layout-number,.layout-timeline,.layout-record:has(.gamecard)');
    const full = root.matches('.opening,.layout-hero');
    const stop = root.querySelector(narrow || (!full && !panel) ? '.kicker' : full ? '.story-actions' : '.story-detail');
    if (!stop) return;
    // The top and lower bounds do not depend on the canvas size. Animations
    // transform the page visually but never enter the layout measurements.
    const inset = Math.max(0, start - (narrow ? 3 : 6));
    const space = Math.max(1, top(stop) - inset - (narrow ? 1 : 4));
    host.style.setProperty('--stage-top', inset + 'px');
    host.style.setProperty('--headroom', space + 'px');
  }
  const framing = new ResizeObserver(frameAboveCard);
  function detach() {
    framing.disconnect();
    if (root) {
      delete root.dataset.rig;
      delete root.dataset.live;
      root.style.removeProperty('--stage-haze');
      const replay = root.querySelector('[data-replay-cast]');
      if (replay) replay.hidden = true;
    }
    active = false;
    play();
    viewport.disconnect();
    canvas?.remove();
    stage?.cancel();
    clearTimeout(pending);
    generation++;
  }
  function release() {
    cancelWarmup();
    detach();
    stage?.dispose();
    stage = canvas = root = host = selected = null;
  }
  function failed() {
    disabled = true;
    release();
  }
  function updatePose(action) {
    for (const button of root?.querySelectorAll('[data-memoir-pose]') || []) {
      button.hidden = !stage.has(button.dataset.memoirPose);
      button.setAttribute('aria-pressed', String(button.dataset.memoirPose === action));
    }
  }
  function reveal(id, subject, key) {
    const cue = root.dataset.cue || 'idle';
    const detail = root.matches('.explorer-head:not(.board-head),.detailtop,.guide-head');
    const direction = root === story && motionEnabled() && root.hasAttribute('data-cut') && !performed.has(host)
      ? (root.dataset.enter === 'back' ? -1 : 1) * (root.dataset.cut === 'section' ? 1 : .47) : 0;
    if (root === story) frameAboveCard();
    stage.design(key, { compact: detail, clock: subject === 'clock' });
    stage.lens(detail ? 'close' : 'full', subject, true, direction);
    const replay = root.querySelector('[data-replay-cast]');
    if (replay) replay.hidden = !stage.has('spell');
    // A dialog can borrow the canvas without replaying the chapter on close.
    stage.cue(cue === 'spell' && performed.has(host) ? 'idle' : cue, cue === 'spell' ? .5 : .16);
    if (root.matches('.memoir-scene')) updatePose(cue);
    if (cue !== 'spell') performed.add(host);
    root.dataset.live = String(id);
    active = true;
    visible = true;
    viewport.observe(canvas);
    play();
    if (root === story) {
      const next = deck[chapter + 1];
      if (next && sceneChampion(next.art) !== id) warmNext(sceneChampion(next.art));
    }
  }
  function refresh() {
    if (!useRigs || disabled) return;
    const dialog = dialogs.at(-1);
    const target = dialog ? dialog.querySelector('.detailtop,.guide-head,.ceremony-stage,.memoir-scene,.chronicle-scene,.gallery-stage,.analysis-stage,.compare-lead,.vault-stage') :
      page === 'story' ? story : main.querySelector('.year-cover,.explorer-head');
    const slot = target?.querySelector('.year-backdrop,.story-scene,.cup-stage,.memoir-actor,.chronicle-actor,.gallery-actor,.analysis-actor,.compare-actor,.vault-actor') || target;
    const id = sceneChampion(target?.dataset.art);
    if (!target || !slot || !idleFile(id)) {
      cancelWarmup();
      if (root) detach();
      root = host = null;
      return;
    }
    if (root === target && host === slot && +root.dataset.rig === id) return;
    cancelWarmup(target === story ? id : undefined);
    detach();
    root = target;
    host = slot;
    const subject = root.dataset.chapter || (root.classList.contains('year-cover') ? 'lobby'
      : root.matches('.ceremony-stage') ? 'ceremony' : root.matches('.vault-stage') ? 'vault'
      : root.matches('.chronicle-scene') ? 'chronicle' : '');
    const key = stageLightFor(subject, root.querySelector('.year-stage')?.dataset.world || view.Key, !!root.dataset.partner);
    root.style.setProperty('--stage-haze', stageLights[key].haze);
    root.dataset.rig = String(id);
    const token = generation;
    // Rapid story navigation should skip intermediate decodes.
    pending = setTimeout(async () => {
      try {
        if (!canvas) {
          canvas = document.createElement('canvas');
          canvas.className = 'champion-canvas';
          canvas.setAttribute('aria-hidden', 'true');
          stage = createStage(canvas, failed, id, (action) => {
            if (action === 'spell') performed.add(host);
            if (root?.matches('.memoir-scene')) updatePose(action);
          }, () => {
            if (root === story) chapterImpact(host);
            if (active && visible && (root === story || root?.matches('.memoir-scene,.recent-cover'))) soundCue('impact');
          });
          if (!stage) return failed();
          stage.setState(false, false);
        }
        host.appendChild(canvas);
        if (root === story) {
          frameAboveCard();
          for (const element of story.querySelectorAll('.storybar,.chapter,.story-lead,.story-detail,.story-actions')) {
            framing.observe(element);
          }
          framing.observe(story);
        }
        if (selected !== id) await stage.prepare(id);
        if (generation !== token) return;
        selected = id;
        const partner = Number(root.dataset.partner);
        if (partner && idleFile(partner)) {
          try { await stage.pair(partner); }
          catch { /* The primary rig can still perform alone. */ }
        }
        if (generation === token && canvas.isConnected) reveal(id, subject, key);
      } catch {
        if (generation === token) release();
      }
    }, 60);
  }
  const changes = new MutationObserver((records) => {
    for (const { target, attributeName } of records) {
      if (attributeName !== 'open') continue;
      const i = dialogs.indexOf(target);
      if (i !== -1) dialogs.splice(i, 1);
      if (target.open) dialogs.push(target);
    }
    refresh();
  });
  const sceneChanges = new MutationObserver(refresh);
  for (const el of [story, main, ...document.querySelectorAll('dialog')]) {
    changes.observe(el, { childList: true, attributeFilter: ['open'] });
    sceneChanges.observe(el, { subtree: true, attributeFilter: ['data-art'] });
  }
  // Two consecutive awards can have the same portrait but a new stage.
  new MutationObserver((rows) => {
    if (rows.some(({ target }) => target.classList?.contains('ceremony-body'))) refresh();
  }).observe(ceremony, { childList: true, subtree: true });
  new MutationObserver((rows) => {
    if (rows.some(({ target }) => target.classList?.contains('chronicle-body'))) refresh();
  }).observe(chronicle, { childList: true, subtree: true });
  new MutationObserver(() => {
    if (active && !motionEnabled()) {
      // Return the report to its resting pose even halfway through a cast.
      stage.cue('idle');
      stage.point(0, 0);
      stage.lens(canvas.dataset.lens, root.dataset.chapter, true);
    }
    play();
  }).observe(document.documentElement, { attributeFilter: ['data-motion'] });
  document.addEventListener('pointermove', (event) => {
    if (!active || !visible || !motionEnabled() || event.pointerType === 'touch') return;
    const rect = root.getBoundingClientRect();
    const axis = (value) => Math.min(1, Math.max(-1, value * 2 - 1));
    stage.point(axis((event.clientX - rect.left) / rect.width), axis((event.clientY - rect.top) / rect.height));
  }, { passive: true });
  document.addEventListener('click', (event) => {
    const replay = event.target.closest('[data-replay-cast]');
    if (replay && active && root?.contains(replay) && motionEnabled()) {
      stopPlay();
      stage.cue('spell');
      return;
    }
    const pose = event.target.closest('[data-memoir-pose]');
    if (pose && active && root?.contains(pose) && motionEnabled()) {
      stage.cue(pose.dataset.memoirPose);
      updatePose(pose.dataset.memoirPose);
      return;
    }
    if (!event.target.closest('[data-rigs]')) return;
    useRigs = !useRigs;
    disabled = false;
    try { localStorage.setItem('AramReport.3d', useRigs ? 'on' : 'off'); } catch {}
    for (const b of document.querySelectorAll('[data-rigs]')) b.setAttribute('aria-pressed', String(useRigs));
    if (useRigs) refresh();
    else {
      clearChapterCut();
      release();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelWarmup(); });
  window.addEventListener('pagehide', release);
  window.addEventListener('pageshow', refresh);
}
