// The private report requests just one local spell pack on the first cast.
// The packet contains inert curves, geometry and PNGs. No resource URLs.
function effectFile(id) {
  if (data.Anonymous || !idleFile(id)) return;
  const name = data.IdleLibrary?.Effects?.Files?.[id];
  if (name?.startsWith(id + '-') && /^\d+-[a-f0-9]{16}\.html$/.test(name)) return name;
}

// A reproducible sample keeps a held frame still and a replay repeatable.
function particleValue(curve, component, t, fallback, seed) {
  if (curve == null) return fallback;
  const at = (point) => Number.isFinite(point) ? point : point?.[component] ?? fallback;
  if (!curve.v) return at(curve);
  const { t: times, v: values, random } = curve;
  let i = 0;
  while (i + 1 < times.length && times[i + 1] <= t) i++;
  let value = at(values[i]);
  if (i + 1 < times.length && times[i + 1] > times[i]) {
    const mix = Math.max(0, (t - times[i]) / (times[i + 1] - times[i]));
    value += (at(values[i + 1]) - value) * mix;
  }
  const range = random?.[component];
  if (range?.length) {
    const f = ((seed + component * .618034) % 1) * (range.length - 1);
    const k = Math.floor(f);
    value *= range[k] + ((range[k + 1] ?? range[k]) - range[k]) * (f - k);
  }
  return value;
}

// A static mesh may have different texture coordinates at a shared vertex.
// The converter writes XYZUV per corner, in triangle order.
function particleMesh(T, bytes) {
  if (!bytes?.byteLength || bytes.byteLength % 60 || bytes.byteLength > 8192 * 60) throw new Error('Invalid effect mesh');
  const src = new Float32Array(bytes), xyz = [], uv = [];
  if (!src.every(Number.isFinite)) throw new Error('Invalid effect coordinates');
  for (let i = 0; i < src.length; i += 5) {
    xyz.push(src[i], src[i + 1], src[i + 2]);
    uv.push(src[i + 3], src[i + 4]);
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  mesh.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  mesh.computeBoundingSphere();
  return mesh;
}

async function spellAssets(T, raw, clip, signal) {
  if (raw.length > 8 * 1024 * 1024) throw new Error('Effect page too large');
  const pack = JSON.parse(raw);
  if (!clip || pack.clip !== clip.name || !pack.system || !pack.emitters?.length ||
      pack.emitters.length > 24 || pack.meshes?.length > 24 || pack.textures?.length > 24)
    throw new Error('Unmatched effect pack');
  const images = [], meshes = [];
  let pixelBudget = 8 * 1024 * 1024;
  function dispose() {
    for (const image of images) image.close();
    for (const mesh of meshes) mesh.dispose();
  }
  try {
    for (const encoded of pack.textures) {
      if (signal.aborted) throw new Error('Cancelled effect');
      if (!encoded.startsWith('iVBORw0KGgo')) throw new Error('Invalid effect texture');
      const blob = modelBlob(encoded);
      const header = new DataView(await blob.slice(0, 24).arrayBuffer());
      const width = header.getUint32(16), height = header.getUint32(20);
      pixelBudget -= width * height;
      if (!width || !height || width > 2048 || height > 2048 || pixelBudget < 0) throw new Error('Invalid effect dimensions');
      const pixels = await createImageBitmap(blob, { imageOrientation: 'flipY', colorSpaceConversion: 'none' });
      images.push(pixels);
      if (signal.aborted) throw new Error('Cancelled effect');
    }
    for (const encoded of pack.meshes) {
      if (signal.aborted) throw new Error('Cancelled effect');
      meshes.push(particleMesh(T, await modelBlob(encoded).arrayBuffer()));
    }
    for (const layer of pack.emitters) {
      if (!images[layer.texture] || (layer.mesh != null && !meshes[layer.mesh])) throw new Error('Missing effect resource');
    }
    return { pack, images, meshes, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

// A black texel on an additive layer contributes no light. It must not
// make the transparent canvas opaque over the underlying illustration.
function particleCoverage(shader) {
  const premultiply = '#include <premultiplied_alpha_fragment>';
  // The bundled sprite shader ends after fog. Mesh materials already
  // include the premultiplication chunk.
  if (!shader.fragmentShader.includes(premultiply)) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n' + premultiply);
  }
  shader.fragmentShader = shader.fragmentShader.replace(premultiply, premultiply + `
    gl_FragColor.a = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)) * 0.6;
  `);
}

// Feather the outer edge of free-facing particles. UVs from a mesh or a
// scrolling atlas are not suitable for this mask, so pass the raw corners.
function particleSprite(shader) {
  particleCoverage(shader);
  const uv = 'varying vec2 particleUv;\n';
  shader.vertexShader = uv + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nparticleUv = uv;');
  shader.fragmentShader = uv + shader.fragmentShader.replace('#include <map_fragment>', `
    #include <map_fragment>
    vec2 edge = smoothstep(vec2(0.0), vec2(0.23), min(particleUv, 1.0 - particleUv));
    diffuseColor.a *= edge.x * edge.y;
  `);
}

function spellLayer(T, model, assets) {
  const { pack, images, meshes } = assets;
  const root = model.object, height = 5.2 / root.scale.x;
  const group = new T.Group(), anchor = new T.Vector3();
  const moving = /_mis(sile)?(?:_|$)/i.test(pack.system);
  const beam = pack.emitters.some((e) => e.type === 'beam');
  const bone = root.getObjectByName(pack.bone || (beam ? 'R_Hand' : 'R_Buffbone_Glb_Hand_Loc'));
  const target = new T.Vector3(-.48 * height, .09 * height, .13 * height);
  const layers = [], textures = new Map();
  const emitter = { position: anchor, color: new T.Color(model.portrait?.profile.accent ?? 0x7adeff) };
  const rad = Math.PI / 180;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const sample = particleValue;
  // Use the most saturated authored tint for the light spill. White
  // sprites carry their color in the texture and use the portrait accent.
  let contrast = .22;
  for (const e of pack.emitters) {
    const rgb = [0, 1, 2].map((i) => clamp(sample(e.birthColor, i, 0, 1, .5) * sample(e.color, i, .3, 1, .5), 0, 3));
    const peak = Math.max(...rgb), difference = peak - Math.min(...rgb);
    if (difference > contrast) {
      emitter.color.setRGB(...rgb.map((v) => .04 + .96 * v / peak));
      contrast = difference;
    }
  }
  // In the game the camera looks down on the ground. Tilt ground planes
  // toward the report camera and fit area spells inside the portrait.
  const quad = new T.BufferGeometry();
  quad.setAttribute('position', new T.Float32BufferAttribute([-.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0], 3));
  quad.setAttribute('uv', new T.Float32BufferAttribute([0,0, 1,0, 1,1, 0,1], 2));
  quad.setIndex([0,1,2, 0,2,3]);
  const span = (e) => {
    const diameter = meshes[e.mesh]?.boundingSphere.radius * 2 || 1;
    return Math.abs(sample(e.birthScale0, 0, 0, 1, .5)) * diameter;
  };
  const largest = Math.max(1, ...pack.emitters.filter((e) => e.isGroundLayer).map(span));
  const groundScale = Math.min(1, height * 1.4 / largest);
  const clipSeconds = model.motion.cast.duration;
  const begin = clamp(pack.start || 0, 0, clipSeconds * .8);
  const windowSize = Math.max(.25, clipSeconds - begin);
  const end = Math.max(...pack.emitters.map((e) => (e.timeBeforeFirstEmission || 0) +
    Math.min(2.5, (e.isSingleParticle ? 0 : e.lifetime || .1) + sample(e.particleLifetime, 0, 0, .5, .5))));
  const period = clamp(end, .35, Math.max(windowSize, 2.5));
  // Local time drives spawn, atlas frames, transforms and fades together.
  // Reserve capacity for every layer, even on high-rate emitters.
  const budget = Math.max(3, Math.floor(96 / pack.emitters.length));
  for (const [index, e] of pack.emitters.entries()) {
    const start = Math.max(0, e.timeBeforeFirstEmission || 0), single = !!e.isSingleParticle;
    const lifetime = clamp(e.lifetime || period, .01, period);
    const births = [];
    let birth = start;
    while (birth < start + lifetime && birth < period && births.length < 100) {
      const t = (birth - start) / lifetime;
      const seed = ((index + 1) * .414214 + (births.length + 1) * .618034) % 1;
      const life = clamp(sample(e.particleLifetime, 0, t, .45, seed), .04, 8);
      births.push({ birth, t, seed, life });
      if (single) break;
      const rate = sample(e.rate, 0, t, 1, seed);
      birth += Math.max(1 / Math.max(rate, .01), life / budget, .012);
    }
    const pool = [];
    function spawn() {
      let texture = textures.get(e.texture);
      if (!texture) {
        texture = new T.Texture(images[e.texture]);
        texture.needsUpdate = true;
        textures.set(e.texture, texture);
      }
      const map = e.texDiv || e.birthUvScrollRate ? texture.clone() : texture;
      if (e.birthUvScrollRate) map.wrapS = map.wrapT = 1000; // THREE.RepeatWrapping
      const geometry = meshes[e.mesh];
      const solid = e.blendMode === 3;
      const options = { map, transparent: true, depthWrite: false, toneMapped: false };
      if (!solid) Object.assign(options, { blending: T.AdditiveBlending, premultipliedAlpha: true });
      const part = geometry || e.isGroundLayer
        ? new T.Mesh(geometry || quad, new T.MeshBasicMaterial({ ...options, side: T.DoubleSide }))
        : new T.Sprite(new T.SpriteMaterial(options));
      if (!solid) part.material.onBeforeCompile = geometry ? particleCoverage : particleSprite;
      part.material.forceSinglePass = true;
      group.add(part);
      pool.push(part);
      return part;
    }
    function pose(part, p, age, fade) {
      const { seed, t, life } = p, u = age / life;
      const birthAt = (curve, axis, fallback) => sample(curve, axis, t, fallback, seed);
      const now = (curve, axis, fallback) => sample(curve, axis, u, fallback, seed);
      const material = part.material;
      const channel = (i) => clamp(birthAt(e.birthColor, i, 1) * now(e.color, i, 1), 0, 3);
      material.color.setRGB(channel(0), channel(1), channel(2));
      const gain = e.blendMode === 3 ? 1 : e.isGroundLayer ? .98 : e.blendMode === 1 ? .38 : .68;
      material.opacity = clamp(channel(3) * gain * fade * Math.min(1, (1 - u) * 7), 0, 1);
      const map = material.map, cols = e.texDiv?.[0] || 1, rows = e.texDiv?.[1] || 1;
      const count = Math.max(1, e.numFrames || cols * rows);
      const frame = Math.floor(birthAt(e.startFrame, 0, 0) + (e.isRandomStartFrame ? seed * count : 0)
        + age * birthAt(e.frameRate, 0, 0)) % count;
      map.repeat.set(1 / cols, 1 / rows);
      map.offset.set((frame % cols) / cols + birthAt(e.birthUvScrollRate, 0, 0) * age,
        1 - (Math.floor(frame / cols) + 1) / rows - birthAt(e.birthUvScrollRate, 1, 0) * age);
      const ground = !!e.isGroundLayer, mesh = meshes[e.mesh], ray = e.type === 'ray';
      const unit = ground ? groundScale : moving && !mesh ? .7 : 1;
      const size = (i) => {
        if (e.isUniformScale) i = 0;
        return unit * birthAt(e.birthScale0, i, mesh ? 1 : 50) * now(e.scale0, i, 1);
      };
      const move = (i) => unit * clamp(birthAt(e.offset, i, 0) + birthAt(e.translation, i, 0)
        + age * (birthAt(e.birthVelocity, i, 0) + .5 * age * birthAt(e.birthAcceleration, i, 0)), -height * .45, height * .45);
      const angle = (i) => rad * (birthAt(e.birthRotation0, i, 0) + age * birthAt(e.birthRotationalVelocity0, i, 0))
        + now(e.rotation0, i, 0);
      const theta = angle(ground || ray ? 1 : 2) + (e.radius ? seed * Math.PI * 2 : 0);
      const reach = ray ? Math.abs(size(1)) * .35 : unit * birthAt(e.radius, 0, 0);
      if (ground) part.position.set(0, -height * .22, -height * .12);
      else part.position.copy(anchor);
      part.position.x += move(0) + Math.sin(theta) * reach;
      part.position.y += move(1) + Math.cos(theta) * reach * (ground ? .53 : 1);
      part.position.z += move(2) - (ground ? Math.cos(theta) * reach * .85 : 0);
      if (mesh) {
        part.scale.set(size(0), size(1), size(2));
        const extent = mesh.boundingSphere.radius * Math.max(Math.abs(size(0)), Math.abs(size(1)), Math.abs(size(2)));
        if (extent > height * .84) part.scale.multiplyScalar(height * .84 / extent);
        part.rotation.set(angle(0) + (ground ? .48 : 0), angle(1), angle(2));
      } else {
        const width = Math.min(height * 1.8, Math.abs(size(0)));
        const length = Math.min(height * 1.8, Math.abs(size(1)) || width);
        part.scale.set(width, length, 1);
        if (ground) part.rotation.set(-1.09, 0, theta);
        else material.rotation = theta;
        if (e.type === 'beam') {
          part.position.x -= height * .28;
          part.scale.set(height * .76, clamp(width * .2, 2, height * .18), 1);
        }
      }
      part.visible = true;
    }
    layers.push((time, fade) => {
      let active = 0;
      for (const p of births) {
        const age = time - p.birth;
        if (age < 0 || active >= budget) break;
        if (age >= p.life) continue;
        pose(pool[active++] || spawn(), p, age, fade);
      }
      for (; active < pool.length; active++) pool[active].visible = false;
    });
  }
  group.visible = false;
  root.add(group);
  return {
    system: pack.system,
    get emitter() { return group.visible ? emitter : null; },
    update(progress) {
      const phase = (progress * clipSeconds - begin) / windowSize;
      group.visible = phase >= 0 && phase < 1;
      if (!group.visible) return;
      if (bone) root.worldToLocal(bone.getWorldPosition(anchor)).clampLength(0, height * .47);
      else anchor.set(-.22 * height, 0, .06 * height);
      if (moving) {
        // The report has no target coordinates. Keep the missile inside the portrait.
        anchor.lerp(target, Math.sin(phase * Math.PI));
      }
      const fade = Math.min(1, (1 - phase) * 7, phase * 25);
      for (const layer of layers) layer(phase * period, fade);
    },
    dispose() {
      root.remove(group);
      for (const child of group.children) {
        child.material.map.dispose();
        child.material.dispose();
      }
      for (const texture of textures.values()) texture.dispose();
      quad.dispose();
      assets.dispose();
    },
  };
}

// Delay only the special cue while the first pack is decoding. Changing
// chapters invalidates pending work. Missing effects never block the model.
function spellPlayer(T, model, file, canvas) {
  let request, queued, layer, unavailable = false;
  const motion = model.motion;
  async function prepare() {
    const controller = request = new AbortController();
    try {
      const raw = await readStagePage(data.IdleLibrary.Effects.Base, file, controller.signal, 950);
      const assets = await spellAssets(T, raw, motion.cast, controller.signal);
      if (controller.signal.aborted) { assets.dispose(); return; }
      try { layer = spellLayer(T, model, assets); }
      catch (error) { assets.dispose(); throw error; }
    } catch {
      if (!controller.signal.aborted) unavailable = true;
    } finally {
      if (request === controller) request = null;
    }
  }
  function stop() {
    request?.abort();
    request = queued = null;
    layer?.update(-1);
    delete canvas.dataset.effect;
  }
  return {
    stop,
    get emitter() { return layer?.emitter; },
    dispose() { stop(); layer?.dispose(); },
    cue(name, delay = 0) {
      stop();
      if (name === 'spell' && !layer && !unavailable) {
        queued = { delay };
        motion.cue('idle');
      } else motion.cue(name, delay);
    },
    advance(dt) {
      if (!queued || !dt) return;
      if (!layer && !unavailable) {
        if (!request) prepare();
        queued.delay = Math.max(0, queued.delay - dt);
        return;
      }
      motion.cue('spell', queued.delay);
      queued = null;
    },
    paint() {
      if (!layer) return;
      try {
        layer.update(motion.progress);
        if (motion.progress < 0) {
          if (canvas.dataset.effect) delete canvas.dataset.effect;
        } else if (canvas.dataset.effect !== layer.system) canvas.dataset.effect = layer.system;
      } catch {
        layer.dispose();
        layer = null;
        unavailable = true;
        delete canvas.dataset.effect;
      }
    },
  };
}
