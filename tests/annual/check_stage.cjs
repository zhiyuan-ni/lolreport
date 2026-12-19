// Run with Node.js, Playwright and local Chrome. All rendering is offline.
// node tests/annual/check_stage.cjs <private-report.html> <output-folder> [id,id,...]
const { chromium } = require('playwright');
const { mkdirSync, writeFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');

async function inspect(page, selection) {
  return page.evaluate((ids) => {
    if (data.Anonymous || !data.IdleLibrary) throw Error('A private report with a local model index is required');
    const list = Object.keys(data.IdleLibrary.Files).map(Number);
    const T = sceneEngine ||= loadSceneEngine();
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:224px;height:224px;--stage-anchor:.5';
    document.body.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw Error('WebGL 2 unavailable');
    // Keep the production camera, lights, shadow pass and material code. Isolate
    // the actor for silhouette checks after capturing the complete composition.
    let actor, renderer, scene, camera;
    const load = localModel;
    localModel = async (...args) => (actor = await load(...args));
    sceneEngine = { ...T, WebGLRenderer: class extends T.WebGLRenderer {
      constructor(options) {
        super(options);
        renderer = this;
        const draw = this.render;
        this.render = (s, c) => { scene = s; camera = c; draw.call(this, s, c); };
      }
    }};
    const stage = createStage(canvas, () => { throw Error('Lost WebGL context'); }, list[0]);
    const sheet = document.createElement('canvas');
    sheet.width = 224 * 5;
    sheet.height = 248 * 4;
    const ctx = sheet.getContext('2d');
    const pixels = new Uint8Array(224 * 224 * 4);
    function measure() {
      renderer.render(scene, camera);
      gl.readPixels(0, 0, 224, 224, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let left = 224, right = 0, top = 224, bottom = 0, sum = 0, count = 0, border = 0;
      for (let k = 0; k < pixels.length; k += 4) {
        if (pixels[k + 3] < 128) continue;
        const x = k / 4 % 224, y = 223 - Math.floor(k / 896);
        if (!x || !y || x === 223 || y === 223) border++;
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
        sum += pixels[k] * .2126 + pixels[k + 1] * .7152 + pixels[k + 2] * .0722;
        count++;
      }
      return { bounds: [left, top, right, bottom], count, border, luminance: Math.round(sum / count) };
    }
    window.checkPortraits = async (group) => {
      const results = [];
      ctx.fillStyle = '#102133'; ctx.fillRect(0, 0, sheet.width, sheet.height);
      for (const [i, id] of group.entries()) {
        const name = data.ChampionArt[id];
        const hidden = [];
        try {
          await stage.prepare(id);
          stage.lens('full', '', true);
          const x = i % 5 * 224, y = Math.floor(i / 5) * 248;
          ctx.drawImage(canvas, x, y);
          const keep = new Set();
          actor.object.traverse((part) => keep.add(part));
          scene.traverseVisible((part) => {
            if (!keep.has(part) && (part.isMesh || part.isSprite || part.isPoints)) hidden.push(part);
          });
          for (const part of hidden) part.visible = false;
          const poses = [measure()];
          for (const direction of [-1, 1]) {
            stage.lens('full', 'cover', true, direction);
            for (const part of hidden) part.visible = false;
            poses.push(measure());
          }
          stage.lens('full', '', true);
          for (const part of hidden) part.visible = false;
          for (const side of [-1, 1]) {
            actor.pose(.5, side, side, .57);
            poses.push(measure());
          }
          stage.lens('orbit', '', true);
          for (const part of hidden) part.visible = false;
          for (const angle of [Math.PI / 2, Math.PI]) {
            camera.parent.rotation.y = angle;
            poses.push(measure());
          }
          if (gl.isContextLost() || !actor.clip || !actor.motion.has('spell') || !actor.motion.has('dance')) {
            throw Error('Missing context or clip');
          }
          const flagged = poses.some((p) => p.border || p.count < 190 || p.luminance < 18 || p.luminance > 225);
          const [l, t, r, b] = poses[0].bounds;
          const offset = Math.max(Math.abs(l + r - 223), Math.abs(t + b - 223)) / 2;
          const review = flagged || offset > 24 || Math.max(r - l, b - t) < 70;
          results.push({ id, name, review, poses });
          ctx.fillStyle = review ? '#ffae59' : '#f5f7fb';
          ctx.font = '13px Arial';
          ctx.fillText(id + '  ' + name, x + 10, y + 238);
        } catch (e) {
          results.push({ id, name, review: true, error: String(e.message).slice(0, 100) });
        } finally {
          for (const part of hidden) part.visible = true;
        }
      }
      return { results, png: sheet.toDataURL('image/png').split(',')[1] };
    };
    return ids || list;
  }, selection);
}

async function main() {
  const [, , report, folder, subset] = process.argv;
  if (!report || !folder) throw Error('Pass a private report and an output folder');
  mkdirSync(folder, { recursive: true });
  const errors = [], results = [];
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
    page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push('External request'); });
    await page.goto(pathToFileURL(report).href + '#page=overview&masked=1');
    await page.waitForSelector('.year-cover');
    const toggle = page.locator('.top [data-rigs][aria-pressed=true]');
    if (await toggle.count()) await toggle.first().click();
    const ids = await inspect(page, subset ? subset.split(',').map(Number) : null);
    for (let i = 0; i < ids.length; i += 20) {
      const { results: rows, png } = await page.evaluate((ids) => checkPortraits(ids), ids.slice(i, i + 20));
      results.push(...rows);
      writeFileSync(path.join(folder, 'sheet-' + i + '.png'), Buffer.from(png, 'base64'));
      writeFileSync(path.join(folder, 'measurements.json'), JSON.stringify(results));
      console.log('Checked', results.length, 'Review', rows.filter((r) => r.review).map((r) => r.id));
      if (errors.length) throw Error(errors[0]);
    }
    assert.ok(ids.length && results.every((r) => !r.review), 'Inspect flagged portraits on the contact sheets');
  } finally { await browser.close(); }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
