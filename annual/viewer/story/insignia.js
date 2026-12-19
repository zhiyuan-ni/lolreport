// The six spokes share a 0–100% scale. Never close a polygon across missing observations.
function personalityChart({ axes }) {
  const point = (index, radius) => {
    const a = index * Math.PI / 3;
    return [Math.sin(a), -Math.cos(a)].map((v) => Math.round(v * radius * 100) / 100).join(',');
  };
  const at = (i, ratio) => point(i, 96 * ratio);
  const grid = [.25, .5, .75, 1].map((r) =>
    `<polygon points="${axes.map((_, i) => at(i, r)).join(' ')}"/>`).join('');
  const ticks = Array.from({ length: 120 }, (_, i) =>
    `M${point(i / 20, 109)}L${point(i / 20, i % 5 ? 106 : 102)}`).join('');
  const rim = axes.map((_, i) =>
    `<path transform="rotate(${60 * i})" d="M0 -116 4 -109 0 -99 -4 -109Z"/>`).join('');
  const readings = axes.map(({ share }) => Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : null);
  const spokes = readings.map((r, i) =>
    `<path d="M0 0L${at(i, 1)}"${r === null ? ' stroke-dasharray="2 4"' : ''}/>`).join('');
  const points = readings.map((r, i) => r === null ? null : at(i, r));
  const trace = points.includes(null)
    ? points.map((p, i) => {
        if (!p) return '';
        const next = points[(i + 1) % points.length];
        return `<path d="M0 0L${p}${next ? 'L' + next + 'Z' : ''}"/>`;
      }).join('')
    : `<polygon points="${points.join(' ')}"/>`;
  const nodes = points.map((p) => p ? `<g transform="translate(${p})"><circle r="7"/><circle r="3.6"/></g>` : '').join('');
  const positions = [[0, -142], [119, -59], [119, 53], [0, 134], [-119, 53], [-119, -59]];
  const alt = [];
  const labels = axes.map(({ label, hits, total }, i) => {
    const [x, y] = positions[i];
    const missing = readings[i] === null;
    const value = missing ? '—' : pct(hits, total);
    alt.push(label + ' ' + (missing ? t('暂无数据', 'No data') : value));
    return `<text x="${x}" y="${y}" text-anchor="${x === 0 ? 'middle' : x < 0 ? 'end' : 'start'}"${missing ? ' class="unobserved"' : ''}>` +
      `${escapeText(label)}<tspan x="${x}" dy="22">${value}</tspan></text>`;
  }).join('');
  return `<svg class="personality-chart" viewBox="-220 -165 440 330" role="img" aria-label="${escapeText(alt.join(' · '))}">
    <g class="dial-rim"><circle r="111"/><path d="${ticks}"/><circle r="99"/>${rim}</g>
    <g class="dial-grid">${grid}${spokes}</g>
    <g class="dial-values"><g class="dial-trace">${trace}</g><g class="dial-marks">${nodes}</g></g>
    ${labels}
  </svg>`;
}

// A personal mark cut into a six-sided setting. All geometry is local.
function personalitySeal(symbol) {
  const marks = {
    damage: 'M22 9 12 22h7l-1 9 10-13h-7Z',
    survival: 'M10 21h5l3-9 4 16 3-10 2 3h3',
    teamwork: 'M20 24 11 15v7l9 8 9-8v-7ZM20 10l3 5-3 4-3-4Z',
    frontline: 'M20 10 29 14Q28 25 20 30 12 25 11 14ZM20 15v10M16 19h8',
    balanced: 'M12 15h16M20 11v17m-4 0h8M13 15l-4 8q4 4 8 0ZM27 15l-4 8q4 4 8 0Z',
    roster: 'M20 10l5 8-5 8-5-8ZM12 17l-2 2 7 9M28 17l2 2-7 9',
    loyal: 'M20 29 11 20Q8 10 17 13l3 3 3-3Q32 10 29 20Z',
    social: 'M17 16a3 3 0 1 1 6 0 3 3 0 1 1-6 0M14 28a6 6 0 0 1 12 0M12 16v3m-3 6 3-3M28 16v3m3 6-3-3',
    travel: 'M10 26l9-15 5 8 2-3 5 10ZM15 18l4 2 3-3M20 26l4-7',
    time: 'M13 12h14M13 28h14M14 12q0 5 6 8-6 3-6 8M26 12q0 5-6 8 6 3 6 8',
    explorer: 'M20 9l2.8 8.2L31 20l-8.2 2.8L20 31l-2.8-8.2L9 20l8.2-2.8Z',
  };
  const mark = Object.hasOwn(marks, symbol) ? marks[symbol] : marks.explorer;
  return `<svg class="personality-seal" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path d="M20 1 36 10V30L20 39 4 30V10Z"/>
    <path d="M8 11 20 4l12 7M8 29l12 7 12-7"/>
    <path d="${mark}"/>
  </svg>`;
}
