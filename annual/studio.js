// Angles are in radians. A few rigs look almost straight down their long
// axis in the default pose, or hover well above their ground projection.
const portraitProfiles = {
  6:   { yaw: -.38, pitch: .21, span: 6.05 }, // Urgot
  10:  { zoom: 1.09 },
  17:  { y: .2 },
  29:  { yaw: -.48, pitch: .13 },
  31:  { x: .55, yaw: -.61, pitch: .22, span: 6.3 }, // Cho'Gath
  34:  { yaw: -.14, hover: .42 },
  37:  { yaw: -.12, hover: .26 },
  40:  { zoom: 1.09, hover: .32 },
  42:  { yaw: -.46, hover: .42 },
  53:  { yaw: -.15, pitch: .105, span: 6.12, accent: 0xffc15b },
  58:  { x: -.6 },
  62:  { y: .34 },
  69:  { yaw: -.38, pitch: .14 },
  72:  { yaw: -.55, pitch: .32, span: 6.22 },
  78:  { yaw: -.13, span: 6.22 },
  82:  { accent: 0x44ffd6 },
  90:  { hover: .37 },
  101: { hover: .38 },
  103: { yaw: -.09, accent: 0x7dcbff },
  111: { x: .45, y: .19 },
  113: { yaw: -.51, pitch: .12 },
  120: { yaw: -.52, pitch: .12 },
  126: { yaw: -.17, accent: 0x76ceff },
  127: { yaw: -.09, pitch: .025, accent: 0x90dfff },
  136: { x: .62, y: -.4, yaw: -.81, pitch: .18, hover: .38, accent: 0x9284ff },
  161: { y: -.48, yaw: -.32, pitch: .16, hover: .45, accent: 0xc98bff },
  200: { yaw: -.11, hover: .26 },
  350: { x: -.27, y: .23, yaw: -.18, pitch: .11, hover: .39, accent: 0xffd675 },
  412: { accent: 0x75ffd0 },
  421: { yaw: -.6, pitch: .2 },
  497: { x: .9 },
  516: { yaw: -.17, accent: 0xff8456 },
  526: { yaw: -.44, pitch: .16 },
  711: { yaw: -.16, pitch: .09, accent: 0x6fffdf },
  901: { x: .53, yaw: -.37, pitch: .15, hover: .32 },
  950: { yaw: -.52, pitch: .13 },
};

function portraitProfile(id) {
  return { x: 0, y: 0, zoom: 1, yaw: -.23, pitch: .062, hover: 0, span: 6.45, accent: 0x7adeff, ...portraitProfiles[id] };
}

// Use the silhouette facing the lens. Leave room for pointer parallax and for
// depth foreshortening. The rotating lens also fits the side and rear views.
function portraitFit(size, profile) {
  const sweep = Math.hypot(size.x, size.z);
  const width = Math.min(sweep, size.x + .21 * size.z);
  const scale = profile.zoom * Math.min(profile.span / size.x, 5.08 / size.y, 7.15 / width, 7.4 / size.z);
  return {
    scale,
    orbit: Math.min(1, 6.56 / (sweep * scale), 6.9 / (size.y * scale + .28 * sweep * scale)),
    floor: -size.y * scale * .5 - profile.hover,
    width: size.x * scale,
    depth: size.z * scale,
  };
}

function surfaceFinish(id, name) {
  if (/eyes?|glow|crystal|orb\b|flame|energy/i.test(name)) return [.37, .1, .69];
  if (/hair|cape|cloth|tails|fur|page/i.test(name)) return [.89, 0, .35];
  if (/shield|blade|weapon|spear|metal|helmet|hammer|mace|armor/i.test(name)) return [.39, .46, .23];
  if ([6, 53, 61, 82, 89, 111].includes(id)) return [.49, .4, .29];
  if ([101, 127, 136, 161, 412].includes(id)) return [.47, .16, .43];
  return [.74, .035, .34];
}

// Limit the edge response to grazing angles. Keep the painted value and
// hue of the atlas, including shadow detail, underneath the reflected light.
function portraitEdges(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    vec3 studioView = normalize(vViewPosition);
    float studioEdge = pow(1.0 - clamp(dot(normal, studioView), 0.0, 1.0), 3.2);
    vec3 studioRim = mix(vec3(1.0, 0.48, 0.17), vec3(0.17, 0.64, 1.0), smoothstep(-0.5, 0.55, normal.x));
    outgoingLight += studioRim * studioEdge * (0.075 + 0.095 * max(0.0, normal.y));
    #include <opaque_fragment>`);
}

function portraitMaterial(T, base, id, ice) {
  const [roughness, metalness, emissiveIntensity] = surfaceFinish(id, base.name || '');
  const material = new T.MeshStandardMaterial({
    name: base.name, color: base.color, map: base.map, side: base.side,
    opacity: base.opacity, alphaTest: base.alphaTest, alphaMap: base.alphaMap,
    transparent: base.transparent, depthWrite: base.depthWrite, vertexColors: base.vertexColors,
    roughness, metalness, emissiveIntensity, emissiveMap: base.map, emissive: base.color,
  });
  material.onBeforeCompile = (shader) => {
    if (ice) iceGround(shader);
    portraitEdges(shader);
  };
  material.customProgramCacheKey = () => ice ? 'portrait-ice' : 'portrait';
  return material;
}

function portraitAnchor(T, pivot) {
  let head;
  const feet = [];
  pivot.traverse((part) => {
    if (!part.isBone) return;
    if (!head && /^(?:c_)?head(?:_skn|_?0?1)?$/i.test(part.name)) head = part;
    if (feet.length < 4 && /^(?:[lr]_?)?(?:foot|ankle|paw)(?:_?[lr]|_skn)?$/i.test(part.name)) feet.push(part);
  });
  const point = new T.Vector3(0, .88, 0);
  if (head) {
    head.getWorldPosition(point);
    point.x = Math.min(1.34, Math.max(-1.34, point.x));
    point.y = Math.min(1.49, Math.max(-.15, point.y - .48));
  }
  return { focus: point, feet };
}

// The ground is translucent so the chapter plate continues behind the
// subject. Two small contact lobes release when the animated feet lift.
function studioFloor(T, scene) {
  const group = new T.Group();
  scene.add(group);
  const disk = new T.CircleGeometry(1, 72);
  function paint(stops) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const fill = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, alpha] of stops) fill.addColorStop(at, 'rgba(255,255,255,' + alpha + ')');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 256, 256);
    return new T.CanvasTexture(canvas);
  }
  const shade = paint([[0, 1], [.28, .83], [.6, .35], [.86, .05], [1, 0]]);
  const line = paint([[0, .07], [.5, .15], [.69, .2], [.71, .63], [.72, .24], [.85, .09], [1, 0]]);
  function layer(map, color, order) {
    const part = new T.Mesh(disk, new T.MeshBasicMaterial({
      map, color, toneMapped: false, transparent: true, depthWrite: false, side: T.DoubleSide,
    }));
    part.material.forceSinglePass = true;
    part.rotation.x = -Math.PI / 2;
    part.renderOrder = order;
    group.add(part);
    return part;
  }
  const spill = layer(line, 0xffffff, -5);
  const base = layer(shade, 0x020615, -4);
  const feet = [layer(shade, 0x010511, -3), layer(shade, 0x010511, -3)];
  const point = new T.Vector3();
  return (portrait, pulse, close) => {
    group.visible = !!portrait;
    if (!portrait) return;
    const { fit, profile } = portrait;
    group.position.set(profile.x, fit.floor + profile.y, 0);
    const radius = Math.max(1.22, fit.width * .52);
    spill.scale.set(Math.max(3, radius * 1.35), 2.45, 1);
    spill.material.color.setHex(profile.accent);
    spill.material.opacity = (.3 + .47 * pulse) * (1 - close);
    base.scale.set(radius, Math.max(1.15, Math.min(2.4, fit.depth * .48)), 1);
    base.material.opacity = (.88 - profile.hover * .83) * (1 - close);
    for (let i = 0; i < feet.length; i++) {
      const foot = feet[i], bone = portrait.feet[i];
      foot.visible = !!bone && !profile.hover;
      if (!foot.visible) continue;
      bone.getWorldPosition(point);
      scene.worldToLocal(point);
      const near = 1 - Math.min(1, Math.max(0, point.y - group.position.y - .13) / .77);
      foot.position.set(point.x - group.position.x, .008, point.z);
      foot.scale.set(.73 - .29 * near, 1.12 - .36 * near, 1);
      foot.material.opacity = .82 * near * (1 - close);
    }
  };
}

// Camera, sky and softboxes share the turntable. The animated actor stays
// in world space with its feet, spell attachments and ground projection.
function studioCamera(T, rig, camera) {
  let lens = 'full', chapter = '', travel = 0, turn = 0, close = 0, orbit = 0;
  let distance = 1, portrait = false, entry = 0, manual = 0, arrival = 0;
  function select(next, subject = '', snap = false, direction = 0) {
    entry = direction;
    if (!['full', 'close', 'orbit'].includes(next)) return;
    if (subject !== chapter || next !== lens || snap) travel = 0;
    manual = 0;
    chapter = subject;
    lens = next;
    if (snap) {
      close = +(next === 'close');
      orbit = +(next === 'orbit');
      turn = 0;
    }
  }
  return {
    select,
    get lens() { return lens; },
    get arrival() { return arrival; },
    rotate(delta) {
      if (Number.isFinite(delta)) manual = (manual + delta) % (2 * Math.PI);
    },
    resize(height, original) {
      portrait = !!original;
      camera.fov = portrait ? 26 : 35;
      distance = height / (2 * Math.tan(camera.fov * Math.PI / 360));
      camera.updateProjectionMatrix();
    },
    update(info, dt, pulse) {
      if (!portrait || !info) {
        arrival = 0;
        rig.rotation.y = 0;
        camera.position.set(0, 0, distance);
        return 0;
      }
      travel += dt;
      const ease = 1 - Math.exp(-5.4 * dt);
      close += (+(lens === 'close') - close) * ease;
      orbit += (+(lens === 'orbit') - orbit) * ease;
      if (lens === 'orbit') turn = (turn + dt * .34) % (2 * Math.PI);
      else turn = Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - ease);
      arrival = entry * Math.max(0, 1 - travel / 1.16) ** 3;
      const finale = chapter === 'card' ? (1 - Math.cos(Math.min(travel / 8, 1) * Math.PI)) * .39 : 0;
      const cast = chapter === 'pentas' || chapter === 'damage';
      const battle = cast ? pulse ** 4 : 0;
      const pair = chapter === 'friends' || chapter === 'partners';
      const opening = chapter === 'cover';
      const signature = chapter === 'signature';
      const drift = Math.sin(travel * .32);
      const push = (1 - Math.cos(Math.min(1, travel / 6) * Math.PI)) * .5;
      const turnLimit = Math.max(orbit, Math.min(1, Math.abs(Math.sin(manual * .5)) * 2.4));
      const advance = signature ? .072 : pair || cast ? .016 : .036;
      const zoom = 1 + advance * push * (1 - turnLimit) +
        close * (info.fit.width < 4 ? .93 : .58) - (1 - info.fit.orbit) * turnLimit -
        pulse * (cast ? .103 : .055) - Math.abs(arrival) * (opening ? .116 : .066);
      rig.rotation.y = manual + turn + drift * (pair ? .036 : .071) * (1 - orbit) +
        arrival * (pair ? .09 : opening ? .285 : .195) + finale;
      const kick = battle * .026;
      const focus = info.focus;
      // Track the head in camera space as a user turns a close-up.
      const yaw = rig.rotation.y;
      const head = focus.x * Math.cos(yaw) - focus.z * Math.sin(yaw);
      camera.position.set(head * close + arrival * .19 + kick * Math.sin(travel * 41),
        focus.y * close + (opening ? Math.abs(arrival) * .28 : 0) +
          kick * Math.cos(travel * 32), distance / zoom);
      return close;
    },
  };
}

// A single pool per stage. The light and afterglow follow the same world
// position as the decoded emitter, never a timer detached from the cast.
function castGlow(T, scene, glow) {
  const light = new T.PointLight(0xffffff, 0, 7, 1.7);
  const trail = new T.Group();
  scene.add(light, trail);
  const dots = [];
  for (let i = 0; i < 7; i++) {
    const dot = new T.Sprite(new T.SpriteMaterial({
      map: glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
    }));
    dot.renderOrder = 2;
    trail.add(dot);
    dots.push(dot);
  }
  let previous, elapsed = 0;
  const point = new T.Vector3();
  return (model, dt, pulse) => {
    const emitter = model.effects?.emitter;
    trail.visible = !!emitter && pulse > 0;
    if (!trail.visible) {
      light.intensity = 0;
      previous = null;
      return;
    }
    point.copy(emitter.position);
    model.object.localToWorld(point);
    light.color.copy(emitter.color);
    light.position.copy(point);
    light.position.z += .62;
    light.intensity = 5.2 * pulse;
    elapsed += dt;
    if (!previous || previous !== model) {
      for (const dot of dots) dot.position.copy(point);
      previous = model;
    } else if (elapsed >= .028) {
      for (let i = dots.length - 1; i > 0; i--) dots[i].position.copy(dots[i - 1].position);
      elapsed = 0;
    }
    dots[0].position.copy(point);
    for (let i = 0; i < dots.length; i++) {
      const dot = dots[i], fade = 1 - i / dots.length;
      const length = Math.min(1, dot.position.distanceTo(point) * 2.4);
      dot.material.color.copy(light.color);
      dot.material.opacity = pulse * (i === 0 ? .66 : .31 * fade * length);
      dot.scale.setScalar(i ? .73 * fade : 2.5);
    }
  };
}
