// The print is drawn from a small allowlist. Keep names of players, match
// dates, evidence, storage keys and report paths out of the canvas.
function vaultPrintFacts(state) {
  const clean = (s) => String(s).replaceAll('&amp;', '&').replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>');
  const items = state.pins.map((id) => {
    const entry = state.book.byId.get(id);
    const { medal, award, record, level, title } = entry;
    const winner = award?.joint[vaultPlacement(state, entry)] || award;
    const caption = medal ? medalTiers()[medal.tier] :
      award ? awardResult(winner.winner, award.tied) :
      record ? record.value : vaultLevel(level) + ' · ' + count(entry.rows.length);
    return { title: clean(title), category: vaultTabs()[entry.kind], caption: clean(caption), image: vaultArtwork(entry, true) };
  });
  return { year: data.Year, mode: modeName(), title: vaultTitle(), items };
}

function drawVaultPrint(canvas, facts, art) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !art.every(Boolean)) throw Error('Missing showcase artwork');
  const gold = '#ffdb91', paper = '#fff9e8', silver = '#bcd3de';
  const base = ctx.createLinearGradient(0, 0, 0, 1350);
  base.addColorStop(0, '#142d40');
  base.addColorStop(.4, '#091322');
  base.addColorStop(1, '#07101c');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1080, 1350);
  const text = (value, x, y, size, color, width, weight = 600) => {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px Outfit,"Microsoft YaHei",sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(value, x, y, width);
  };
  const line = (x1, y1, x2, y2, color) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  const diamond = (x, y, w) => {
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x, y - w * 1.4);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x, y + w * 1.4);
    ctx.closePath();
    ctx.fillStyle = gold;
    ctx.fill();
  };
  ctx.lineWidth = 2;
  for (const inset of [26, 36]) {
    ctx.strokeStyle = inset === 26 ? '#be9954' : '#826439';
    ctx.strokeRect(inset, inset, 1080 - 2 * inset, 1350 - 2 * inset);
  }
  for (const x of [36, 1044]) for (const y of [36, 1314]) diamond(x, y, 10);
  text(facts.year, 540, 117, 52, gold, 600);
  text(facts.title, 540, 205, 70, paper, 940, 720);
  text(facts.mode, 540, 265, 33, silver, 900);
  for (const y of [308, 1206]) {
    line(99, y, 981, y, '#a28355');
    diamond(540, y, 10);
  }
  const slots = [
    [], [[540, 738]], [[305, 738], [775, 738]],
    [[540, 533], [305, 949], [775, 949]],
    [[305, 533], [775, 533], [305, 961], [775, 961]],
  ][facts.items.length];
  if (slots.length === 4) {
    line(114, 757, 966, 757, '#425569');
    line(540, 362, 540, 1152, '#425569');
    diamond(540, 757, 6);
  }
  facts.items.forEach((entry, i) => {
    const [x, y] = slots[i];
    const scale = slots.length === 1 ? 1.72 : slots.length === 2 ? 1.2 : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const halo = ctx.createRadialGradient(0, -57, 0, 0, -57, 179);
    halo.addColorStop(0, '#40749085');
    halo.addColorStop(1, '#18365200');
    ctx.fillStyle = halo;
    ctx.fillRect(-180, -240, 360, 370);
    ctx.drawImage(art[i], -128, -205, 256, 256);
    text(entry.category, 0, 82, 23, silver, 380, 520);
    text(entry.title, 0, 129, 36, paper, 398, 680);
    text(entry.caption, 0, 168, 27, gold, 390);
    ctx.restore();
  });
  text('LOLReport', 540, 1272, 32, gold, 880, 660);
}

async function openVaultPrint(state) {
  const facts = vaultPrintFacts(state);
  vaultOverlay(`<div class="vault-print"><h2 id="vault-extra-title">${t('展柜海报', 'Showcase print')}</h2>
    <canvas width="1080" height="1350" aria-label="${facts.title}"></canvas>
    <button data-vault-save disabled>${t('保存海报', 'Save print')}</button><small role="status">PNG　1080 × 1350</small></div>`);
  const root = vaultExtra.querySelector('.vault-print');
  const canvas = root.querySelector('canvas'), save = root.querySelector('button'), status = root.querySelector('small');
  try {
    const [art] = await Promise.all([Promise.all(facts.items.map((row) => posterImage(row.image))), document.fonts.ready]);
    if (!root.isConnected) return;
    drawVaultPrint(canvas, facts, art);
    save.disabled = false;
  } catch {
    status.textContent = t('海报生成失败', 'Could not draw the print');
    return;
  }
  save.onclick = () => {
    try {
      savePoster(canvas, `LOLReport-${facts.year}${posterSuffix()}-honors-collection-${lang}.png`);
      status.textContent = t('已请求下载 PNG。', 'PNG download requested.');
    } catch { status.textContent = t('保存失败，请重试。', 'Save failed. Try again.'); }
  };
}
