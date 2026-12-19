// Preferences stay with the listener. Never put audio settings in the shared
// snapshot or allow a link to opt a recipient into playback.
const audioKey = 'AramReport.audio';
function audioPreferences(value) {
  const level = (n, fallback) => (Number.isInteger(n) && n >= 0 && n <= 100 ? n : fallback);
  return {
    score: typeof value?.score === 'string' && Object.hasOwn(movements, value.score) ? value.score : 'auto',
    music: value?.music === true,
    effects: value?.effects === true,
    musicLevel: level(value?.musicLevel, 34),
    effectsLevel: level(value?.effectsLevel, 45),
  };
}
function readAudioPreferences() {
  for (const key of ['localStorage', 'sessionStorage']) {
    try {
      const raw = globalThis[key].getItem(audioKey);
      if (raw) return audioPreferences(JSON.parse(raw));
    } catch {
      // Local files may lack persistent storage.
    }
  }
  return audioPreferences();
}
const sound = readAudioPreferences();
if (!globalThis.AudioContext) sound.effects = false;
if (!globalThis.AudioContext || !globalThis.OfflineAudioContext) sound.music = false;
function rememberAudio() {
  for (const key of ['localStorage', 'sessionStorage']) {
    try {
      globalThis[key].setItem(audioKey, JSON.stringify(sound));
      return;
    } catch {
      // The current page still has its in-memory choices.
    }
  }
}

const audible = (channel) => sound[channel] && sound[channel + 'Level'] > 0;
const soundOn = () => audible('music') || audible('effects');
let mixer, effectBus, audioError;
let lastTick = -Infinity;
function clearCues() {
  releaseDip();
  if (!effectBus) return;
  // A new page must never inherit scheduled notes from a previous award.
  if (document.hidden || !soundOn()) effectBus.disconnect();
  else effectBus.gain.setTargetAtTime(0, mixer.currentTime, 0.008);
  effectBus = null;
}
function soundCue(cue, delay = 0, harmony) {
  if (!audible('effects') || !mixer || document.hidden || mixer.state === 'closed' || audioError) return;
  const now = mixer.currentTime;
  if (cue === 'digit') {
    // When rendering stalls several animations can start in a single frame.
    if (now - lastTick < 0.065) return;
    lastTick = now;
  } else clearCues();
  if (!effectBus) {
    effectBus = mixer.createGain();
    effectBus.gain.value = sound.effectsLevel / 100;
    effectBus.connect(mixer.destination);
  }
  const chord = harmony || (cue !== 'forward' && cue !== 'back' ? cueHarmony(delay) : undefined);
  dipMusic(cue, now + delay);
  playCue(effectBus, cue, now + delay, chord);
}

function reportAudioError() {
  audioError = true;
  updateAudioControls();
}

function syncAudio() {
  if (!mixer && (!soundOn() || document.hidden)) return;
  try {
    if (!mixer) {
      mixer = new AudioContext();
      mixer.onstatechange = updateAudioControls;
    }
    audioError = false;
    if (!audible('effects') || document.hidden) clearCues();
    else if (effectBus) effectBus.gain.setTargetAtTime(sound.effectsLevel / 100, mixer.currentTime, 0.012);
    syncMusic();
    if (document.hidden || !soundOn()) mixer.suspend().catch(reportAudioError);
    else if (mixer.state !== 'running') mixer.resume().catch(reportAudioError);
  } catch {
    reportAudioError();
  }
}

function unlockAudio(event) {
  if (!event.isTrusted || !soundOn() || audioError || event.target.closest?.('[data-audio-toggle],[data-score-play]')) return;
  if (!mixer || mixer.state === 'suspended' || mixer.state === 'interrupted') syncAudio();
}
document.addEventListener('click', unlockAudio, true);
document.addEventListener('keydown', unlockAudio, true);
document.addEventListener('visibilitychange', () => {
  if (mixer) syncAudio();
  updateAudioControls();
});

const soundedMedals = new WeakSet();
document.addEventListener('animationstart', (event) => {
  if (!audible('effects') || !mixer || popup.open || !motionEnabled()) return;
  const el = event.target;
  if (prologue.open && (!prologue.contains(el) || prologue.classList.contains('paused'))) return;
  if (!el.isConnected || (guide.open ? !guide.contains(el) : ceremony.open && !ceremony.contains(el))) return;
  if (event.animationName === 'number-roll' && el.matches('[data-digit]')) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < innerHeight) soundCue('digit');
  }
  if (event.animationName === 'medal-in' && el.matches('.medal-icon:not(.dim)')) {
    const group = el.closest('.medal-preview, .medal-groups, .medal-detail');
    if (!group || soundedMedals.has(group)) return;
    soundedMedals.add(group);
    soundCue('medal');
  }
});

const audioTitle = () => t('声音设置', 'Audio settings');
const speakerIcon = () =>
  glyph('M3 9h4l5-4v14l-5-4H3z' + (soundOn() ? 'M16 9q3 3 0 6m3-9q6 6 0 12' : 'M16 10l5 5m0-5-5 5'));
function audioControl() {
  return `<button type="button" data-audio-open aria-haspopup="dialog" aria-controls="guide" title="${audioTitle()}" aria-label="${audioTitle()}" data-audible="${soundOn()}">${speakerIcon()}</button>`;
}

const scoreList = Object.keys(movements);
const scoreLabel = (id) => t(...movements[id].title);
const otherScore = (id, step) => scoreList[(scoreList.indexOf(id) + step + scoreList.length) % scoreList.length];
const previewCues = [
  ['forward', ['翻页', 'Page'], 'M6 4l8 8-8 8m7-16 8 8-8 8'],
  ['digit', ['数字', 'Digit'], 'M10 3L6 21M18 3l-4 18M4 9h17M3 15h17'],
  ['medal', ['成就', 'Medal'], 'M12 3l7 4v7l-7 4-7-4V7zM8 16v6l4-2 4 2v-6M12 8v5M9.5 10.5h5'],
  ['impact', ['施法', 'Spell'], 'M14 2 4 14h7l-1 8 10-13h-7z'],
  ['award', ['颁奖', 'Award'], 'M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 7 5 7m11-7h4q0 7-5 7m-5 2v5m-4 1h8'],
];

function soundtrackPanel() {
  const follow = t('跟随章节', 'Follow chapters');
  const select = t('选择曲目', 'Select track');
  const disabled = globalThis.AudioContext && globalThis.OfflineAudioContext ? '' : 'disabled';
  return `<div class="score-cover">
    <div class="score-sleeve" aria-hidden="true"></div>
    <div class="score-disc" aria-hidden="true"><i></i></div>
    <div class="score-copy">
      <div class="score-edition">${data.Year} <i></i> <span role="status"></span></div>
      <h3 data-score-title aria-live="polite"></h3>
      <div class="score-meta"><span data-score-label></span><i></i>${escapeText(modeName())}</div>
      <div class="score-transport">
        <button data-score-step="-1" aria-label="${t('上一首', 'Previous track')}" ${disabled}>${glyph('M5 5v14m14 0L8 12l11-7z','currentColor')}</button>
        <button data-score-play ${disabled}></button>
        <button data-score-step="1" aria-label="${t('下一首', 'Next track')}" ${disabled}>${glyph('M19 5v14M5 5l11 7-11 7z','currentColor')}</button>
      </div>
    </div>
    <div class="score-time" aria-hidden="true"><span>0:00</span><i></i>0:${Math.floor(scoreLength)}</div>
  </div>
  <div class="score-options">
    <button data-score-auto ${disabled}>${glyph('M3 14v-4m4 8V6m5 15V3m5 14V7m4 7v-4')}${follow}</button>
    <div class="score-select"><select aria-label="${select}" data-score-choice ${disabled}>
      ${scoreList.map((key, index) => `<option value="${key}">${pad(index + 1)}　${scoreLabel(key)}</option>`).join('')}
    </select>${glyph('M5 9l7 7 7-7')}</div>
  </div>`;
}

// This display reads the same clock as the transition engine. No timer
// schedules sound or survives a closed panel or a hidden document.
let clockHandle;
function displayScoreTime(panel) {
  clearTimeout(clockHandle);
  if (!guide.open || !panel.isConnected) return;
  const seconds = scoreTime();
  const elapsed = (seconds ?? pausedPosition()) % scoreLength;
  panel.querySelector('.score-time span').textContent = '0:' + pad(Math.floor(elapsed));
  const animate = motionEnabled();
  panel.style.setProperty('--played', (animate ? elapsed : Math.floor(elapsed)) / scoreLength * 100 + '%');
  if (seconds !== undefined) clockHandle = setTimeout(() => displayScoreTime(panel), animate ? 150 : 1000);
}
guide.addEventListener('close', () => { if (!guide.open) clearTimeout(clockHandle); });

function updateScorePanel(panel) {
  const id = requestedScore(), item = movements[id];
  const auto = sound.score === 'auto';
  const playing = scoreTime() !== undefined;
  const on = audible('music');
  panel.dataset.playing = String(playing);
  const busy = on && track?.id !== id && !audioError;
  panel.dataset.busy = String(busy);
  panel.querySelector('.score-edition span').textContent = busy
    ? t('正在准备…', 'Preparing…') : t('年度原声', 'Original score');
  if (panel.dataset.score !== id) {
    panel.dataset.score = id;
    panel.style.setProperty('--record-art', sceneImage(item.art));
    panel.style.setProperty('--record-color', item.color);
    panel.querySelector('[data-score-title]').textContent = scoreLabel(id);
    panel.querySelector('[data-score-label]').textContent = t(...item.label);
    panel.querySelector('[data-score-choice]').value = id;
  }
  const button = panel.querySelector('[data-score-play]');
  const label = on ? t('暂停音乐', 'Pause music') : t('播放音乐', 'Play music');
  button.innerHTML = on ? pauseShape : playShape;
  button.title = label;
  button.setAttribute('aria-label', label);
  const follow = panel.querySelector('[data-score-auto]');
  follow.setAttribute('aria-pressed', String(auto));
  follow.title = auto ? t('固定当前曲目', 'Keep this track') : t('跟随章节', 'Follow chapters');
  displayScoreTime(panel);
}

function updateAudioControls() {
  for (const button of document.querySelectorAll('[data-audio-open]')) {
    button.dataset.audible = soundOn();
    button.innerHTML = speakerIcon();
  }
  const panel = guide.querySelector('.audio-panel');
  if (!panel) return;
  for (const channel of ['music', 'effects']) {
    const row = panel.querySelector('[data-channel="' + channel + '"]');
    const level = sound[channel + 'Level'];
    row.querySelector('button').setAttribute('aria-checked', sound[channel]);
    row.querySelector('output').textContent = level + '%';
    row.querySelector('input').style.setProperty('--level', level + '%');
  }
  updateScorePanel(panel);
  for (const button of panel.querySelectorAll('[data-audio-preview]')) button.disabled = !audible('effects');
  panel.querySelector('.audio-status').textContent =
    audioError || !globalThis.AudioContext
      ? t('声音暂不可用，请检查浏览器的音频权限。', 'Sound unavailable. Check your browser audio permissions.')
      : musicError
        ? t('配乐生成失败，请重新开启。', 'Could not prepare music. Turn it on to retry.')
        : !globalThis.OfflineAudioContext
          ? t('当前浏览器不支持配乐', 'Music is unavailable in this browser.')
          : '';
}

function openAudio() {
  function row(channel, label, path) {
    const id = 'audio-' + channel;
    const available = !!globalThis.AudioContext && (channel === 'effects' || !!globalThis.OfflineAudioContext);
    const disabled = available ? '' : 'disabled';
    return `<section data-channel="${channel}">
      <label for="${id}">${glyph(path)}${label}</label>
      <div class="audio-volume"><input type="range" min="0" max="100" value="${sound[channel + 'Level']}" id="${id}" data-audio-level="${channel}" ${disabled}><output for="${id}"></output></div>
      <button type="button" role="switch" aria-label="${label}" data-audio-toggle="${channel}" ${disabled}></button>
    </section>`;
  }
  showGuide(
    t('音乐与音效', 'Music & sound'),
    '',
    `<div class="audio-panel">
      ${soundtrackPanel()}
      ${row('music', t('背景音乐', 'Music'), 'M9 17V5l12-2v12M9 17a3 3 0 1 1-3-3h3m12 1a3 3 0 1 1-3-3h3M9 9l12-2')}
      ${row('effects', t('交互音效', 'Effects'), 'M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4')}
      <div class="audio-cues" role="group" aria-label="${t('试听音效', 'Test effects')}">
        ${previewCues.map(([key, name, path]) => `<button type="button" data-audio-preview="${key}">${glyph(path)}${t(...name)}</button>`).join('')}
      </div>
      <div role="status" class="audio-status"></div>
    </div>`,
    'audio-settings',
  );
  updateAudioControls();
}

function chooseScore(id) {
  if (id !== 'auto' && !Object.hasOwn(movements, id)) return;
  sound.score = id;
  rememberAudio();
  if (mixer) syncMusic();
  updateAudioControls();
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-audio-open')) return openAudio();
  if (button.hasAttribute('data-audio-preview')) return soundCue(button.dataset.audioPreview);
  if (button.hasAttribute('data-score-auto')) return chooseScore(sound.score === 'auto' ? requestedScore() : 'auto');
  if (button.dataset.scoreStep) return chooseScore(otherScore(requestedScore(), Number(button.dataset.scoreStep)));
  const transport = button.hasAttribute('data-score-play');
  const channel = transport ? 'music' : button.dataset.audioToggle;
  if (!channel) return;
  sound[channel] = transport ? !audible('music') : !sound[channel];
  if (sound[channel] && !sound[channel + 'Level']) sound[channel + 'Level'] = channel === 'music' ? 34 : 45;
  guide.querySelector('[data-audio-level="' + channel + '"]').value = sound[channel + 'Level'];
  rememberAudio();
  syncAudio();
  updateAudioControls();
  if (channel === 'effects') soundCue('medal');
});
document.addEventListener('change', (event) => {
  if (event.target.hasAttribute?.('data-score-choice')) chooseScore(event.target.value);
});
document.addEventListener('input', (event) => {
  const channel = event.target.dataset.audioLevel;
  if (!channel) return;
  sound[channel + 'Level'] = Number(event.target.value);
  rememberAudio();
  syncAudio();
  updateAudioControls();
});
