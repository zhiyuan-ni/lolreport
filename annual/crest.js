// An original faceted pin. Coordinates use the center of the gem as the origin.
// Each convex plate has a recessed edge, a bevel and a raised central ridge.
function crestMesh() {
  const mesh = [];
  function plate(shape, z, depth, finish, cx = 0, cy = 0) {
    const ring = shape.map(([x, y]) => [x, y, z]);
    const inner = ring.map(([x, y]) => [x * .81 + cx * .19, y * .81 + cy * .19, z + depth * .45]);
    const faces = [];
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      faces.push([ring[i], ring[j], inner[j], inner[i]], [inner[i], inner[j], [cx, cy, z + depth]]);
    }
    mesh.push({ finish, faces });
  }
  for (const sign of [-1, 1]) {
    const wing = (points, x, y, z, material) =>
      plate(points.map(([a, b]) => [a * sign, b]), z, 10, material, x * sign, y);
    wing([[13, 35], [71, 20], [56, 38], [18, 54]], 36, 36, -18, 'gold');
    wing([[26, 6], [90, -11], [72, 16], [27, 38]], 59, 11, -16, 'steel');
    wing([[23, -25], [105, -54], [88, -15], [30, 14]], 65, -20, -14, 'gold');
    wing([[32, -15], [90, -42], [80, -22], [28, 4]], 60, -21, -6, 'blue');
  }
  const shield = [[0, -66], [45, -28], [41, 18], [0, 68], [-41, 18], [-45, -28]];
  const scaled = (scale) => shield.map(([x, y]) => [x * scale, y * scale]);
  plate(shield, -6, 14, 'gold');
  plate(scaled(.84), 4, 10, 'steel');
  plate(scaled(.72), 10, 9, 'gold');
  plate(scaled(.61), 15, 25, 'blue', -3, -9);
  plate([[0, -22], [5, -5], [15, 0], [5, 5], [0, 22], [-5, 5], [-15, 0], [-5, -5]], 38, 4, 'ice');
  return mesh;
}

function mountCrest(button) {
  const canvas = button.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.hidden = true; return; }
  const mesh = crestMesh();
  const accent = modeTheme.accent.slice(1).match(/../g).map((v) => parseInt(v, 16));
  const metals = {
    gold: [[77, 41, 17], [255, 215, 132]],
    steel: [[8, 14, 33], [113, 141, 174]],
    blue: [accent.map((v) => v * .16), accent],
    ice: [[130, 212, 255], [255, 255, 255]],
  };
  function renderPin(yaw, pitch) {
    const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch);
    function rotate([x, y, z]) {
      const depth = a * z - b * x;
      return [a * x + b * z, c * y - d * depth, d * y + c * depth];
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const { finish, faces } of mesh) {
      const [dark, light] = metals[finish];
      for (const face of faces) {
        const points = face.map(rotate);
        const [u, v] = points.slice(1, 3).map((p) => p.map((n, i) => n - points[0][i]));
        const x = u[1] * v[2] - u[2] * v[1];
        const y = u[2] * v[0] - u[0] * v[2];
        const z = u[0] * v[1] - u[1] * v[0];
        const length = Math.hypot(x, y, z) * Math.sign(z || 1);
        const diffuse = Math.max(0, (-.41 * x - .72 * y + .55 * z) / length);
        const gloss = Math.max(0, (-.22 * x - .38 * y + .898 * z) / length) ** 28;
        const rim = Math.max(0, (.86 * x + .24 * y + .45 * z) / length) ** 6;
        const rgb = light.map((v, i) => Math.round(dark[i] + (v - dark[i]) * diffuse + 154 * gloss + 90 * rim));
        ctx.fillStyle = ctx.strokeStyle = 'rgb(' + rgb.join(',') + ')';
        ctx.beginPath();
        for (const [px, py, pz] of points) {
          const scale = 740 / (370 - pz);
          ctx.lineTo(220 + scale * px, 160 + scale * py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  const rest = () => renderPin(.09, -.12);
  rest();
  button.addEventListener('pointermove', (event) => {
    if (!motionEnabled() || event.pointerType === 'touch') return;
    const rect = button.getBoundingClientRect();
    renderPin(((event.clientX - rect.left) / rect.width - .5) * .96,
      (.5 - (event.clientY - rect.top) / rect.height) * .68);
  });
  button.addEventListener('pointerleave', rest);
}
