// Homeward, an original 16-bar theme in D major. Pitch numbers use MIDI tuning.
const barSeconds = 3.2;
const musicBars = [
  // Bass, sustained harmony, then [eighth note offset, melody pitch].
  [38, [54, 57, 61, 64], [[1, 69], [4, 73], [6, 76]]],
  [33, [52, 57, 59, 64], [[0, 76], [5, 73]]],
  [35, [50, 54, 57, 61], [[0, 71], [3, 69], [6, 66]]],
  [31, [50, 55, 59, 62], [[2, 69], [6, 64]]],
  [38, [54, 57, 61, 64], [[1, 69], [4, 73], [6, 76]]],
  [42, [52, 57, 61, 66], [[0, 78], [3, 76], [5, 73]]],
  [31, [50, 54, 59, 62], [[0, 71], [2, 74], [5, 69]]],
  [33, [52, 57, 59, 62], [[1, 64], [4, 61]]],
  [35, [50, 54, 57, 61], [[0, 66], [3, 69], [5, 73]]],
  [31, [50, 55, 59, 62], [[0, 74], [4, 78], [6, 81]]],
  [38, [54, 57, 62, 64], [[0, 76], [3, 74], [6, 69]]],
  [33, [52, 57, 61, 64], [[2, 71], [6, 73]]],
  [40, [52, 55, 59, 62], [[0, 74], [3, 71], [5, 67]]],
  [31, [50, 54, 59, 62], [[0, 66], [4, 62], [6, 66]]],
  [33, [52, 57, 59, 62], [[0, 69], [5, 64]]],
  [33, [52, 57, 61, 64], [[0, 61], [4, 57]]],
];

// Keep the harmony shared with the chapter cues. Each pattern is one bar
// of eighth notes, indexing the chord from low to high. Null is a rest.
const arrangements = {
  all: {
    title: ['归途', 'Homeward'], voice: 'piano', pattern: [0, null, 2, null, 1, null, 3], decay: 2.5,
  },
  mayhem: {
    title: ['电弧回路', 'Arc Circuit'], voice: 'pluck', pattern: [0, 3, 1, null, 2, 0, null, 3],
    decay: .68, beats: [0, 3, 6],
  },
  aram: {
    title: ['暮雪', 'Snowfall'], voice: 'glass', pattern: [3, null, null, 2, null, null, 0], decay: 3.8,
  },
  ranked: {
    title: ['登阶', 'Ascent'], voice: 'horn', pattern: [0, null, 1, null, 2, 3], decay: 2.4, beats: [0, 4],
  },
  normal: {
    title: ['林间小径', 'Forest Path'], voice: 'flute', pattern: [0, 2, null, 1, 3, null, 2], decay: 1.8,
  },
  clash: {
    title: ['集结号', 'Rally'], voice: 'brass', pattern: [0, null, 3, 2, 0, null, 3, 1],
    decay: 1.1, beats: [0, 2, 3, 4, 7],
  },
  arena: {
    title: ['霓虹擂台', 'Neon Ring'], voice: 'synth', pattern: [null, 0, null, 2, null, 3, null, 1],
    decay: 1.1, beats: [0, 2, 4, 6],
  },
  classic: {
    title: ['旧日回音', 'Old Echoes'], voice: 'harp', pattern: [0, 1, 2, 3, null, 1, 2], decay: 2.8,
  },
  urf: {
    title: ['极速', 'Overdrive'], voice: 'chip', pattern: [0, 2, 1, 3, 0, 3, 2, 1],
    decay: .52, beats: [0, 1, 3, 4, 5, 7],
  },
  brawl: {
    title: ['林中鼓点', 'Wildwood'], voice: 'marimba', pattern: [0, null, 2, 0, null, 1, 3],
    decay: .83, beats: [0, 1.5, 4, 5.5],
  },
  bots: {
    title: ['小练习曲', 'Little Étude'], voice: 'celesta', pattern: [0, null, 3, 2, 1, null, 2, 3], decay: 1.38,
  },
  other: {
    title: ['远方', 'Elsewhere'], voice: 'choir', pattern: [1, null, null, 3, null, 0], decay: 3.2,
  },
};
const arrangement = Object.hasOwn(arrangements, view.Key) ? arrangements[view.Key] : arrangements.other;
const scoreTitle = () => t(...arrangement.title);

function tone(bus, pitch, at, duration, level, attack, sustain = false, timbre) {
  const ctx = bus.context;
  const wave = ctx.createOscillator();
  if (timbre) wave.setPeriodicWave(timbre);
  const envelope = ctx.createGain();
  wave.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
  const gain = envelope.gain;
  gain.setValueAtTime(0, at);
  gain.linearRampToValueAtTime(level, at + attack);
  if (sustain) gain.linearRampToValueAtTime(level * 0.8, at + duration * 0.64);
  else gain.exponentialRampToValueAtTime(level * 0.005, at + duration * 0.94);
  gain.linearRampToValueAtTime(0, at + duration);
  wave.connect(envelope).connect(bus);
  wave.start(at);
  wave.stop(at + duration);
}

// A soft key with short-lived overtones and a longer fundamental.
function keyTone(bus, pitch, at, level, duration) {
  tone(bus, pitch, at, duration, level, 0.009);
  tone(bus, pitch + 12.02, at, duration * 0.64, level * 0.32, 0.005);
  tone(bus, pitch + 19.05, at, duration * 0.32, level * 0.14, 0.003);
}

// The envelope and overtone intervals shape the lead. Tuned partials
// give the horns body, while inharmonic partials ring like struck glass.
function playLead(bus, pitch, at) {
  const note = (interval, duration, level, attack, hold = false) =>
    tone(bus, pitch + interval, at, duration, level, attack, hold);
  switch (arrangement.voice) {
    case 'piano':
      keyTone(bus, pitch, at, .167, 3.3);
      break;
    case 'pluck':
      note(0, 1.3, .175, .007);
      note(19.02, .38, .049, .003);
      tone(bus, pitch + 12, at + barSeconds / 16, .6, .069, .004);
      break;
    case 'glass':
      note(0, 3.8, .119, .042);
      note(12, 3.2, .061, .02);
      note(27.5, 1.1, .014, .012);
      break;
    case 'horn':
      note(-12, 1.42, .084, .15, true);
      note(0, 1.16, .049, .11, true);
      note(7.02, .91, .028, .14, true);
      break;
    case 'flute':
      note(0, 1.12, .079, .13, true);
      note(12, .92, .012, .16, true);
      break;
    case 'brass':
      note(-12, .71, .1, .045, true);
      note(0, .66, .065, .04, true);
      note(7.02, .5, .033, .035, true);
      note(12, .42, .019, .025, true);
      break;
    case 'synth':
      note(-.085, .95, .064, .027, true);
      note(.085, .95, .064, .027, true);
      note(-12, 1.5, .095, .013);
      break;
    case 'harp':
      note(0, 2.65, .173, .012);
      note(12, 1.2, .036, .008);
      note(24, .45, .023, .004);
      break;
    case 'chip':
      note(0, .34, .1, .01, true);
      note(19.02, .25, .026, .005, true);
      tone(bus, pitch + 12, at + barSeconds / 8, .21, .057, .005, true);
      break;
    case 'marimba':
      note(-12, 1.15, .175, .006);
      note(12, .33, .072, .003);
      note(24.1, .15, .027, .002);
      break;
    case 'celesta':
      note(0, 2.3, .136, .008);
      note(12, 1.6, .048, .004);
      note(23.8, .5, .019, .004);
      break;
    case 'choir':
      note(-12, 2.25, .056, .45, true);
      note(-.04, 1.95, .04, .38, true);
      note(.04, 1.95, .04, .38, true);
      break;
  }
}

// Render the requested part on demand. Two lead-in bars let the final notes and stereo
// echoes overlap the first beat identically on every pass through the loop.
async function renderScore(movement = 'theme') {
  const rate = 24000;
  const frames = Math.round(barSeconds * rate);
  const ctx = new OfflineAudioContext(2, (musicBars.length + 2) * frames, rate);
  const keys = ctx.createGain();
  keys.connect(ctx.destination);
  for (const [seconds, level, pan] of [[0.59, 0.21, -0.75], [0.91, 0.13, 0.75], [1.46, 0.08, -0.3]]) {
    const delay = ctx.createDelay(2);
    const gain = ctx.createGain();
    const side = ctx.createStereoPanner();
    delay.delayTime.value = seconds;
    gain.gain.value = level;
    side.pan.value = pan;
    keys.connect(delay).connect(gain).connect(side).connect(ctx.destination);
  }
  const strings = [-0.56, 0.56].map((pan) => {
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    side.connect(ctx.destination);
    return side;
  });
  const variation = movement !== 'theme' && movementPlayer(movement, keys, strings);
  const { pattern, decay, beats = [] } = arrangement;
  const eighth = barSeconds / 8;
  let rendered;
  for (let bar = -2; bar < musicBars.length; bar++) {
    const [bass, harmony, melody] = musicBars.at(bar);
    const at = (bar + 2) * barSeconds;
    // Schedule one bar ahead in the offline graph to avoid processing
    // hundreds of silent oscillators. Leave room for render-quantum rounding.
    if (bar > -2 && ctx.suspend && ctx.resume) {
      const paused = ctx.suspend(at - .15);
      if (!rendered) rendered = ctx.startRendering();
      else await ctx.resume();
      await Promise.race([paused, rendered]);
    }
    if (variation) {
      // The preroll needs the same phrase position as the last two bars.
      variation((bar + musicBars.length) % musicBars.length, at, bass, harmony, melody);
      continue;
    }
    tone(ctx.destination, bass, at, 4.1, beats.length ? .072 : .10, .36, true);
    tone(ctx.destination, bass + 12, at, 3.2, 0.045, 0.14);
    // Keep the bass pulse out of the stereo echo.
    for (const step of beats) {
      const start = at + step * eighth;
      tone(ctx.destination, bass, start, .69, step === 0 ? .19 : .14, .012);
      tone(ctx.destination, bass + 12, start, .17, .082, .004);
    }
    harmony.forEach((pitch, i) => {
      const start = at + i * 0.055;
      tone(strings[0], pitch - 0.045, start, 4.6, 0.034, 1.1, true);
      tone(strings[1], pitch + 0.045, start, 4.6, 0.034, 1.1, true);
    });
    pattern.forEach((index, step) => {
      if (index !== null) keyTone(keys, harmony[index], at + step * eighth, .055, decay);
    });
    for (const [step, pitch] of melody) {
      playLead(keys, pitch, at + step * eighth);
    }
  }
  if (!rendered) return ctx.startRendering();
  await ctx.resume();
  return rendered;
}

// Short, related phrases leave room for the music and fast navigation.
function playCue(bus, cue, at, harmony) {
  if (harmony && (cue === 'forward' || cue === 'back')) {
    const pitches = [harmony[0], harmony[2] + 12];
    if (cue === 'back') pitches.reverse();
    keyTone(bus, pitches[0], at, .095, .55);
    keyTone(bus, pitches[1], at + .072, .077, .76);
    return;
  }
  if (cue === 'impact') {
    const [root, , fifth, high] = harmony || [50, 54, 57, 62];
    drum(bus, at, .22);
    tone(bus, root - 12, at, .88, .156, .028);
    keyTone(bus, fifth + 12, at + .028, .107, .64);
    keyTone(bus, high + 12, at + .092, .081, 1.16);
    return;
  }
  if (cue === 'digit') {
    const pitch = harmony ? harmony[2] + 24 : 80;
    tone(bus, pitch, at, 0.055, 0.053, 0.002);
    tone(bus, pitch + 12, at, 0.025, 0.018, 0.002);
    return;
  }
  const [a, b, c, d] = harmony || [];
  const phrase = {
    forward: [62, 69],
    back: [69, 62],
    medal: harmony ? [a + 12, c + 12, a + 24] : [74, 81, 86],
    opening: harmony ? [a, b, c, d, b + 12] : [50, 57, 62, 66, 69],
    award: harmony ? [a + 12, b + 12, c + 12, a + 24] : [62, 69, 73, 78],
    finale: harmony ? [a, c, a + 12, b + 12, d + 12, a + 24] : [55, 62, 67, 71, 74, 81],
  }[cue];
  const turn = cue === 'forward' || cue === 'back';
  phrase.forEach((pitch, i) => {
    keyTone(bus, pitch, at + i * (turn ? 0.065 : 0.105), turn ? 0.095 : 0.16, turn ? 0.39 : 1.25);
  });
}
