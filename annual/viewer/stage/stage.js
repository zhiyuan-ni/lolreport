// The engine factory is evaluated only when the viewer is opened.
let sceneEngine;

// A GLB must carry all its own geometry and images. No URI resolution or fetch.
function checkModel(buffer) {
  const view = new DataView(buffer);
  const number = (start) => view.getUint32(start, true);
  if (buffer.byteLength < 28 || number(0) !== 0x46546c67 ||
      number(4) !== 2 || number(8) !== buffer.byteLength || number(16) !== 0x4e4f534a) return false;
  const bin = 20 + number(12);
  if (bin + 8 > buffer.byteLength || number(bin + 4) !== 0x004e4942 || bin + 8 + number(bin) !== buffer.byteLength)
    return false;
  try {
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, number(12))));
    return meta.asset?.version === '2.0' && meta.buffers?.length === 1 &&
      !('uri' in meta.buffers[0]) && meta.buffers[0].byteLength <= number(bin) &&
      meta.meshes?.length > 0 && meta.nodes?.length > 0 && meta.nodes.length <= 2048 &&
      (meta.images || []).every((image) => !('uri' in image) && Number.isInteger(image.bufferView) &&
        ['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType)) &&
      (meta.extensionsRequired || []).every((ext) => ['KHR_materials_unlit', 'KHR_texture_transform',
        'KHR_mesh_quantization', 'EXT_texture_webp'].includes(ext));
  } catch {
    return false;
  }
}

function releaseModel(object) {
  const resources = new Set();
  object.traverse((node) => {
    if (node.geometry) resources.add(node.geometry);
    if (node.skeleton) resources.add(node.skeleton);
    if (node.shadow) resources.add(node.shadow);
    if (!node.material) return;
    for (const material of [].concat(node.material)) {
      resources.add(material);
      for (const v of Object.values(material)) if (v?.isTexture) resources.add(v);
    }
  });
  for (const item of resources) {
    if (item.isTexture) item.image?.close?.();
    item.dispose();
  }
}

// Bounds of everything the clip shows: poses sampled across its length, or the
// current pose without a clip. Each pose reads a sparse, shifting vertex subset so
// large models stay fast. Sampling uses its own mixer and restores the pose after.
function motionBounds(T, root, clip, { samples = 24, budget = 6000, ground = -Infinity, basis } = {}) {
  const bounds = new T.Box3(), point = new T.Vector3(), meshes = [];
  let clipped = false;
  root.traverseVisible((node) => { if (node.isMesh && node.geometry?.getAttribute('position')) meshes.push(node); });
  const total = meshes.reduce((sum, mesh) => sum + mesh.geometry.getAttribute('position').count, 0);
  const step = Math.max(1, Math.ceil(total / budget));
  const mixer = clip ? new T.AnimationMixer(root) : null;
  if (mixer) mixer.clipAction(clip).play();
  const poses = mixer ? samples : 1;
  for (let s = 0; s < poses; s++) {
    if (mixer) mixer.setTime(poses > 1 ? clip.duration * s / (poses - 1) : 0);
    root.updateMatrixWorld(true);
    for (const mesh of meshes) {
      const count = mesh.geometry.getAttribute('position').count;
      for (let i = s % step; i < count; i += step) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        if (point.y < ground) clipped = true;
        else bounds.expandByPoint(basis ? point.applyQuaternion(basis) : point);
      }
    }
  }
  if (mixer) {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.updateMatrixWorld(true);
  }
  if (clipped && !bounds.isEmpty()) bounds.min.y = Math.min(bounds.min.y, ground);
  return bounds.isEmpty() ? bounds.setFromObject(root, true) : bounds;
}

// Scale a model of the given size to the stage: its height, the widest it looks
// while pose() turns it (up to .18 + .17 + .37 rad), and a depth that keeps the
// side facing the camera at a comfortable distance.
function modelScale(size) {
  const turn = .72;
  const width = Math.atan2(size.z, size.x) <= turn ? Math.hypot(size.x, size.z)
    : size.x * Math.cos(turn) + size.z * Math.sin(turn);
  return Math.min(7.5 / width, 5.2 / size.y, 7 / size.z);
}

function modelBlob(encoded) {
  if (Uint8Array.fromBase64) return new Blob([Uint8Array.fromBase64(encoded)]);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes]);
}

// Only the private game cache has semantic clips. Keep the idle running
// underneath so a single cast can blend back into a moving pose.
function championMotion(T, asset, mixer, object, pivot) {
  const [idle, ...extras] = asset.animations;
  const clips = {
    spell: extras.find((a) => /spell/i.test(a.name) && a.duration > 0),
    dance: extras.find((a) => /dance/i.test(a.name) && a.duration > 0),
  };
  const resting = mixer.clipAction(idle);
  // Props can travel hundreds of body lengths. Keep the idle framing and
  // follow the torso only when a leap or dash carries it beyond the stage.
  const scale = object.scale.x, center = pivot.position.clone();
  let torso;
  asset.scene.traverse((node) => {
    if (!torso && node.isBone && /^(pelvis|waist|spine_?0?1?|hip|chest)(?:_skn)?$/i.test(node.name)) torso = node;
  });
  torso ||= asset.scene.getObjectByName('Root');
  mixer.update(0);
  const point = new T.Vector3();
  const position = () => pivot.worldToLocal(torso.getWorldPosition(point));
  const origin = torso && position().clone();
  let action, duration, elapsed = 0, kind = 'idle';
  function cue(next, delay = 0) {
    action?.stop();
    action = null;
    resting.setEffectiveWeight(1);
    kind = 'idle';
    pivot.position.copy(center);
    object.scale.setScalar(scale);
    const clip = clips[next];
    if (clip) {
      action = mixer.clipAction(clip).reset().setEffectiveWeight(0).startAt(mixer.time + delay).play();
      // Give short casts time to read without changing their keyframes.
      duration = next === 'spell' ? Math.max(1.25, clip.duration) : Infinity;
      action.setEffectiveTimeScale(next === 'spell' ? clip.duration / duration : 1);
      elapsed = -delay;
      kind = next;
    }
  }
  return {
    cue,
    cast: clips.spell,
    get progress() { return this.action === 'spell' ? elapsed / duration : -1; },
    has: (name) => name === 'idle' || !!clips[name],
    get action() { return elapsed > 0 ? kind : 'idle'; },
    get clip() { return clips[this.action]?.name || idle.name; },
    get pulse() { return this.action === 'spell' ? Math.sin(Math.PI * elapsed / duration) ** 2 : 0; },
    update(dt) {
      let weight = 0;
      if (action) {
        elapsed += dt;
        if (elapsed >= duration) cue('idle');
        else {
          weight = Math.max(0, Math.min(1, elapsed / .14, (duration - elapsed) / .2));
          action.setEffectiveWeight(weight);
          resting.setEffectiveWeight(1 - weight);
        }
      }
      mixer.update(dt);
      if (weight) {
        object.scale.setScalar(scale * (1 - .12 * weight));
        if (torso) {
          const travel = position().sub(origin);
          const follow = Math.max(0, 1 - .85 / (scale * travel.length()));
          pivot.position.copy(center).addScaledVector(travel, -follow);
        }
      }
    },
  };
}

// The old Vex export uses the eye mask as Body's base color. The hidden
// Shadow material still references the full atlas. Fix the in-memory
// reference before GLTFLoader decides which images to decode.
function restoreVexAtlas(doc) {
  const materials = doc.materials || [];
  if (!materials.some((m) => m.name === 'EyeDefault') ||
      !doc.nodes.some((n) => n.name === 'VFXUlt_Head')) return;
  const color = (name) => materials.find((m) => m.name === name)?.pbrMetallicRoughness?.baseColorTexture;
  const body = color('Body'), atlas = color('Shadow');
  if (body && atlas && doc.textures?.[atlas.index]) body.index = atlas.index;
}

// Lissandra alternates two banks of ice during her dance. Clip the
// animated vertices at ground level in the rig's space, before the
// viewer scales or turns the portrait. Both banks remain animated.
function iceGround(shader) {
  const varying = 'varying float iceHeight;\n';
  shader.vertexShader = varying + shader.vertexShader.replace('#include <skinning_vertex>',
    '#include <skinning_vertex>\niceHeight = transformed.y;');
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <clipping_planes_fragment>',
    '#include <clipping_planes_fragment>\nif (iceHeight < 0.0) discard;');
}

async function localModel(T, file, boilerGlow, original = false, id) {
  const bytes = await file.arrayBuffer();
  if (!checkModel(bytes)) throw new Error('Expected a self-contained GLB 2.0 file');
  const manager = new T.LoadingManager();
  manager.setURLModifier(() => { throw new Error('External resources are disabled'); });
  const loader = new T.GLTFLoader(manager);
  // Decode from the BIN chunk directly. The report always keeps connect-src 'none'.
  let badImage = false;
  loader.register((parser) => {
    restoreVexAtlas(parser.json);
    parser.loadImageSource = async (id) => {
      try {
        const image = parser.json.images[id];
        const blob = new Blob([await parser.getDependency('bufferView', image.bufferView)], { type: image.mimeType });
        const pixels = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
        const texture = new T.Texture(pixels);
        texture.needsUpdate = true;
        return texture;
      } catch (error) {
        badImage = true;
        throw error;
      }
    };
    return { name: 'EmbeddedImages' };
  });
  const asset = await loader.parseAsync(bytes, '');
  const clip = original ? asset.animations[0] :
    asset.animations.find((a) => /idle|stand/i.test(a.name)) || asset.animations[0];
  // Frame the whole clip, so a model that moves while it plays stays in view.
  const ice = asset.parser.json.materials?.some((m) => m.name === 'Lissandra_Model_Lissandra1')
    && asset.scene.getObjectByName('Ice30')?.isBone;
  const object = new T.Group();
  const profile = original && portraitProfile(id);
  if (profile) object.rotation.set(profile.pitch, profile.yaw, 0);
  const basis = profile ? object.quaternion.clone() : null;
  const bounds = motionBounds(T, asset.scene, clip, { ground: ice ? 0 : -Infinity, basis });
  const size = bounds.getSize(new T.Vector3());
  const fit = profile && portraitFit(size, profile);
  const scale = fit ? fit.scale : modelScale(size);
  if (!(scale > 0 && Number.isFinite(scale)) || badImage || (original && !clip)) {
    releaseModel(asset.scene);
    throw new Error('Invalid geometry or image data');
  }
  const mixer = new T.AnimationMixer(asset.scene);
  if (clip) mixer.clipAction(clip).play();
  if (boilerGlow) return boilerStage(T, asset.scene, mixer, boilerGlow);
  const pivot = new T.Group();
  pivot.position.copy(bounds.getCenter(new T.Vector3())).negate();
  if (basis) pivot.position.applyQuaternion(basis.invert());
  pivot.add(asset.scene);
  object.add(pivot);
  object.scale.setScalar(scale);
  if (original) {
    object.position.set(profile.x, profile.y, 0);
    // Keep each atlas shared between the meshes that use it.
    const finishes = new Map();
    asset.scene.traverse((part) => {
      if (!part.isMesh) return;
      part.frustumCulled = false;
      const base = part.material;
      if (!finishes.has(base)) {
        const material = portraitMaterial(T, base, id, ice);
        finishes.set(base, material);
        base.dispose();
      }
      part.material = finishes.get(base);
      part.castShadow = part.receiveShadow = !part.material.transparent && !ice;
    });
  }
  if (ice && !original) asset.scene.traverse((part) => {
    if (part.isSkinnedMesh) part.material.onBeforeCompile = iceGround;
  });
  const motion = original ? championMotion(T, asset, mixer, object, pivot) : null;
  const portrait = original ? { fit, profile, ...portraitAnchor(T, pivot) } : null;
  return {
    object, motion, portrait,
    get clip() { return motion?.clip; },
    pose(time, x, y, dt) {
      if (motion) motion.update(dt);
      else mixer.update(dt);
      if (original) object.rotation.set(profile.pitch + y * .036, profile.yaw + x * .16, 0);
      else object.rotation.set(y * .08, -.18 + Math.sin(.65 * time) * .17 + x * .37, 0);
    },
  };
}

// A small HDR studio reflection map. Broad cool panels and a narrow amber strip
// yield separate highlights on brushed metal, polished edges and glass.
function studioLights(T) {
  const w = 256, h = 128, pixels = new Float32Array(w * h * 4);
  const strips = [
    [.19, .62, .037, .215, 8, 13, 22], [.41, .73, .115, .052, 6, 8, 10],
    [.65, .64, .019, .218, 9, 6, 2], [.85, .58, .024, .17, 9, 14, 16],
    [.78, .19, .18, .032, 2, 1, .6], [.44, .44, .13, .008, 1, 2, 4],
  ];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w, v = j / h, k = (j * w + i) * 4;
    pixels[k] = .086 + v * .2;
    pixels[k + 1] = .117 + v * .32;
    pixels[k + 2] = .18 + v * .62;
    pixels[k + 3] = 1;
    for (const [x, y, a, b, r, g, blue] of strips) {
      const t = 1 / (1 + ((u - x) / a) ** 6 + ((v - y) / b) ** 6);
      pixels[k] += r * t;
      pixels[k + 1] += g * t;
      pixels[k + 2] += blue * t;
    }
  }
  const texture = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.FloatType);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}

function clockSky(T, scene) {
  const halo = new T.Group();
  halo.position.set(0, .07, -5.7);
  halo.scale.setScalar(1.34);
  scene.add(halo);
  const material = new T.MeshStandardMaterial({
    color: 0x935e28, metalness: .81, roughness: .44, emissive: 0xffb03d, emissiveIntensity: 0,
  });
  if (typeof modeTheme !== 'undefined' && !combined) {
    material.color.set(modeTheme.trim).multiplyScalar(.4);
    material.emissive.set(modeTheme.accent);
  }
  for (const [radius, band] of [[2.93, .009], [3.2, .039], [3.27, .01], [3.65, .009]]) {
    halo.add(new T.Mesh(new T.TorusGeometry(radius, band, 6, 160), material));
  }
  const marks = [];
  for (let i = 0; i < 144; i++) {
    const a = i / 144 * 2 * Math.PI;
    const length = i % 12 === 0 ? .27 : i % 3 ? .044 : .124;
    const geo = new T.BoxGeometry(i % 12 ? .016 : .049, length, .027);
    geo.rotateZ(-a);
    const r = 3.16 - .5 * length;
    marks.push(geo.translate(r * Math.sin(a), r * Math.cos(a), .035));
    if (i % 12 === 0) {
      const star = new T.OctahedronGeometry(.088);
      star.scale(.83, 2.25, 1).rotateZ(-a);
      marks.push(star.translate(3.43 * Math.sin(a), 3.43 * Math.cos(a), .036));
    }
  }
  const merged = T.mergeGeometries(marks.map((geo) => geo.index ? geo.toNonIndexed() : geo));
  halo.add(new T.Mesh(merged, material));

  const spot = document.createElement('canvas');
  spot.width = spot.height = 64;
  const ctx = spot.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [p, a] of [[0, 1], [.12, .65], [.35, .15], [1, 0]]) gradient.addColorStop(p, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const glow = new T.CanvasTexture(spot);
  const aura = new T.Sprite(new T.SpriteMaterial({
    map: glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }));
  aura.position.set(0, .35, -4);
  aura.scale.setScalar(9.3);
  scene.add(aura);
  const lamps = [], tint = new T.Color();
  for (const [px, py, size, color] of [[-2.8, 1.95, 4.8, 0x3ebfff], [3.1, -.96, 4, 0xff7629]]) {
    const source = new T.Sprite(new T.SpriteMaterial({
      map: glow, color, transparent: true, depthWrite: false, opacity: .6, blending: T.AdditiveBlending,
    }));
    source.position.set(px, py, -3.1);
    source.scale.setScalar(size);
    scene.add(source);
    lamps.push(source);
  }
  const flecks = [];
  let seed = 41;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let j = 0; j < 3; j++) {
    const geo = new T.BufferGeometry();
    const points = [];
    for (let i = 0; i < 350 / (j + 1); i++) {
      points.push(random() * 18 - 9, random() * 12 - 6, -4 + 2.55 * j + random());
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    const cloud = new T.Points(geo, new T.PointsMaterial({
      map: glow, size: [.052, .117, .19][j], color: [0xbbefff, 0xffc580, 0x76ceff][j],
      transparent: true, depthWrite: false, opacity: [.85, .87, .35][j], blending: T.AdditiveBlending,
    }));
    scene.add(cloud);
    flecks.push(cloud);
  }
  function update(time, pulse = 0, portrait, close, set) {
    const colors = stageLights[set.key];
    halo.visible = !portrait || set.clock;
    aura.visible = !!portrait;
    if (portrait) {
      aura.material.color.setHex(colors.rim).lerp(tint.setHex(portrait.profile.accent), .22);
      aura.material.opacity = .34 + pulse * .46;
    }
    lamps[0].material.color.setHex(portrait ? colors.rim : 0x3ebfff);
    lamps[1].material.color.setHex(portrait ? colors.glow : 0xff7629);
    for (const lamp of lamps) lamp.material.opacity = portrait ? .4 + pulse * .3 : .6;
    material.emissiveIntensity = (portrait ? .055 : 0) + pulse * 1.65;
    halo.scale.setScalar((portrait ? 1.21 - close * .16 : 1.34) + pulse * .08);
    halo.rotation.set(.16 * Math.cos(time * .3), -.24, time * .048);
    for (let i = 0; i < flecks.length; i++) {
      flecks[i].scale.setScalar(1 + .14 * pulse);
      flecks[i].rotation.z = .04 * i + time * .018 * (i + 1);
      flecks[i].position.y = .3 * Math.sin(time * .31 + i);
    }
  }
  return { glow, update };
}

function createStage(canvas, onFailure, embedded, onAction, onImpact) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const T = sceneEngine ||= loadSceneEngine();
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  scene.environment = studioLights(T);
  scene.environmentIntensity = .37;
  const rig = new T.Group(), lights = [];
  scene.add(rig);
  const ambient = new T.HemisphereLight(0xcbe4ff, 0xab725b, .48);
  rig.add(ambient);
  for (const [color, power, x, y, z] of [[0xfff0d7, 2.04, -5, 6, 5], [0x73ddff, 4.7, 4, 3, -3],
    [0xffaf54, 2.6, -2, 0, -4], [0x6a93c4, .58, 1, -3, 5]]) {
    const key = new T.DirectionalLight(color, power);
    key.position.set(x, y, z);
    if (color === 0xfff0d7) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      Object.assign(key.shadow.camera, { near: .5, far: 20, left: -5, right: 5, top: 4, bottom: -4 });
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.bias = -.00035;
      key.shadow.normalBias = .018;
    }
    rig.add(key);
    lights.push(key);
  }
  const camera = new T.PerspectiveCamera(35, 1, .1, 80);
  rig.add(camera);
  const sky = clockSky(T, rig);
  const scenery = stageSet(T, scene, rig, sky.glow);
  let set = { key: 'dawn', clock: false };
  const lens = studioCamera(T, rig, camera);
  const actor = new T.Group(), partner = new T.Group();
  scene.add(actor, partner);
  const ground = studioFloor(T, actor);
  let companion, otherGround, impact = false;
  function unpair() {
    if (!companion) return;
    partner.remove(companion.object);
    releaseModel(companion.object);
    companion = null;
    partner.visible = false;
    actor.scale.setScalar(1);
    actor.rotation.y = 0;
    actor.position.set(0, 0, 0);
    delete canvas.dataset.partner;
  }
  const glow = castGlow(T, scene, sky.glow);
  const accent = new T.Color();
  const portraitTint = new T.Color();
  function illuminate(portrait, pulse) {
    const [key, rim, amber, fill] = lights;
    if (portrait) {
      const drift = Math.sin(time * .51);
      const colors = stageLights[set.key];
      const soft = set.key === 'moon' || set.compact;
      scene.environmentIntensity = soft ? .39 : .44;
      ambient.color.setHex(0xdce9ff).lerp(accent.setHex(colors.sky), .4);
      ambient.intensity = .89 + .08 * drift;
      key.intensity = (soft ? 1.96 : 2.21) + .13 * pulse;
      key.shadow.intensity = .48;
      key.position.set(-4.1 + .82 * drift, 5.45, 6);
      rim.intensity = 5.08 + .44 * drift + pulse * 2.06 + Math.abs(lens.arrival) * 1.68;
      rim.color.setHex(colors.rim).lerp(portraitTint.setHex(portrait.profile.accent), .23);
      amber.color.setHex(colors.glow);
      amber.intensity = 3.35 - drift * .28 + pulse * .72;
      fill.intensity = soft ? .99 : .88;
    } else {
      scene.environmentIntensity = .37;
      ambient.color.setHex(0xcbe4ff);
      ambient.intensity = .48;
      amber.color.setHex(0xffaf54);
      key.intensity = 2.04;
      key.shadow.intensity = 1;
      key.position.set(-5, 6, 5);
      rim.intensity = 4.7;
      rim.color.setHex(0x73ddff);
      amber.intensity = 2.6;
      fill.intensity = .58;
    }
  }
  let reading;
  function cancel() {
    unpair();
    impact = false;
    reading?.abort();
    reading = null;
    current?.effects?.stop();
  }
  let sample = embedded ? null : makeClockOwl(T, sky.glow);
  let current = sample;
  if (current) actor.add(current.object);
  let frame = 0, last = 0, time = 0, alive = true, playing = false, visible = true;
  let x = 0, y = 0, targetX = 0, targetY = 0;
  function paint(dt) {
    if (!current) return;
    time += dt;
    const ease = 1 - Math.exp(-5 * dt);
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    current.effects?.advance(dt);
    current.pose(time, x, y, dt);
    current.effects?.paint();
    const pulse = current.motion?.pulse || 0;
    if (pulse > .58 && !impact) onImpact?.();
    impact = pulse > .58;
    if (companion) {
      companion.pose(time, x, y, dt);
      otherGround(companion.portrait, 0, 0);
    }
    const close = lens.update(current.portrait, dt, pulse);
    illuminate(current.portrait, pulse);
    ground(current.portrait, pulse, close);
    glow(current, dt, pulse);
    sky.update(time, pulse, current.portrait, close, set);
    scenery(set, current.portrait, !!companion, time, pulse, close, rig.rotation.y, lens.arrival);
    if (current.clip && canvas.dataset.clip !== current.clip) {
      canvas.dataset.clip = current.clip;
      canvas.dataset.action = current.motion.action;
      onAction?.(current.motion.action);
    }
    renderer.render(scene, camera);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!alive || !visible || !w || !h) return;
    const style = getComputedStyle(canvas);
    const center = Number(style.getPropertyValue('--stage-anchor')) || .5;
    const scale = Math.min(devicePixelRatio, 1.6, Math.sqrt(2380000 / (w * h)));
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
    const framing = current?.portrait && stageFrame(w, h, center, current.portrait, !!companion);
    const height = framing
      ? framing.height
      : current?.boiler
      ? Math.max(7.86, (center === .5 ? 10.1 : 15.26) * h / w)
      : Math.max(6.7, (center === .5 ? 9.7 : 14.45) * h / w);
    lens.resize(height, current?.portrait);
    camera.setViewOffset(w, h, (.5 - center) * w, (framing ? framing.shift : -.016) * h, w, h);
    paint(0);
  }
  function tick(now) {
    if (!last || now - last >= 1000 / 30 - 1) {
      paint(last ? Math.min((now - last) / 1000, .056) : 0);
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (alive && current && visible && playing && !document.hidden) frame = requestAnimationFrame(tick);
  }
  const observer = new ResizeObserver(resize);
  function lost() { if (alive) onFailure(); }
  function replace(model) {
    if (current === model) return;
    current?.effects?.stop();
    if (current) actor.remove(current.object);
    if (current && current !== sample) {
      current.effects?.dispose();
      releaseModel(current.object);
    }
    current = model;
    if (model.portrait) canvas.dataset.lens = lens.lens;
    else delete canvas.dataset.lens;
    delete canvas.dataset.clip;
    delete canvas.dataset.action;
    actor.add(current.object);
    resize();
    sync();
  }
  function dispose() {
    if (!alive) return;
    alive = false;
    cancel();
    sync();
    observer.disconnect();
    document.removeEventListener('visibilitychange', sync);
    canvas.removeEventListener('webglcontextlost', lost);
    sample?.effects?.dispose();
    if (sample && current !== sample) releaseModel(sample.object);
    releaseModel(scene);
    scene.environment.dispose();
    renderer.dispose();
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  try {
    resize();
    observer.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    canvas.addEventListener('webglcontextlost', lost);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    dispose,
    cancel,
    design(key, options = {}) {
      if (!Object.hasOwn(stageLights, key)) return;
      set = { key, compact: !!options.compact, clock: !!options.clock };
      canvas.dataset.lighting = key;
      if (visible && alive) paint(0);
    },
    turnBy(delta) {
      lens.rotate(delta);
      if (visible && alive) paint(0);
    },
    lens(name, subject = '', snap = !playing, direction = 0) {
      lens.select(name, subject, snap, direction);
      canvas.dataset.lens = lens.lens;
      if (visible && alive) paint(0);
    },
    has: (name) => !!current?.motion?.has(name),
    cue: (name, delay) => (current?.effects || current?.motion)?.cue(name, delay),
    async prepare(source = embedded) {
      if (!source) return;
      cancel();
      reading = new AbortController();
      const { signal } = reading;
      const original = typeof source === 'number';
      const file = original ? await readIdle(source, signal) : modelBlob(source);
      if (signal.aborted) return;
      const model = await localModel(T, file, original ? null : sky.glow, original, source);
      if (signal.aborted || !alive) { releaseModel(model.object); return; }
      const effect = original && model.motion.cast && effectFile(source);
      if (effect) model.effects = spellPlayer(T, model, effect, canvas);
      sample = model;
      replace(sample);
    },
    // Render both participants with one camera, context and animation clock.
    async pair(id) {
      if (!current?.portrait || !alive || !id) return;
      unpair();
      reading = new AbortController();
      const { signal } = reading;
      const file = await readIdle(id, signal);
      if (signal.aborted) return;
      const model = await localModel(T, file, null, true, id);
      if (signal.aborted || !alive) { releaseModel(model.object); return; }
      companion = model;
      otherGround ||= studioFloor(T, partner);
      partner.visible = true;
      partner.add(model.object);
      const poses = pairBlocking(current.portrait, model.portrait);
      for (const [i, node] of [actor, partner].entries()) {
        const { yaw, scale, x, y, z } = poses[i];
        node.rotation.y = yaw;
        node.scale.setScalar(scale);
        node.position.set(x, y, z);
      }
      canvas.dataset.partner = String(id);
      resize();
    },
    still() {
      if (!alive || !visible || !current || gl.isContextLost()) return;
      // The WebGL drawing buffer is transient. Copy just the outgoing actor
      // before reusing its canvas, without exporting a data URL or a file.
      const copy = document.createElement('canvas');
      const scale = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
      copy.width = Math.round(canvas.width * scale);
      copy.height = Math.round(canvas.height * scale);
      const context = copy.getContext('2d');
      if (!context) return;
      paint(0);
      context.drawImage(canvas, 0, 0, copy.width, copy.height);
      return copy;
    },
    point(px, py) { targetX = px; targetY = py; },
    setState(active, shown) {
      playing = active;
      if (shown && !visible) { visible = true; resize(); }
      visible = shown;
      sync();
    },
    reset() { replace(sample); },
    async load(file) {
      const model = await localModel(T, file);
      if (!alive) { releaseModel(model.object); return; }
      replace(model);
    },
  };
}
