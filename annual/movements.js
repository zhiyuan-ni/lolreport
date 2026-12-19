// All movements share the 16-bar harmonic grid. The chapter changes its
// instrumentation and phrasing without moving the listener to another bar.
const movements = {
  theme:    { title: arrangement.title, label: ['主题曲', 'Main theme'], art: modeTheme.art, color: '#ffd88b' },
  memory:   { title: ['月光来信', 'Moonlit Letter'], label: ['时光', 'Memories'], art: 'Aurora', color: '#a6d6ff' },
  heroes:   { title: ['执炬者', 'Torchbearer'], label: ['英雄', 'Champions'], art: 'Jayce', color: '#ffcb85' },
  craft:    { title: ['星火工坊', 'Spark Forge'], label: ['收藏', 'Collections'], art: 'Ornn', color: '#e3b2ff' },
  play:     { title: ['奇遇', 'Side Quest'], label: ['趣味', 'Fun stats'], art: 'Milio', color: '#8aefdc' },
  friends:  { title: ['并肩', 'Side by Side'], label: ['好友', 'Friends'], art: 'Nunu', color: '#a9dbff' },
  battle:   { title: ['破阵', 'Breakthrough'], label: ['高光', 'Highlights'], art: 'Ekko', color: '#ffa17f' },
  honors:   { title: ['桂冠', 'Laurels'], label: ['颁奖', 'Awards'], art: 'Azir', color: '#ffc758' },
  farewell: { title: ['余晖', 'Afterglow'], label: ['尾声', 'Epilogue'], art: 'Bard', color: '#ffcbad' },
};

function chapterMusic(slide) {
  if (!slide) return 'theme';
  if (slide.cue === 'spell' || ['pentas', 'damage', 'win', 'loss'].includes(slide.id)) return 'battle';
  if (['awards', 'streak'].includes(slide.id)) return 'honors';
  if (['letter', 'calendar', 'clock'].includes(slide.id)) return 'memory';
  return ['theme', 'heroes', 'craft', 'play', 'friends', 'battle', 'farewell'][slide.section] || 'theme';
}

// A short pitch drop makes a rounded drum transient without a sample file.
function drum(bus, at, level) {
  const osc = bus.context.createOscillator(), envelope = bus.context.createGain();
  osc.frequency.setValueAtTime(158, at);
  osc.frequency.exponentialRampToValueAtTime(53, at + .095);
  osc.frequency.linearRampToValueAtTime(46, at + .5);
  envelope.gain.setValueAtTime(0, at);
  envelope.gain.linearRampToValueAtTime(level, at + .006);
  envelope.gain.exponentialRampToValueAtTime(.0001, at + .52);
  osc.connect(envelope).connect(bus);
  osc.start(at);
  osc.stop(at + .53);
}

// One seeded, high-passed noise burst per render. Reuse it for brushed
// offbeats so a loop's tail is identical to its two-bar lead-in.
function brushPlayer(ctx) {
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * .19), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 113, last = 0;
  for (let i = 0; i < samples.length; i++) {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    const value = seed / 2147483648 - 1;
    const seconds = i / ctx.sampleRate;
    samples[i] = (value - last) * .5 * Math.min(1, seconds * 850) * Math.exp(-seconds * 44);
    last = value;
  }
  return (bus, at, level) => {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = level;
    source.connect(gain).connect(bus);
    source.start(at);
  };
}

function movementPlayer(id, keys, sides) {
  const ctx = keys.context, dry = ctx.destination;
  const [left, right] = sides;
  function color(partials) {
    return ctx.createPeriodicWave(new Float32Array(partials.length + 1), new Float32Array([0, ...partials]));
  }
  const bow = color([1, .34, .18, .16, .08, .045, .038, .024]);
  const brass = color([1, .75, .48, .34, .18, .12, .07, .049, .022]);
  const reed = color([1, .085, .33, .045, .094, .012, .021]);
  const brush = ['craft', 'play', 'battle', 'honors'].includes(id) && brushPlayer(ctx);
  // Keep the mode's solo instrument in the arrangement, behind the new lead.
  const solo = ctx.createGain();
  solo.gain.value = id === 'farewell' ? .26 : .48;
  solo.connect(keys);
  const eighth = barSeconds / 8;
  function bell(p, at, level, length) {
    tone(keys, p, at, length, level, .018);
    tone(right, p + 12.02, at, length * .56, level * .33, .008);
    tone(left, p + 27.86, at, length * .21, level * .115, .005);
  }
  function horn(p, at, length, level) {
    tone(left, p - .032, at, length, level * 1.34, .105, true, brass);
    tone(right, p + .032, at, length, level * 1.34, .13, true, brass);
    tone(keys, p + 12, at, length * .9, level * .75, .077, true, bow);
    tone(keys, p + 19.02, at, length * .72, level * .3, .093, true);
  }
  return (bar, start, bass, chord, melody) => {
    const at = (beat) => start + beat * eighth;
    const [a, b, c, d] = chord;
    const odd = bar % 2, cadence = bar % 4 === 3;
    const strong = id === 'battle' || id === 'honors' || id === 'heroes';
    // The dry bass stays centered underneath the stereo string pair.
    tone(dry, bass, start, 3.94, strong ? .071 : .087, .27, true);
    chord.forEach((p, i) => {
      const level = strong ? .035 : .041;
      tone(left, p - .052, start + .05 * i, 4.38, level, .84, true, bow);
      tone(right, p + .052, start + .05 * i, 4.38, level, .98, true, bow);
    });
    const [step, pitch] = melody[odd ? melody.length - 1 : 0];
    playLead(solo, pitch, at(step));
    switch (id) {
      case 'memory':
        // Spaced glass notes, with an answering phrase just behind the beat.
        bell((odd ? b : c) + 12, at(0), .106, 3.65);
        keyTone(left, a, at(1.16), .093, 3.4);
        bell((cadence ? a : d) + 12, at(3.5), .082, 3.1);
        keyTone(right, b, at(5.16), .08, 2.8);
        if (!cadence) bell(b + 12, at(6), .054, 2.58);
        break;
      case 'heroes':
        drum(dry, at(0), .165);
        if (!cadence) drum(dry, at(4), .11);
        horn(odd ? b : a, at(0), 1.26, .075);
        horn(odd ? c : b, at(3.5), .96, .064);
        if (!cadence) horn(d, at(6), .62, .052);
        [a, c, b, d].forEach((p, i) => keyTone(keys, p + 12, at(2 * i + .5), .054, 1.44));
        break;
      case 'craft':
        // A rotating ostinato with a quiet high, metallic echo.
        [a, c, d, b, c, a, d, c].forEach((p, i) => {
          if (cadence && i >= 6) return;
          const note = p + (i % 3 === 1 ? 12 : 0);
          keyTone(i % 2 ? right : left, note, at(i), .104, .94);
          if (i % 3 === 0) bell(note + 12, at(i + .5), .051, .85);
        });
        for (const i of [1, 3, 5, 7]) brush(right, at(i), .054);
        break;
      case 'play':
        // Long-short pairs over a walking bass.
        [bass, bass + 12, bass + 7, bass + 12].forEach((p, i) => {
          tone(dry, p, at(i * 2), .58, .126, .012);
          brush(i % 2 ? right : left, at(i * 2 + 1.31), .065);
        });
        (odd ? [b, a, d, c, b] : [a, c, d, a, c]).forEach((p, i) => {
          const when = at([0, 1.32, 2, 4.01, 5.32][i]);
          keyTone(keys, p + 12, when, .102, .73);
          tone(keys, p + 36, when, .16, .025, .004);
        });
        break;
      case 'friends': {
        // The higher wooden flute answers the plucked figure across the field.
        const [call, answer] = odd ? [right, left] : [left, right];
        [a, b, c].forEach((p, i) => keyTone(call, p + 12, at([0, 1.5, 2][i]), .153, 2.26));
        [d, c, b].forEach((p, i) => {
          const when = at([3.5, 5, 6][i]);
          tone(answer, p + 12, when, i === 2 ? .95 : .49, .116, .084, true, reed);
          tone(keys, p + 24, when, .45, .021, .091, true);
        });
        keyTone(keys, bass + 12, start, .087, 2.7);
        break;
      }
      case 'battle':
        for (const i of cadence ? [0, 2, 4, 6, 7] : [0, 3, 4.5, 6]) {
          drum(dry, at(i), i ? .178 : .245);
          tone(dry, bass, at(i), .62, .153, .022);
        }
        for (let i = 0; i < 8; i++) {
          const p = [a, b, c, a, d, c, b, c][i];
          tone(keys, p, at(i), .352, .118, .034, true, bow);
          tone(i % 2 ? right : left, p + 12, at(i), .26, .057, .025);
          brush(right, at(i + .5), i % 2 ? .057 : .039);
        }
        for (const i of [2, 6]) {
          brush(left, at(i), .218);
          brush(right, at(i + .025), .108);
          tone(dry, 51, at(i), .24, .132, .004, false, bow);
        }
        horn(odd ? c : d, at(odd ? 0 : 3), 1.12, .064);
        break;
      case 'honors':
        drum(dry, start, .184);
        drum(dry, at(4), .127);
        brush(left, at(4), .1);
        [a, c, d].forEach((p, i) => {
          horn(p, at([0, 2, 3][i]), [1.32, .61, 1.91][i], [.067, .055, .068][i]);
        });
        [a, b, c, d].forEach((p, i) => keyTone(keys, p + 12, at(4 + i * .5), .085, 1.67));
        bell((odd ? b : a) + 24, at(6), .059, 2.15);
        break;
      case 'farewell':
        keyTone(keys, bass + 12, start, .145, 3.9);
        [c, b, a].forEach((p, i) => {
          keyTone(keys, p + 12, at([.08, 2.52, 4.51][i]), .137 - i * .02, 3.54);
          tone(i === 1 ? left : right, p, at(i * 2), 3.86, .043, 1.15, true);
        });
        if (cadence) bell(d + 12, at(6), .049, 2.95);
        break;
    }
  };
}
