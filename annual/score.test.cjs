// Run with node --test annual/score.test.cjs. No downloaded modules or audio output.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

const source = ['score.js', 'movements.js', 'soundtrack.js']
  .map((file) => readFileSync(join(__dirname, 'viewer', 'audio', file), 'utf8')).join('\n');
const modes = JSON.parse(readFileSync(join(__dirname, 'assets', 'modes.json'), 'utf8')).Modes;

// Inspect the notes sent to Web Audio before any waveform is rendered.
async function schedule(key, movement = 'theme') {
  const notes = [];
  let context;
  class OfflineAudioContext {
    constructor(channels, frames, rate) {
      context = this;
      this.destination = { context: this };
      this.duration = frames / rate;
      assert.equal(channels, 2);
    }
    createGain() { return { gain: {}, context: this, connect: (node) => node }; }
    createDelay() { return { ...this.createGain(), delayTime: {} }; }
    createStereoPanner() { return { ...this.createGain(), pan: {} }; }
    createPeriodicWave() { return {}; }
    startRendering() { return this.duration; }
  }
  const realm = vm.createContext({ view: { Key: key }, modeTheme: {}, OfflineAudioContext,
    movement, t: (zh, en) => en, note: (bus, ...args) => notes.push(args.slice(0, 6)) });
  vm.runInContext(source, realm);
  assert.equal(context, undefined, 'loading a report must be silent');
  const title = movement === 'theme' ? 'scoreTitle()' : 't(...movements[movement].title)';
  const english = vm.runInContext(title, realm);
  realm.t = (zh) => zh;
  const chinese = vm.runInContext(title, realm);
  const duration = await vm.runInContext(`
    tone = note;
    drum = (bus, at, level) => note(bus, 46, at, .53, level, .006);
    brushPlayer = () => (bus, at, level) => note(bus, 99, at, .19, level, .001);
    renderScore(movement);
  `, realm);
  return { english, chinese, duration, notes };
}

test('ARAM-130 all modes have distinct localized scores on the chapter clock', async () => {
  const keys = ['all', ...modes.map((mode) => mode.Key)];
  const scores = await Promise.all(keys.map((key) => schedule(key)));
  for (const language of ['english', 'chinese']) {
    assert.equal(new Set(scores.map((s) => s[language])).size, keys.length);
  }
  assert.equal(new Set(scores.map((s) => JSON.stringify(s.notes))).size, keys.length);
  for (const { notes, duration, english, chinese } of scores) {
    assert.ok(english && chinese && english !== chinese);
    assert.equal(duration, 57.6);
    assert.ok(notes.length > 200);
    for (const [pitch, at, length, level, attack] of notes) {
      assert.ok(pitch > 0 && at >= 0 && at < duration && level > 0 && level <= .2);
      assert.ok(attack > 0 && attack < length && length < 6.4);
    }
    const tail = (start) => notes.filter(([, at]) => at >= start && at < start + 6.4)
      .map(([pitch, at, ...envelope]) => [pitch, Math.round((at - start) * 24000), ...envelope]);
    assert.deepEqual(tail(0), tail(51.2), english + ' must repeat its last two bars in the preroll');
  }
});

test('ARAM-130 unknown views use the original fallback arrangement', async () => {
  assert.deepEqual(await schedule('constructor'), await schedule('other'));
});

test('ARAM-202 all arrangements retain their own voice in all nine movements and repeat their tails', async () => {
  const keys = ['all', ...modes.map((mode) => mode.Key)];
  const movements = ['theme', 'memory', 'heroes', 'craft', 'play', 'friends', 'battle', 'honors', 'farewell'];
  const signatures = new Set();
  for (const key of keys) {
    const titles = new Set();
    for (const movement of movements) {
      const { english, chinese, duration, notes } = await schedule(key, movement);
      assert.equal(duration, 57.6);
      titles.add(english);
      titles.add(chinese);
      assert.ok(notes.length > 200);
      for (const [pitch, at, length, level, attack] of notes) {
        assert.ok(pitch > 0 && at >= 0 && at < duration && level > 0 && level <= .25);
        assert.ok(attack > 0 && attack < length && length + 1.46 < 6.4);
      }
      const bars = (start) => notes.filter(([, at]) => at >= start && at < start + 6.4)
        .map(([pitch, at, ...rest]) => [pitch, Math.round((at - start) * 24000), ...rest]);
      assert.deepEqual(bars(0), bars(51.2), key + ' ' + movement);
      signatures.add(JSON.stringify(notes));
    }
    assert.equal(titles.size, movements.length * 2);
  }
  assert.equal(signatures.size, keys.length * movements.length);
});

test('ARAM-203 fade on an eighth at the same bar position across loop boundaries', () => {
  const realm = vm.createContext({ view: { Key: 'all' }, modeTheme: {} });
  vm.runInContext(source, realm);
  for (const elapsed of [0, .38, 6.39, 51.18, 51.19, 51.2, 102.389, 4523.247]) {
    const { at, offset, duration } = vm.runInContext(`scoreChange(9 + ${elapsed}, 9)`, realm);
    assert.ok(at - 9 >= elapsed + .01499 && at - 9 <= elapsed + .41501);
    assert.ok(Math.abs((at - 9) / .4 - Math.round((at - 9) / .4)) < 1e-8);
    assert.ok(offset >= 6.4 && offset < 57.6);
    const loops = (at - 9 - offset + 6.4) / 51.2;
    assert.ok(Math.abs(loops - Math.round(loops)) < 1e-8);
    assert.equal(duration, .8);
  }
});
