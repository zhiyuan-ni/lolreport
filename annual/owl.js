// An original clockwork owl. Each rigid assembly pivots around a physical joint.
// Bake its fixed parts by material to keep the number of GPU draws small.
function makeClockOwl(T, glow) {
  function joint(parent, x = 0, y = 0, z = 0) {
    const node = new T.Group();
    node.position.set(x, y, z);
    parent?.add(node);
    return node;
  }
  function finish(node) {
    const batches = new Map();
    for (const part of [...node.children]) {
      if (!part.isMesh) continue;
      const shape = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
      part.updateMatrix();
      shape.applyMatrix4(part.matrix);
      if (!batches.has(part.material)) batches.set(part.material, []);
      batches.get(part.material).push(shape);
      part.removeFromParent();
      part.geometry.dispose();
    }
    for (const [material, shapes] of batches) {
      const geometry = T.mergeGeometries(shapes);
      for (const shape of shapes) shape.dispose();
      const shell = new T.Mesh(geometry, material);
      shell.castShadow = shell.receiveShadow = !material.isMeshBasicMaterial;
      node.add(shell);
    }
  }
  function surface(color, metalness = .78, roughness = .29) {
    return new T.MeshStandardMaterial({ color, metalness, roughness });
  }
  const gold = surface(0xe4a451, .88, .25);
  const brass = surface(0x9b5525, .82, .36);
  const pale = surface(0xffdf96, .77, .23);
  const silver = surface(0xbcd8dd, .74, .26);
  const enamel = surface(0x1a465a, .68, .27);
  const blue = surface(0x183149, .62, .32);
  const dark = surface(0x0b1621, .52, .43);
  const glass = surface(0x021426, .48, .13);
  const light = new T.MeshBasicMaterial({ color: 0x94f8ff, toneMapped: false });
  const lamp = new T.MeshBasicMaterial({ color: 0x1fc8ff, toneMapped: false });
  function glint(node, x, y, z, width) {
    const haze = new T.Sprite(new T.SpriteMaterial({
      map: glow, color: 0x06dcff, depthWrite: false, transparent: true,
      opacity: .58, blending: T.AdditiveBlending,
    }));
    haze.position.set(x, y, z);
    haze.scale.set(width, width * .74, 1);
    node.add(haze);
  }
  const owl = joint(null);
  const head = joint(owl, 0, .73, .02);
  const wings = [], eyes = [], fans = [];
  function part(node, shape, mat, x, y, z) {
    const mesh = new T.Mesh(shape, mat);
    mesh.position.set(x, y, z);
    node.add(mesh);
    return mesh;
  }
  function shell(node, mat, x, y, z, w, h, d) {
    const mesh = part(node, new T.SphereGeometry(1, 32, 18), mat, x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
  }
  function ring(node, mat, x, y, z, r, thickness) {
    return part(node, new T.TorusGeometry(r, thickness, 8, 56), mat, x, y, z);
  }
  function disk(node, mat, x, y, z, r, length) {
    const mesh = part(node, new T.CylinderGeometry(r, r, length, 48), mat, x, y, z);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }
  function plate(node, mat, polygon, z, depth = .06, edge = .013) {
    const shape = new T.Shape();
    for (const [i, p] of polygon.entries()) {
      if (!i) shape.moveTo(...p);
      else shape.lineTo(...p);
    }
    shape.closePath();
    const geometry = new T.ExtrudeGeometry(shape, {
      depth, bevelThickness: edge, bevelSize: edge, bevelSegments: 2,
    });
    return part(node, geometry, mat, 0, 0, z);
  }
  function jewel(node, mat, x, y, z, w, h) {
    const mesh = part(node, new T.OctahedronGeometry(1), mat, x, y, z);
    mesh.scale.set(w, h, w * .82);
    return mesh;
  }
  function studs(node, mat, x, y, z, radius, count, size, drift = 0) {
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count + drift;
      const bolt = part(node, new T.BoxGeometry(size, size * 2.4, size), mat,
        x + Math.sin(a) * radius, y + Math.cos(a) * radius, z);
      bolt.rotation.z = -a;
    }
  }

  // A tapered quill with a raised spine, a bright tip and an inset light.
  function quill(node, mat, x, y, z, length, width, angle, illuminated) {
    function layer(m, coords, height, bevel = .008) {
      const mesh = plate(node, m, coords.map(([a, b]) => [length * a, width * b]), 0, .038, bevel);
      mesh.rotation.order = 'ZYX';
      mesh.rotation.set(.28, -.06, angle);
      mesh.position.set(x, y, z + height);
    }
    layer(mat, [[0, .38], [.42, .55], [.82, .24], [1, -.02], [.76, -.29], [.25, -.53], [0, -.26]], 0, .024);
    layer(gold, [[.15, .41], [.54, .38], [.86, .16], [.995, -.02], [.84, .04], [.48, .28]], .047);
    layer(brass, [[.12, .17], [.97, 0], [.35, -.11]], .052);
    layer(illuminated ? lamp : silver, [[.33, .09], [.71, .035], [.45, .012]], .061, .003);
    layer(pale, [[.89, .11], [.996, -.02], [.88, -.12]], .044, .003);
  }

  // The barrel, overlapping breast plates and tail share a recessed chassis.
  shell(owl, dark, 0, -.54, -.08, .9, 1.07, .66);
  shell(owl, blue, 0, -.38, .08, .86, .85, .68);
  jewel(owl, brass, 0, -1.61, -.24, .38, 1.05);
  jewel(owl, enamel, 0, -1.67, -.12, .27, .88);
  jewel(owl, gold, 0, -1.91, .02, .087, .56);
  shell(head, dark, 0, .10, 0, 1.06, .94, .74);
  shell(head, enamel, 0, .22, -.04, 1.08, .9, .74);
  for (const side of [-1, 1]) {
    const torso = joint(owl);
    torso.scale.x = side;
    for (let j = 0; j < 3; j++) {
      quill(torso, j === 0 ? gold : blue, .16 + j * .11, -.85, -.37 - j * .08,
        1.54 - .15 * j, .42, -1.41 + .25 * j, false);
    }
    for (let j = 0; j < 4; j++) {
      const x = .8 + .085 * j, y = -.61 + .16 * j;
      plate(torso, j % 2 ? enamel : blue, [[0, y - .78], [x, y + .02], [x * .9, y - .43],
        [.42, y - .95], [0, y - 1.17]], .15 + j * .121, .18, .026).rotation.y = .32;
      plate(torso, j === 3 ? pale : gold, [[.015, y - 1.12], [x * .78, y - .55],
        [.4, y - .9], [0, y - 1.17]], .36 + j * .121).rotation.y = .32;
    }
    finish(torso);

    const wing = joint(owl, side * .99, -.14, -.06);
    wing.scale.x = side;
    wings.push({ wing, side });
    // Primary feathers attach behind the coverts and open a fraction later.
    const fan = joint(wing, .54, .28, -.25);
    fans.push(fan);
    for (let j = 0; j < 9; j++) {
      const reach = 2.98 - j * .153;
      quill(fan, j % 3 ? blue : enamel, .32 - .046 * j, .19 - .075 * j, -.29 + j * .053,
        reach, .54 - .016 * j, .54 - .174 * j, j % 2 === 0);
    }
    finish(fan);
    plate(wing, brass, [[-.14, -.18], [0, .42], [1.01, .94], [2.4, 1.72],
      [2.06, 1.13], [.23, -.36]], -.13, .22, .04);
    for (let j = 0; j < 7; j++) {
      quill(wing, j % 2 ? enamel : silver, .21, .22 - .045 * j, .02 + j * .047,
        2.25 - .15 * j, .49, .58 - .233 * j, false);
    }
    plate(wing, gold, [[-.24, .15], [.06, .51], [.83, .91], [1.66, 1.07],
      [1.24, .67], [.42, .25], [.25, -.21]], .30, .13, .042);
    plate(wing, enamel, [[.07, .43], [.71, .802], [1.38, .98], [.84, .62], [.37, .33]], .47);
    disk(wing, dark, .12, -.04, .33, .41, .5);
    ring(wing, gold, .12, -.04, .6, .36, .053);
    ring(wing, silver, .12, -.04, .615, .24, .025);
    studs(wing, brass, .12, -.04, .628, .29, 18, .024);
    disk(wing, enamel, .12, -.04, .64, .21, .08);
    ring(wing, lamp, .12, -.04, .68, .16, .01);
    jewel(wing, gold, .12, -.04, .69, .101, .14);
    finish(wing);

    // Periocular armor and a projecting paired telescope.
    const face = joint(head);
    face.scale.x = side;
    plate(face, gold, [[.48, .57], [1.38, 1.46], [1.24, .59], [1.02, .17], [.68, .11]],
      -.17, .36, .037).rotation.y = .2;
    plate(face, blue, [[.68, .57], [1.31, 1.28], [1.15, .56], [.98, .21]], .27).rotation.y = .2;
    plate(face, lamp, [[.94, .66], [1.235, 1.11], [1.044, .64]], .34, .018, .003).rotation.y = .2;
    for (let j = 0; j < 4; j++) {
      const y = -.32 + j * .16;
      plate(face, j === 3 ? gold : j % 2 ? silver : enamel, [[.15, y - .08],
        [.81, y + .52], [1.23 + j * .054, y + .38], [.92 + j * .06, y - .15], [.27, y - .54]],
        .43 + j * .066, .11, .018).rotation.y = .27;
    }
    disk(face, brass, .49, .062, .58, .54, .38);
    ring(face, pale, .49, .062, .773, .5, .042);
    disk(face, dark, .49, .062, .763, .466, .086);
    ring(face, gold, .49, .062, .825, .392, .021);
    studs(face, gold, .49, .062, .835, .432, 40, .012);
    const eye = joint(face, .49, .062, .845);
    eyes.push(eye);
    disk(eye, enamel, 0, 0, .01, .37, .05);
    ring(eye, lamp, 0, 0, .05, .331, .021);
    studs(eye, light, 0, 0, .054, .28, 54, .018);
    ring(eye, light, 0, 0, .056, .239, .031);
    shell(eye, glass, 0, 0, .056, .223, .223, .119);
    shell(eye, light, -.071 * side, .081, .162, .038, .034, .012);
    shell(eye, lamp, .05 * side, -.079, .163, .013, .013, .014);
    glint(eye, 0, -.025, .24, 1.62);
    finish(eye);
    plate(face, gold, [[0, .14], [.04, .65], [.52, .85], [1.4, .94],
      [.97, .58], [.61, .52], [.14, .16]], .81, .137, .023).rotation.y = .073;
    plate(face, blue, [[.09, .27], [.16, .63], [.62, .78], [1.22, .878],
      [.86, .66], [.56, .61]], .965, .036).rotation.y = .073;
    plate(face, pale, [[.07, .18], [.54, .546], [1.02, .64], [.56, .472]], 1.01, .028, .009).rotation.y = .073;
    finish(face);
  }
  jewel(head, gold, 0, .66, .894, .298, .483);
  jewel(head, blue, 0, .68, 1.014, .191, .341);
  jewel(head, light, 0, .69, 1.111, .071, .192);
  jewel(head, gold, 0, -.306, .917, .216, .456);
  disk(owl, dark, 0, -.574, .725, .444, .21);
  ring(owl, pale, 0, -.574, .82, .43, .037);
  studs(owl, brass, 0, -.574, .852, .367, 24, .03);
  ring(owl, gold, 0, -.574, .88, .297, .031);
  ring(owl, lamp, 0, -.574, .911, .223, .025);
  jewel(owl, light, 0, -.574, .91, .122, .192);
  glint(owl, 0, -.574, 1.08, 1.75);
  finish(head);
  finish(owl);
  return {
    object: owl,
    pose(time, x, y) {
      const beat = Math.sin(time * 1.48);
      owl.position.y = .08 + .118 * Math.sin(time * 1.48 - .86);
      owl.rotation.set(-.05 + beat * .041 + y * .065, -.225 + .133 * Math.sin(.56 * time) + x * .2, .029 * Math.sin(time * .82));
      head.rotation.set(.038 * Math.sin(time * 1.48 - 1.35) + .083 * y,
        .046 + .158 * Math.sin(.73 * time + .22) + x * .16, .105 * Math.sin(.9 * time));
      wings.forEach(({ wing, side }, i) => {
        wing.rotation.order = 'YXZ';
        wing.rotation.y = side * (.26 + .14 * Math.cos(time * 1.48));
        wing.rotation.z = side * (.065 + beat * .17);
        fans[i].rotation.z = .087 * Math.sin(time * 1.48 - .68);
      });
      const blink = Math.max(0, Math.cos(time * 1.2 + 2.7)) ** 180;
      for (const eye of eyes) {
        eye.scale.y = 1 - blink * .925;
        eye.rotation.z = .13 * Math.sin(time * .86);
      }
    },
  };
}
