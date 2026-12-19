// Stage dressing for the locally rigged base skin. Coordinates below are in
// the GLB's rest space, in meters. Only the shipped character uses this setup.
function boilerStage(T, actor, mixer, glow) {
  const root = new T.Group();
  const platform = new T.Group();
  platform.position.set(.8, -2.44, -.92);
  root.add(platform);
  actor.updateMatrixWorld(true);
  actor.traverse((part) => {
    if (part.isMesh) {
      part.castShadow = part.receiveShadow = true;
      part.frustumCulled = false;
      part.material.envMapIntensity = .48;
      part.material.roughness = .52;
      part.material.emissiveMap = part.material.map;
      part.material.emissive.setScalar(.115);
    }
  });

  function anchor(name, x, y, z) {
    const bone = actor.getObjectByName(name);
    const pivot = new T.Group();
    pivot.position.copy(bone.worldToLocal(new T.Vector3(x, y, z)));
    bone.add(pivot);
    return pivot;
  }
  function flare(parent, color, size, alpha) {
    const sprite = new T.Sprite(new T.SpriteMaterial({
      map: glow, color, opacity: alpha, transparent: true, depthWrite: false,
      blending: T.AdditiveBlending, toneMapped: false,
    }));
    sprite.scale.setScalar(size);
    parent.add(sprite);
    return sprite;
  }
  const eyes = [-1, 1].map((side) => {
    const eye = anchor('Head', .096 * side, 2.315, .565);
    flare(eye, 0xfffcde, .124, 1);
    return flare(eye, 0xffc054, .35, .76);
  });
  const jets = [-1, 1].map((side) => {
    const vent = anchor('Boiler', .385 * side, 2.58, -.589);
    return Array.from({ length: 10 }, (_, i) => ({
      sprite: flare(vent, 0xc3ebff, .5, 0), side, offset: i / 10 + side * .14,
    }));
  }).flat();
  actor.scale.setScalar(1.86);
  platform.add(actor);

  // The pedestal and the feet share one frame of reference during camera moves.
  const metal = (color) => new T.MeshStandardMaterial({ color, roughness: .53, metalness: .76 });
  const slate = new T.MeshStandardMaterial({ color: 0x101b26, metalness: .32, roughness: .86, envMapIntensity: .12 });
  const bronze = metal(0xb58142);
  const gold = new T.MeshBasicMaterial({ color: 0xf2bc69, toneMapped: false });
  function base(geometry, material, height) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.y = height;
    platform.add(mesh);
    return mesh;
  }
  const deck = base(new T.CylinderGeometry(2.68, 2.87, .23, 96), slate, -.119);
  deck.receiveShadow = true;
  for (const [radius, band, y, finish] of [[2.3, .011, .001, bronze], [2.59, .018, .003, gold],
    [2.68, .047, -.03, bronze], [2.83, .029, -.2, bronze]]) {
    base(new T.TorusGeometry(radius, band, 8, 96), finish, y).rotation.x = Math.PI / 2;
  }
  const ticks = [];
  for (let i = 0; i < 80; i++) {
    const theta = i * Math.PI / 40;
    const mark = new T.BoxGeometry(i % 5 ? .021 : .063, .014, i % 5 ? .073 : .172);
    mark.rotateY(theta).translate(2.45 * Math.sin(theta), 0, 2.45 * Math.cos(theta));
    ticks.push(mark);
  }
  base(T.mergeGeometries(ticks), bronze, 0);
  const shade = new T.MeshBasicMaterial({
    map: glow, color: 0x000000, transparent: true, depthWrite: false,
  });
  for (const side of [-1, 1]) {
    for (const reach of [.44, 1.08]) {
      const shadow = base(new T.CircleGeometry(1.26, 48), shade, .013);
      shadow.position.set(reach * side, .013, .22);
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.x = 1.37;
    }
  }
  const rim = new T.PointLight(0xff9f40, 4.5, 5);
  rim.position.set(1.8, .74, -1.35);
  platform.add(rim);

  return {
    object: root,
    boiler: true,
    pose(time, x, y, dt) {
      mixer.update(dt);
      platform.rotation.y = -.48 + Math.sin(Math.PI * time / 5) * .085 + x * .19;
      root.rotation.x = .18 + y * .065;
      const pulse = .5 + .5 * Math.cos(1.885 * time);
      for (const eye of eyes) eye.material.opacity = .68 + .28 * pulse;
      for (const { sprite, side, offset } of jets) {
        const age = (time * .62 + offset + 1) % 1;
        const pressure = .5 + .5 * Math.sin(1.885 * time + side);
        const size = .22 + age * .93;
        sprite.position.set(side * age * .19 + Math.sin(age * 6 + offset * 8) * age * .17,
          age * 1.1 + .06, -.19 * age);
        sprite.scale.set(size, size * 1.15, 1);
        sprite.material.opacity = (.12 + .22 * pressure) * Math.sin(Math.PI * age) * (1 - age);
      }
    },
  };
}
