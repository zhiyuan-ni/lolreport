// The pair comes from one real match in the active mode.
function duoScene(id) {
  if (id !== 'partners' && id !== 'friends') return {};
  const best = social.partners[0];
  const game = best && duoReports.get(best.id)?.pairs[0]?.[0];
  if (!game) return {};
  const partner = allyChampion(game, best.id);
  const art = splash(game.c, null), second = splash(partner, null);
  return art && second ? { art, partner, second } : {};
}

function chapterAtmosphere(slide) {
  const effects = {
    cover: 'rays', signature: 'rays', clock: 'moon', streak: 'gold', awards: 'gold',
    partners: 'warm', friends: 'warm', card: 'afterglow', pentas: 'burst', damage: 'burst',
  };
  const kind = effects[slide.id];
  if (!kind) return '';
  const pair = slide.second ? `<div class="paired-art" style="--other-focus:${imageFocus(slide.second)}%;--other:${sceneImage(slide.second)}"></div>` : '';
  const sparks = ['moon', 'gold', 'afterglow', 'rays'].includes(kind)
    ? Array.from({ length: 18 }, (_, i) =>
      `<i style="--x:${(i * 43) % 97}%;--y:${(i * 17) % 85}%;--wait:-${(i * 1.17) % 6}s;--life:${4 + i % 5}s"></i>`).join('')
    : '';
  return pair + `<div class="atmosphere-${kind}">${sparks}</div>`;
}

// Aim the sweep's midpoint at a real eighth note, with enough lead time
// to move the plate. The controls and destination remain live throughout.
function chapterTiming(section, seconds = scoreTime()) {
  if (seconds === undefined) return { strike: section ? .36 : .23 };
  const eighth = barSeconds / 8;
  const step = Math.ceil((seconds + (section ? .23 : .15)) / eighth);
  const chord = musicBars[Math.floor(step / 8) % musicBars.length][1];
  return { strike: step * eighth - seconds, harmony: section ? chord : undefined };
}

function pageInterval() {
  const seconds = scoreTime();
  if (seconds === undefined) return 8500;
  const beat = barSeconds / 4;
  return Math.round((Math.ceil((seconds + 8.08) / beat) * beat - seconds) * 1000);
}

// A single, short-lived scenery layer. Never clone the text, focus targets,
// participant names or the report DOM into a transition.
let captureActor;
function outgoingFrame() {
  const plate = story.querySelector('.story-scene');
  if (!plate || document.hidden || story.querySelector('.cinema-cut')) return;
  const old = document.createElement('div');
  old.className = 'cinema-old';
  old.style.background = getComputedStyle(plate).background;
  const actor = captureActor?.();
  if (actor) old.append(actor);
  else if (!story.dataset.live) {
    const art = document.createElement('div');
    art.style.backgroundImage = story.style.getPropertyValue('--art');
    art.style.backgroundPosition = story.style.getPropertyValue('--focus') + ' 30%';
    old.append(art);
  }
  return old;
}

function clearChapterCut() {
  story.querySelector('.atmosphere-burst i')?.remove();
  const cut = story.querySelector('.cinema-cut');
  if (cut) {
    clearCues();
    cut.remove();
  }
  story.removeAttribute('data-cut');
}

function stageChapter(slide, direction, paging, prior) {
  const section = !story.hasAttribute('data-same-scene') || !paging;
  const active = direction && motionEnabled() && !document.hidden;
  const timing = active ? chapterTiming(section) : { strike: 0 };
  const tone = slide.id === 'signature' ? portraitProfile(sceneChampion(slide.art)).accent : null;
  story.style.setProperty('--tone', tone ? '#' + tone.toString(16).padStart(6, '0') : 'var(--light)');
  if (direction) soundCue(direction > 0 ? 'forward' : 'back', timing.strike, timing.harmony);
  if (!active) return 0;
  const cut = document.createElement('div');
  cut.className = 'cinema-cut';
  cut.setAttribute('aria-hidden', 'true');
  if (prior) {
    const shutter = document.createElement('div');
    shutter.className = 'cinema-shutter';
    shutter.append(prior);
    cut.append(shutter);
  }
  const beam = document.createElement('div');
  beam.className = 'cinema-beam';
  cut.append(beam);
  story.dataset.cut = section ? 'section' : 'page';
  story.style.setProperty('--strike', timing.strike + 's');
  beam.addEventListener('animationend', () => cut.remove(), { once: true });
  story.append(cut);
  return timing.strike * 1000 + 60;
}

function chapterImpact(host) {
  const burst = host.querySelector('.atmosphere-burst');
  if (!burst || !motionEnabled() || document.hidden) return;
  const wave = document.createElement('i');
  wave.addEventListener('animationend', () => wave.remove(), { once: true });
  burst.replaceChildren(wave);
}

function awardConfetti() {
  const foil = Array.from({ length: 28 }, (_, i) =>
    `<i style="--x:${(i * 37) % 98}%;--lag:${(i * 19) % 29 / 50}s;--fall:${1.4 + (i % 5) * .22}s"></i>`).join('');
  return '<div class="award-foil">' + foil + '</div>';
}
