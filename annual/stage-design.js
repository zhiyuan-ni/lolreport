// The report directs one set. The preview can change its light without
// touching a report, reloading the actor or creating another WebGL context.
const stageLights = {
  dawn:  { sky: 0x9aeeff, rim: 0x44caff, trim: 0xe9ac59, glow: 0xffc66b, haze: '#29668a' },
  dusk:  { sky: 0xd4cdff, rim: 0x9f7aff, trim: 0xbd99da, glow: 0x63eaff, haze: '#513c8a' },
  flare: { sky: 0xffe6d5, rim: 0xff5934, trim: 0xe89466, glow: 0xffb345, haze: '#8a3627' },
  gold:  { sky: 0xffebcc, rim: 0xffbc47, trim: 0xeab054, glow: 0xffedac, haze: '#815729' },
  moon:  { sky: 0xa2c9ff, rim: 0x478aff, trim: 0x98b8e4, glow: 0x89e2ff, haze: '#233978' },
};

function stageLightFor(subject, mode, paired) {
  if (paired || subject === 'partners' || subject === 'friends') return 'dusk';
  if (['pentas', 'kills', 'damage', 'loss', 'win', 'moments'].includes(subject)) return 'flare';
  if (['streak', 'awards', 'ceremony', 'vault', 'finish', 'wall'].includes(subject)) return 'gold';
  if (['clock', 'letter', 'calendar', 'card', 'chronicle'].includes(subject)) return 'moon';
  if (['augments', 'pair', 'lab', 'chance', 'augmentAlbum'].includes(subject)) return 'dusk';
  if (subject === 'lobby' || subject === 'cover') {
    if (['mayhem', 'urf'].includes(mode)) return 'dusk';
    if (['ranked', 'clash', 'arena'].includes(mode)) return 'gold';
    if (mode === 'brawl') return 'flare';
    if (mode === 'aram') return 'moon';
  }
  return 'dawn';
}

// Leave room below the resting silhouette for the front lip of the plinth.
// A side-anchored hero has a smaller usable fraction of the canvas.
function stageFrame(width, height, anchor, profile, paired = false) {
  const offset = Math.max(.12, Math.min(anchor, 1 - anchor));
  const span = (paired ? 8.95 : 8.52) * (.5 / offset);
  const rise = paired ? 6.62 : Math.max(6.76, 1.99 - 1.88 * (profile.fit.floor + profile.profile.y));
  return { height: Math.max(rise, span * height / width), shift: paired ? .01 : .026 };
}

function pairBlocking(first, second) {
  // Feet meet the same plane even when the two silhouettes have very
  // different proportions. Keep the original hover distance in each fit.
  const layout = (info, side) => {
    const { fit, profile } = info;
    const scale = Math.min(.83, 3.5 / (fit.width + .12 * fit.depth));
    const offset = Math.max(1.05, .13 + .48 * fit.width * scale);
    return {
      x: side * offset - profile.x * scale,
      y: -2.04 - (fit.floor + profile.y) * scale,
      z: -side * .14, yaw: side < 0 ? .32 : -.09, scale,
    };
  };
  return [layout(first, -1), layout(second, 1)];
}

// Merge the static facets of each finish once. No new materials or
// geometries are allocated on a page turn or inside the animation loop.
function stageSet(T, world, rig, glow) {
  const base = new T.Group(), portal = new T.Group();
  world.add(base);
  rig.add(portal);
  const pi = Math.PI;
  const stone = new T.MeshStandardMaterial({ color: 0x101d2f, roughness: .88, metalness: .055, envMapIntensity: .14 });
  const enamel = new T.MeshStandardMaterial({ color: 0x1b2f48, metalness: .59, roughness: .48, envMapIntensity: .24 });
  const trim = new T.MeshStandardMaterial({ color: 0xe1b174, roughness: .41, metalness: .79, envMapIntensity: .38, emissiveIntensity: .1 });
  const glass = new T.MeshStandardMaterial({ metalness: .29, roughness: .35, envMapIntensity: .56, flatShading: true, emissiveIntensity: .29 });
  const filament = new T.MeshBasicMaterial({ toneMapped: false });
  function mesh(parent, material, pieces) {
    const normalized = pieces.map((g) => g.index ? g.toNonIndexed() : g);
    const geometry = T.mergeGeometries(normalized);
    for (const piece of new Set([...pieces, ...normalized])) piece.dispose();
    const part = new T.Mesh(geometry, material);
    parent.add(part);
    return part;
  }
  const cylinder = (top, bottom, depth, y) => new T.CylinderGeometry(top, bottom, depth, 24)
    .rotateY(pi / 24).translate(0, y - depth * .5, 0);
  const arc = (r, tube, z, from = 0, span = 2 * pi) =>
    new T.TorusGeometry(r, tube, 6, Math.max(10, Math.ceil(27 * span)), span).rotateZ(from).translate(0, 0, z);
  const diamond = (x, y, z, size, stretch = 2) =>
    new T.OctahedronGeometry(size).scale(1, stretch, .86).translate(x, y, z);

  const bed = mesh(base, stone, [cylinder(2.42, 2.54, .12, 0), cylinder(2.41, 2.62, .14, -.16)]);
  bed.receiveShadow = true;
  mesh(base, enamel, [cylinder(2.56, 2.56, .075, -.102), cylinder(2.67, 2.54, .11, -.29)]);
  const bands = [cylinder(2.46, 2.53, .037, -.047), cylinder(2.64, 2.67, .031, -.26),
    arc(2.15, .012, .006).rotateX(-pi / 2)];
  const lines = [cylinder(2.57, 2.57, .025, -.12), arc(1.92, .012, .008).rotateX(-pi / 2)];
  for (let i = 0; i < 12; i++) {
    const angle = pi * i / 6;
    bands.push(diamond(0, -.16, 2.548, .105, 1.56).rotateY(angle));
    lines.push(diamond(0, -.16, 2.61, .061, 1.6).rotateY(angle));
    bands.push(new T.BoxGeometry(.04, .014, .42).translate(0, .003, 2.15).rotateY(angle + pi / 12));
  }
  mesh(base, trim, bands);
  mesh(base, filament, lines);

  // The illuminated arch is behind the performer. Broken arcs expose the
  // chapter landscape. Faceted uprights and suspended crystals sit in front
  // of the arch, so even a short camera move produces depth cues.
  const ribs = [], inlay = [], beams = [], shards = [], jewels = [], laurels = [];
  for (const side of [-1, 1]) {
    const start = side === 1 ? -.78 : pi - 1.43;
    ribs.push(arc(3.42, .084, 0, start, 2.21));
    inlay.push(arc(3.34, .018, .075, start, 2.21), arc(3.54, .026, 0, start, 2.21));
    beams.push(arc(3.42, .011, .084, start + .07, 2.07));
    inlay.push(arc(3.77, .011, -.09, start + .33, 1.6));
    for (let i = 0; i < 9; i++) {
      const angle = start + .1 + .25 * i;
      inlay.push(new T.BoxGeometry(i % 2 ? .18 : .28, .041, .09).translate(3.43, 0, .082).rotateZ(angle));
    }
    // A metal laurel catches the key light on the awards stage.
    for (let i = 0; i < 7; i++) {
      const angle = .24 + i * .128;
      const leaf = new T.OctahedronGeometry(1).scale(.098, .302 - i * .012, .045);
      laurels.push(leaf.rotateZ(side * (angle - .72)).translate(
        side * 3.78 * Math.cos(angle), 3.78 * Math.sin(angle), .15));
    }
    // Float a graduated fan of long, tapered facets on the lower rim.
    for (let i = 0; i < 3; i++) {
      const tilt = side * (-.22 - .17 * i);
      const x = side * (3.17 + i * .38);
      const y = -.72 - i * .28;
      const z = .72 - .27 * i;
      const half = [1.32, .94, .54][i];
      const facet = (dx, dy, dz) => new T.OctahedronGeometry(1).scale(dx, dy, dz)
        .rotateZ(tilt).translate(x, y, z);
      shards.push(facet(.157, half, .19));
      inlay.push(facet(.17, half * 1.13, .125).translate(0, 0, -.05));
      beams.push(facet(.028, half * .84, .075).translate(0, 0, .124));
    }
    inlay.push(diamond(3.18 * side, 1.13, .52, .26));
    jewels.push(diamond(3.18 * side, 1.13, .67, .18), diamond(3.18 * side, 1.88, .53, .074));
  }
  inlay.push(diamond(0, 3.34, 0, .269, 1.65));
  jewels.push(diamond(0, 3.34, .16, .17, 1.6));
  mesh(portal, enamel, ribs);
  mesh(portal, trim, inlay);
  mesh(portal, filament, beams);
  const wreath = mesh(portal, trim, laurels);
  const blades = mesh(portal, enamel, shards);
  const facets = mesh(portal, glass, jewels);
  const sparks = [];
  for (const side of [-1, 1]) {
    const lamp = new T.Sprite(new T.SpriteMaterial({
      map: glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false,
    }));
    lamp.position.set(side * 3.18, 1.13, .83);
    portal.add(lamp);
    sparks.push(lamp);
  }

  let previous;
  function paint(set, portrait, paired, time, pulse, close, turn, arrival = 0) {
    base.visible = !!portrait && !set.compact;
    portal.visible = base.visible && !set.clock;
    if (!base.visible) return;
    const { fit, profile } = portrait;
    const colors = stageLights[set.key];
    if (previous !== set) {
      previous = set;
      trim.color.setHex(colors.trim);
      trim.emissive.copy(trim.color);
      glass.color.setHex(colors.rim);
      glass.emissive.copy(glass.color);
      filament.color.setHex(colors.glow).multiplyScalar(.77);
      enamel.color.setHex(0x243b53).lerp(glass.color, .075);
      for (const lamp of sparks) lamp.material.color.copy(glass.color);
    }
    const floor = paired ? -2.04 : fit.floor + profile.y;
    base.position.set(0, floor - .018, 0);
    const radius = paired ? 1.47 : Math.max(.85, Math.min(1.24, .82 + fit.width * .072));
    base.scale.set(radius, .82, paired ? .88 : .87);
    if (!portal.visible) return;
    wreath.visible = set.key === 'gold';
    const wave = Math.sin(time * .57);
    const spread = paired ? 1.25 : 1;
    portal.scale.set(spread, 1, 1);
    portal.position.set(.13 * Math.sin(turn) - arrival * .46, -.07, -4.5 - close * 3 - Math.abs(arrival) * 1.5);
    portal.rotation.y = Math.sin(turn) * -.23 + wave * .036 - arrival * .26;
    portal.rotation.z = (set.key === 'flare' ? -.055 : 0) - arrival * .085;
    blades.position.y = .022 * wave - Math.abs(arrival) * .32 + .16 * pulse;
    facets.position.y = wave * .036;
    glass.emissiveIntensity = .3 + .08 * wave + pulse * 1.35;
    trim.emissiveIntensity = (set.key === 'gold' ? .21 : .088) + pulse * .32;
    for (const lamp of sparks) {
      lamp.material.opacity = .66 + wave * .09 + pulse * .23;
      lamp.scale.setScalar(1.45 + .12 * wave + pulse * 2.4);
    }
  }
  return paint;
}
