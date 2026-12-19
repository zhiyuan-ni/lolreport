// The card renderer receives display values only. Keep dates, identities and
// evidence in the report, including when a single game earned the first tier.
function memoirCardFacts(facts) {
  const name = data.Catalog['c' + facts.id];
  const peaks = {
    placement: t('竞技场最佳名次', 'Best Arena finish'),
    pentas: t('单局五杀', 'Most pentakills'),
    assists: t('单局助攻', 'Most assists'),
    damage: t('单局对英雄伤害', 'Peak champion damage'),
    taken: t('单局承伤', 'Most damage taken'),
    kills: t('单局击杀', 'Most kills'),
    deaths: t('零阵亡获胜', 'Deathless wins'),
    streak: t('最长连胜', 'Best win streak'),
  };
  return {
    year: data.Year,
    mode: modeName(),
    champion: name?.[t(1, 0)]?.trim() || name?.[0]?.trim() || t('英雄', 'Champion'),
    level: facts.level,
    title: facts.title,
    metrics: facts.metrics.map(({ label, value }) => ({ label, value })),
    highlights: facts.highlights.filter((h) => Object.hasOwn(peaks, h.key)).slice(0, 4)
      .map(({ key, value }) => ({ label: peaks[key], value })),
  };
}

function memoirCardMarkup(facts) {
  const level = facts.level;
  const tier = t('收藏等级', 'Card tier');
  const stops = memoirLevels.map((n, i) =>
    `<span class="${i < level ? 'earned' : ''}" ${i === level - 1 ? 'aria-current="step"' : ''}>${n}</span>`).join('');
  return `<div class="collector-studio">
    <button type="button" class="collector-card" data-card-turn disabled>
      <canvas data-card-face="front" width="1080" height="1600"></canvas>
      <canvas data-card-face="back" width="1080" height="1600"></canvas>
    </button>
    <div class="collector-controls">
      <div class="collector-tier">${glyph(medalPaths.star)} ${tier} ${pad(level)}</div>
      <h3>${facts.title}</h3>
      <div class="collector-count"><span>${t('登场场次', 'Appearances')}</span><b>${count(facts.rows.length)}</b></div>
      <div class="collector-steps" role="group" aria-label="${tier}">${stops}</div>
      <div class="collector-actions">
        <button type="button" data-card-flip disabled>${glyph('M3 11a9 9 0 0 1 15-6l3 3m0-5v5h-5M21 13A9 9 0 0 1 6 19l-3-3m0 5v-5h5')}${t('翻面', 'Flip card')}</button>
        <button type="button" data-card-save disabled>${glyph('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5')}<span></span></button>
      </div>
      <div class="collector-status" role="status">${t('正在绘制卡片…', 'Drawing card…')}</div>
    </div>
  </div>`;
}

function drawMemoirCard(canvas, card, { art, icon, focus }, back) {
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const { accent, night, ink } = modeTheme;
  const white = '#fffaee', gold = '#ffdc9d';
  function gradient(y, height, stops) {
    const fill = ctx.createLinearGradient(0, y, 0, y + height);
    stops.forEach(([at, color]) => fill.addColorStop(at, color));
    return fill;
  }
  const metal = gradient(0, 1600, [
    [0, '#fff0bd'], [.12, '#a97a39'], [.4, '#fae5b3'], [.51, '#a57c40'],
    [.63, '#ffe4a0'], [.8, '#b3793a'], [.95, '#ffe7ae'], [1, '#a57a41'],
  ]);
  function block(y, height, fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, y, 1080, height);
  }
  function text(value, x, y, size, color, max, weight = 700, align = 'center') {
    ctx.textAlign = align;
    ctx.fillStyle = color;
    const font = (px) => `${weight} ${px}px Outfit,"Microsoft YaHei UI","PingFang SC",sans-serif`;
    ctx.font = font(size);
    const length = ctx.measureText(value).width;
    if (length > max) ctx.font = font(Math.floor(size * max / length));
    ctx.fillText(value, x, y, max);
  }
  function line(path, color = metal, width = 3) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(path));
  }
  function gem(x, y, size, lit) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 20, size / 20);
    const edge = 'M0 -25L19 0 0 25 -19 0Z';
    ctx.fillStyle = lit ? '#dfa758' : '#10192e';
    ctx.fill(new Path2D(edge));
    if (lit) {
      ctx.fillStyle = white;
      ctx.fill(new Path2D('M0 -25V0H-19Z'));
      ctx.fillStyle = '#ffdd91';
      ctx.fill(new Path2D('M0 -25V0H19Z'));
      ctx.fillStyle = '#915028';
      ctx.fill(new Path2D('M0 25V0H19Z'));
    }
    line(edge, lit ? gold : '#cda87090', 2);
    ctx.restore();
  }

  block(0, 1600, night);
  const height = back ? 1160 : 1200;
  if (art) {
    const scale = Math.max(1080 / art.width, height / art.height);
    const sw = 1080 / scale, sh = height / scale;
    ctx.drawImage(art, (art.width - sw) * focus, (art.height - sh) * .28, sw, sh, 0, 0, 1080, height);
    if (back) block(0, height, night + 'da');
  }
  block(0, height, gradient(0, height, [
    [0, night + 'e8'], [.24, night + '00'], [.49, night + '00'], [.72, night + 'cb'], [1, night],
  ]));
  const aura = ctx.createRadialGradient(540, 500, 60, 540, 500, 785);
  aura.addColorStop(0, ink + (back || !art ? '94' : '00'));
  aura.addColorStop(.52, night + '00');
  aura.addColorStop(1, night + 'ae');
  block(0, 1480, aura);

  // The reverse uses a portrait seal. The same seal takes the place of
  // missing full-size artwork without stretching an icon across the card.
  if (back || !art) {
    ctx.save();
    ctx.translate(540, back ? 343 : 450);
    if (!back) ctx.scale(1.38, 1.38);
    for (let i = 0; i < 72; i++) {
      ctx.rotate(Math.PI / 36);
      line('M0 150V' + (i % 6 ? 176 : 198), gold + '88', i % 6 ? 2 : 5);
    }
    for (const radius of [160, 139, 125]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = radius === 139 ? accent : gold;
      ctx.lineWidth = radius === 125 ? 8 : 2;
      ctx.stroke();
    }
    if (icon) {
      ctx.clip();
      ctx.drawImage(icon, -125, -125, 250, 250);
    } else gem(0, 0, 58, true);
    ctx.restore();
  }

  if (!back) {
    text(card.champion, 540, 922, 116, white, 880, 810);
    text(card.title, 540, 1018, 55, gold, 858, 650);
    line('M116 1112H360L376 1128H704L720 1112H964', gold + '77');
    for (let i = 0; i < 5; i++) gem(408 + i * 66, 1112, 20, i < card.level);
    const pair = card.metrics.slice(0, 2);
    if (pair.length === 2) line('M540 1160V1308', gold + '77');
    pair.forEach(({ label, value }, i) => {
      const x = pair.length === 1 ? 540 : 318 + 444 * i;
      text(value, x, 1234, 88, white, 380, 780);
      text(label, x, 1305, 43, gold, 395, 580);
    });
  } else {
    text(card.champion, 540, 641, 88, white, 870, 810);
    const fields = [...card.metrics, ...card.highlights];
    if (fields.length <= 4) {
      text(card.title, 540, 732, 52, gold, 840, 620);
      fields.push({ label: t('收藏等级', 'Card tier'), value: pad(card.level) + ' / 05' });
    }
    const spacing = Math.min(108, 562 / fields.length);
    const start = 1038 - spacing * (fields.length - 1) / 2;
    fields.forEach(({ label, value }, i) => {
      const y = start + i * spacing;
      if (i) line(`M132 ${y - spacing / 2}H948`, gold + '40', 2);
      text(label, 132, y + 16, 44, white, 492, 550, 'left');
      text(value, 948, y + 18, 53, i < card.metrics.length ? gold : accent, 300, 760, 'right');
    });
  }

  // Mirrored inlaid corner facets, a dated top rail and a mode footer.
  line('M88 27H992L1053 88V1512L992 1573H88L27 1512V88Z', metal, 6);
  line('M99 48H981L1032 99V1501L981 1552H99L48 1501V99Z', metal, 2);
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) {
      ctx.translate(1080, 0);
      ctx.scale(-1, 1);
    }
    line('M48 292L78 240V120L120 78H315L360 112H414');
    line('M48 1308L78 1360V1480L120 1522H210');
    ctx.fillStyle = metal;
    ctx.fill(new Path2D('M88 98L162 48H137L48 137V162ZM48 1463L137 1552H162L88 1502 48 1438Z'));
    gem(48, 800, 17, true);
    ctx.restore();
  }
  text(card.year, 540, 136, 60, gold, 205, 780);
  line('M143 1354H294M786 1354H937', metal);
  text(card.mode, 540, 1366, 34, gold, 448, 650);
  drawProjectFooter(ctx, 1458, gold, 122);
}

async function mountMemoirCard(root, facts) {
  const studio = root.querySelector('.collector-studio');
  const turn = studio.querySelector('[data-card-turn]');
  const flip = studio.querySelector('[data-card-flip]');
  const save = studio.querySelector('[data-card-save]');
  const status = studio.querySelector('.collector-status');
  const card = memoirCardFacts(facts);
  const detail = [...card.metrics, ...card.highlights];
  const faces = studio.querySelectorAll('canvas');
  let back = false;
  function showFace() {
    turn.classList.toggle('flipped', back);
    turn.title = back ? t('查看正面', 'View front') : t('查看背面', 'View back');
    const fields = back ? detail : card.metrics.slice(0, 2);
    turn.setAttribute('aria-label', [card.champion, card.title, turn.title,
      ...fields.map((row) => row.label + ' ' + row.value)].join(' · '));
    save.querySelector('span').textContent = back ? t('保存背面', 'Save back') : t('保存正面', 'Save front');
    status.textContent = 'PNG　1080 × 1600';
  }
  try {
    const [[portrait]] = await Promise.all([duoPosterArt([facts.id], lang), document.fonts.ready]);
    if (!studio.isConnected) return;
    drawMemoirCard(faces[0], card, portrait, false);
    drawMemoirCard(faces[1], card, portrait, true);
  } catch {
    status.textContent = t('卡片生成失败', 'Could not draw the card');
    const retry = document.createElement('button');
    retry.textContent = t('重试', 'Try again');
    retry.onclick = () => mountMemoirCard(root, facts);
    status.append(' ', retry);
    return;
  }
  showFace();
  for (const button of [turn, flip, save]) button.disabled = false;
  turn.onclick = flip.onclick = () => {
    back = !back;
    showFace();
  };
  save.onclick = () => {
    const champion = data.Catalog['c' + facts.id]?.[0]?.replace(/[^a-zA-Z0-9]/g, '') || 'champion';
    const side = back ? 'back' : 'front';
    try {
      savePoster(faces[Number(back)], `LOLReport-${card.year}${posterSuffix()}-${champion}-${side}-${lang}.png`);
      status.textContent = t('已请求下载 PNG。', 'PNG download requested.');
    } catch {
      status.textContent = t('保存失败，请重试。', 'Save failed. Try again.');
    }
  };
}
