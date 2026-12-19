// Follow the report's actual reading order and frontmost scored dialog.
// Audio settings, record details and Contents leave the underlying piece alone.
const dialogMusic = {
  prologue: 'theme', memoir: 'heroes', showcase: 'heroes', chronicle: 'memory',
  gallery: 'memory', vault: 'honors', ceremony: 'honors', analysis: 'theme', compare: 'memory',
};
const musicDialogs = [];
function requestedScore() {
  if (sound.score !== 'auto') return sound.score;
  if (musicDialogs.length) return dialogMusic[musicDialogs.at(-1).id];
  return page === 'story' ? chapterMusic(deck[chapter]) : 'theme';
}

function followSoundtrack() {
  const observer = new MutationObserver((changes) => {
    for (const { target, attributeName } of changes) {
      if (attributeName !== 'open') continue;
      const i = musicDialogs.indexOf(target);
      if (i !== -1) musicDialogs.splice(i, 1);
      if (target.open) musicDialogs.push(target);
    }
    if (!mixer || !audible('music')) return;
    syncMusic();
  });
  for (const id of Object.keys(dialogMusic)) {
    observer.observe(document.getElementById(id), { attributeFilter: ['open'] });
  }
  observer.observe(story, { attributeFilter: ['data-chapter', 'hidden'] });
}

const scoreLength = musicBars.length * barSeconds;
const scoreCache = new Map();
let musicBus, musicDip, track, outgoing, rendering, musicError;
let trackStart = 0, pausedScore;
function pausedPosition() {
  return pausedScore?.id === requestedScore() ? pausedScore.seconds : 0;
}

// The unwrapped playhead also drives page turns, digit cues and autoplay.
// Time in a suspended AudioContext does not advance.
function scoreTime() {
  if (track && audible('music') && mixer?.state === 'running' && !audioError && !document.hidden)
    return Math.max(0, mixer.currentTime - trackStart);
}

function scoreChange(now, origin) {
  const eighth = barSeconds / 8;
  const step = Math.ceil((now + .015 - origin) / eighth);
  return {
    at: origin + step * eighth,
    offset: 2 * barSeconds + (step % (8 * musicBars.length)) * eighth,
    duration: 2 * eighth,
  };
}

function playMovement(id, buffer) {
  const now = mixer.currentTime;
  const first = !track;
  const resume = first ? pausedPosition() : 0;
  if (first) trackStart = now + .015 - resume;
  const { at, offset, duration } = first
    ? { at: now + .015, offset: 2 * barSeconds + resume, duration: .12 }
    : scoreChange(now, trackStart);
  const source = mixer.createBufferSource(), gain = mixer.createGain();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = 2 * barSeconds;
  source.loopEnd = buffer.duration;
  source.connect(gain).connect(musicDip);
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(1, at + duration);
  source.start(at, offset);

  if (track) {
    // At most two synchronized sources. Finish this beat before honoring
    // another request, and then use only the last page the reader reached.
    const old = outgoing = track;
    old.gain.gain.setValueAtTime(1, at);
    old.gain.gain.linearRampToValueAtTime(0, at + duration);
    old.source.onended = () => {
      old.source.disconnect();
      old.gain.disconnect();
      if (outgoing !== old) return;
      outgoing = null;
      syncMusic();
      updateAudioControls();
    };
    old.source.stop(at + duration);
  }
  pausedScore = null;
  track = { id, source, gain };
}

function stopMusic() {
  if (!musicBus) return;
  const now = mixer.currentTime;
  if (track) pausedScore = { id: track.id, seconds: Math.max(0, now - trackStart) % scoreLength };
  const fade = audible('effects') && !document.hidden && mixer.state === 'running';
  if (fade) musicBus.gain.setTargetAtTime(0, now, .014);
  else musicBus.disconnect();
  for (const part of [track, outgoing]) {
    if (!part) continue;
    part.source.onended = null;
    part.source.stop(now + (fade ? .085 : 0));
  }
  track = outgoing = musicBus = musicDip = null;
}

function failMusic() {
  stopMusic();
  musicError = true;
  sound.music = false;
  rememberAudio();
  if (!audible('effects')) mixer.suspend().catch(reportAudioError);
  updateAudioControls();
}

// Keep two decoded stereo loops, not a full soundtrack per mode. Never
// start a stale render after a mute, a hidden tab or a rapid sequence of turns.
function syncMusic() {
  if (!audible('music')) return stopMusic();
  if (!mixer || document.hidden || mixer.state === 'closed') return;
  try {
    if (!musicBus) {
      musicBus = mixer.createGain();
      musicBus.gain.value = 0;
      musicDip = mixer.createGain();
      musicDip.connect(musicBus).connect(mixer.destination);
    }
    musicBus.gain.setTargetAtTime(sound.musicLevel / 100, mixer.currentTime, .052);
    const id = requestedScore();
    if (rendering || outgoing || track?.id === id) return;
    musicError = false;
    const cached = scoreCache.get(id);
    if (cached) {
      scoreCache.delete(id);
      scoreCache.set(id, cached);
      playMovement(id, cached);
      return;
    }
    rendering = id;
    renderScore(id).then((buffer) => {
      rendering = null;
      if (audible('music') && requestedScore() === id) {
        scoreCache.set(id, buffer);
        if (scoreCache.size > 2) scoreCache.delete(scoreCache.keys().next().value);
      }
      syncMusic();
      updateAudioControls();
    }, () => {
      rendering = null;
      if (!audible('music') || requestedScore() !== id) return syncMusic();
      failMusic();
    });
  } catch {
    rendering = null;
    failMusic();
  }
}

function cueHarmony(delay) {
  const seconds = scoreTime();
  if (seconds !== undefined)
    return musicBars[Math.floor((seconds + delay) / barSeconds + 1e-8) % musicBars.length][1];
}

function releaseDip() {
  if (!musicDip) return;
  musicDip.gain.cancelScheduledValues(mixer.currentTime);
  musicDip.gain.setTargetAtTime(1, mixer.currentTime, .06);
}

function dipMusic(cue, when) {
  if (!musicDip || !track) return;
  const length = { medal: .32, impact: .45, award: .56, opening: .64, finale: .76 }[cue];
  if (!length) return;
  musicDip.gain.setTargetAtTime(.64, when, .025);
  musicDip.gain.setTargetAtTime(1, when + length, .21);
}
