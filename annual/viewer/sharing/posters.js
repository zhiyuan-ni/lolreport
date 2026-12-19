// The poster model deliberately excludes player identities, rosters and match history.
const posterTitle = () => data.Recent ? t('战报海报', 'Recap posters') : t('年度海报', 'Year posters');
const posterThemes = () => data.Recent ? {hero:t('英雄主题','Hero'),print:t('极简收藏','Keepsake')} : ({
  hero: t('英雄主题', 'Hero'),
  honors: t('黑金荣誉', 'Honors'),
  stats: t('数据战报', 'Stats'),
  print: t('极简收藏', 'Keepsake'),
  profile: t('人格名片', 'Style'),
});

function posterFacts() {
  if (data.Recent) return recentPosterFacts();
  const profile = styleProfile();
  const champion = hasSignature && data.Catalog['c' + coreID]?.[t(1, 0)]?.trim();
  const unescapeLabel = (label) =>
    label.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  return {
    year: String(data.Year),
    mode: modeName(),
    name: profile.name,
    tags: profile.tags.join('   ·   '),
    emblem: profile.emblem,
    traits: profile.traits.map(({ label, value }) => ({ label, value })),
    axes: profile.axes.map(({ label, hits, total, share }) => ({ label, share, percent: pct(hits, total) })),
    stats: metrics(),
    signature: champion ? champion + '   /   ' + count(coreGames.length) : '',
    months: monthly.slice(),
    peak: pad(peakHour) + ':00',
    earned: medals().filter((m) => m.earned).length,
    awards: ceremonyAwards().map(({ title, winner, icon, tied }) => ({
      title,
      winner: unescapeLabel(awardResult(winner, tied)),
      icon,
    })),
  };
}

function posterFilename(theme, scale) {
  if (data.Recent) return `LOLReport-Recent${posterSuffix()}-${theme}-${lang}-${scale}x.png`;
  return `LOLReport-${data.Year}${posterSuffix()}-${theme}-${lang}-${scale}x.png`;
}

async function posterImage(src) {
  if (!src) return null;
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

async function posterAssets(id = coreID) {
  const key = coverArt(id);
  const art = artBytes(key);
  const avatar = data.Catalog['c' + id]?.[2];
  const cup = $('#cup-template').content.querySelector('svg').cloneNode(true);
  cup.setAttribute('width', '1200');
  cup.setAttribute('height', '1260');
  cup.querySelector('.cup-symbol').setAttribute('d', medalPaths.crown);
  cup.querySelector('.cup-year').textContent = data.Year;
  const svg = new XMLSerializer().serializeToString(cup).replaceAll('var(--accent)', modeTheme.accent);
  const [scene, portrait, trophy] = await Promise.all([
    posterImage(art && 'data:image/webp;base64,' + art),
    posterImage(avatar && 'data:image/webp;base64,' + avatar),
    posterImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)),
    document.fonts.ready,
  ]);
  return { scene, portrait, trophy, focus: imageFocus(key) / 100 };
}

// All sizes share a 1080 x 1600 design grid. Only the backing canvas changes.
function paintPoster(canvas, theme, scale, facts, assets) {
  canvas.width = Math.round(1080 * scale);
  canvas.height = Math.round(1600 * scale);
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = 'high';
  const { night, accent, ink } = modeTheme;
  const { scene, portrait, trophy, focus } = assets;
  const { year, mode, name, tags, stats, signature, months, earned, awards } = facts;
  const white = '#fbfcff';
  const soft = '#c2cbdd';
  const gold = '#f2cb85';
  const dark = '#152638';
  const family = 'Outfit, "Microsoft YaHei UI", "PingFang SC", sans-serif';
  function text(value, x, y, size, color, width = 936, weight = 700, align = 'left') {
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${family}`;
    const measured = ctx.measureText(String(value)).width;
    if (measured > width) ctx.font = `${weight} ${Math.floor((size * width) / measured)}px ${family}`;
    ctx.fillText(String(value), x, y, width);
  }
  function block(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function line(y, color, x = 72, width = 936) {
    block(x, y, width, 2, color);
  }
  function ring(x, y, r, color, width = 2) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function fade(y, height, from, to) {
    const grad = ctx.createLinearGradient(0, y, 0, y + height);
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    block(0, y, 1080, height, grad);
  }
  function picture(image, x, y, w, h, anchor = 0.5) {
    const ratio = Math.max(w / image.width, h / image.height);
    const sw = w / ratio,
      sh = h / ratio;
    ctx.drawImage(image, (image.width - sw) * anchor, (image.height - sh) * 0.28, sw, sh, x, y, w, h);
  }
  function mark(icon, x, y, size, color) {
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(medalPaths[icon]));
    ctx.restore();
  }
  function heading(color, detail, tint) {
    text('LOLReport', 72, 100, 49, color, 390, 830);
    text(detail, 1008, 98, 33, tint, 500, 680, 'right');
  }
  function footer(color) {
    line(1390, color + '66');
    drawProjectFooter(ctx, 1494, color);
  }
  function metric(i, x, y, color, labelColor, width = 278) {
    text(stats[i][0], x, y, 73, color, width, 780);
    text(stats[i][1], x, y + 52, 30, labelColor, width, 550);
  }
  if (theme === 'profile') {
    const { axes, emblem, traits } = facts;
    const { trim } = modeTheme;
    const cx = 540, cy = 737;
    const glow = ctx.createRadialGradient(cx, cy, 60, cx, cy, 700);
    glow.addColorStop(0, ink);
    glow.addColorStop(.54, ink + '40');
    glow.addColorStop(1, ink + '00');
    block(0, 0, 1080, 1600, night);
    block(0, 0, 1080, 1600, glow);
    heading(white, year + '    /    ' + mode, accent);
    line(140, trim + '77');
    text(emblem + '    /    ' + stats[0][1] + '  ' + stats[0][0], cx, 205, 36, trim, 895, 640, 'center');
    text(name, cx, 316, 98, white, 946, 840, 'center');
    for (let i = 1; i < 160; i++) {
      const x = 26 + i * 307 % 1028, y = 334 + i * i * 43 % 812;
      const size = i % 4 + 1;
      block(x, y, size, size, trim + '59');
    }

    // Independent gauges keep a missing axis distinct from an observed zero.
    // The six axes start at noon. Each measurement also shapes one point of the rose.
    const step = 2 * Math.PI / axes.length;
    const sweep = step * .90;
    const arc = (radius, start, span, color, width) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, start, start + span);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    ring(cx, cy, 251, trim + '85');
    ring(cx, cy, 189, trim + '85');
    ring(cx, cy, 161, trim, 3);
    axes.forEach(({ label, share, percent }, i) => {
      const angle = i * step - Math.PI / 2;
      const start = angle - sweep / 2;
      arc(212, start, sweep, '#ffffff21', 26);
      if (share > 0) arc(212, start, sweep * share, accent, 26);
      for (let j = 0; j <= 10; j++) {
        const major = j % 5 === 0;
        const tick = start + j * sweep / 10;
        arc(237, tick - .005, .01, major ? trim : trim + '80', major ? 16 : 7);
      }
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      if (share != null) {
        const point = 52 + share * 93;
        for (const sign of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(31, sign * 18);
          ctx.lineTo(point, 0);
          ctx.fillStyle = sign === 1 ? trim : trim + '77';
          ctx.fill();
        }
      }
      ctx.rotate(-step / 2);
      ctx.translate(251, 0);
      ctx.rotate(Math.PI / 4);
      block(-7, -7, 14, 14, trim);
      ctx.restore();
      const x = cx + Math.cos(angle) * 405;
      const y = cy + Math.sin(angle) * 333;
      text(label, x, y - 10, 34, soft, 250, 560, 'center');
      text(percent, x, y + 44, 49, share == null ? soft : white, 248, 770, 'center');
    });
    ring(cx, cy, 17, night, 20);
    ring(cx, cy, 21, trim, 3);
    ring(cx, cy, 6, white, 12);

    line(1144, trim + '77');
    const cols = traits.length === 4 ? 2 : Math.max(1, traits.length);
    const width = 936 / cols;
    traits.forEach(({ label, value }, i) => {
      const x = 72 + (i % cols + .5) * width;
      const y = traits.length === 4 ? 1190 + 116 * Math.floor(i / cols) : 1248;
      text(label, x, y, 32, trim, width - 32, 600, 'center');
      text(value, x, y + 51, 46, white, width - 32, 780, 'center');
    });
    footer(soft);
  } else if (theme === 'hero') {
    block(0, 0, 1080, 1600, night);
    if (scene) picture(scene, 0, 0, 1080, 860, focus);
    fade(0, 245, night + 'f0', night + '00');
    fade(410, 450, night + '00', night);
    heading(white, year + '    /    ' + mode, white);
    block(72, 735, 78, 6, accent);
    text(name, 68, 880, 122, white, 944, 870);
    text(tags, 72, 951, 35, accent, 936, 650);
    line(1003, accent + '80');
    stats.forEach((_, i) => metric(i, 72 + (i % 3) * 322, 1082 + Math.floor(i / 3) * (signature ? 133 : 169), white, soft));
    if (signature) {
      let x = 72;
      if (portrait) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(112, 1329, 40, 0, Math.PI * 2);
        ctx.clip();
        picture(portrait, 72, 1289, 80, 80);
        ctx.restore();
        ring(112, 1329, 41, accent, 3);
        x = 180;
      }
      text(t('本命英雄', 'Signature champion') + '    ' + signature, x, 1344, 40, accent, 1008 - x);
    }
    footer(soft);
  } else if (theme === 'honors') {
    const glow = ctx.createRadialGradient(540, 444, 10, 540, 444, 650);
    glow.addColorStop(0, '#734721');
    glow.addColorStop(0.52, '#261c1a');
    glow.addColorStop(1, '#100e16');
    block(0, 0, 1080, 1600, glow);
    heading(gold, year + '    /    ' + mode, gold);
    line(144, '#edc27465');
    for (let i = 0; i < 88; i++) {
      const x = 70 + ((i * 193) % 943),
        y = 176 + ((i * i * 71) % 486);
      block(x, y, (i % 4) + 1, (i % 4) + 1, '#ffe9b791');
    }
    ring(540, 432, 250, '#ffcb7044');
    ring(540, 432, 237, '#ffcb7066');
    if (trophy) ctx.drawImage(trophy, 280, 155, 520, 546);
    else mark('crown', 540, 420, 290, gold);
    text(t('年度荣誉榜', 'Annual honors'), 540, 789, 90, '#fff0c8', 910, 800, 'center');
    text(
      name +
        '    /    ' +
        t(`解锁 ${earned} 枚勋章`, `${earned} ${earned === 1 ? 'medal' : 'medals'} earned`),
      540,
      863,
      40,
      gold,
      875,
      600,
      'center',
    );
    const height = Math.min(145, 460 / awards.length);
    const offset = 918 + (460 - height * awards.length) / 2;
    awards.forEach((a, i) => {
      const y = offset + height * i;
      line(y, '#ebc27352');
      mark(a.icon, 100, y + height / 2, 45, gold);
      text(a.title, 163, y + height / 2 + 13, 36, '#ede6dc', 374, 570);
      text(a.winner, 1008, y + height / 2 + 15, 45, gold, 427, 760, 'right');
    });
    footer('#c2b59d');
  } else if (theme === 'stats') {
    block(0, 0, 1080, 1600, night);
    heading(white, mode, accent);
    line(144, accent);
    text(t('年度战报', 'Season report'), 72, 256, 69, white, 710, 800);
    text(year, 1008, 256, 66, accent, 220, 780, 'right');
    text(stats[0][0], 62, 503, 240, accent, 715, 850);
    text(stats[0][1], 1004, 495, 44, white, 208, 630, 'right');
    text(name, 72, 588, 46, white, 924);
    line(652, '#ffffff4d');
    for (const [j, i] of [1, 2, 3, 4, 5].entries()) {
      const col = j % 3;
      metric(i, 72 + col * 322, 753 + Math.floor(j / 3) * 175, white, soft);
    }
    text(facts.peak, 716, 928, 72, white, 290, 770);
    text(t('开局高峰', 'Peak hour'), 716, 980, 30, soft, 290, 550);
    line(1040, '#ffffff4d');
    text(t('每月对局', 'Monthly matches'), 72, 1104, 40, white);
    const high = Math.max(1, ...months);
    months.forEach((n, i) => {
      const x = 72 + i * 79;
      const h = (150 * n) / high;
      block(x, 1309 - h, 64, Math.max(h, 2), n === high ? accent : accent + '88');
      if (n) text(fmt(n), x + 32, 1297 - h, 24, white, 74, 650, 'center');
      text(pad(i + 1), x + 32, 1358, 27, soft, 64, 530, 'center');
    });
    footer(soft);
  } else {
    const paper = '#f9f6ec';
    block(0, 0, 1080, 1600, paper);
    heading(dark, mode, ink);
    line(148, dark);
    text(year, 54, 404, 303, dark, data.Recent ? 750 : 940, 850);
    mark('star', 918, 303, 145, ink);
    if (scene) picture(scene, 72, 470, 936, 465, focus);
    else {
      block(72, 470, 936, 465, night);
      mark('star', 540, 702, 200, accent);
    }
    text(name, 72, 1063, 93, ink, 936, 790);
    text(tags, 72, 1137, 33, dark, 936, 550);
    line(1201, dark);
    for (let i = 0; i < 3; i++) metric(i, 72 + i * 322, 1294, dark, ink);
    footer(dark);
  }
}

// Export exactly the visible canvas. No source JSON or report markup enters the file.
function savePoster(canvas, filename) {
  // Keep the download in the original click, including when opening a local HTML file.
  const png = canvas.toDataURL('image/png');
  if (!png.startsWith('data:image/png')) throw new Error('PNG encoding failed');
  const link = document.createElement('a');
  link.href = png;
  link.download = filename;
  link.click();
}

async function openPosters(theme) {
  const themes = posterThemes();
  if (!Object.hasOwn(themes, theme)) theme = 'hero';
  let scale = 2;
  const facts = posterFacts();
  const options = Object.entries(themes)
    .map(
      ([id, title]) =>
        `<button type="button" data-template="${id}"><canvas aria-hidden="true"></canvas>${title}</button>`,
    )
    .join('');
  showGuide(
    posterTitle(),
    facts.year + '　/　' + facts.mode,
    `<div class="poster-studio">
      <button type="button" class="poster-sheet" aria-expanded="false" disabled>
        <canvas role="img"></canvas>
        ${glyph('M20 20l-5-5M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M7 10h6M10 7v6')}
      </button>
      <fieldset class="poster-controls" disabled>
        <div class="poster-options" role="group" aria-label="${t('海报样式', 'Design')}">${options}</div>
        <div class="poster-sizes" role="group" aria-label="${t('图片尺寸', 'Image size')}">
          <button type="button" data-scale="1">${t('标准', 'Standard')}<small>1080 × 1600</small></button>
          <button type="button" data-scale="2">${t('高清', 'High resolution')}<small>2160 × 3200</small></button>
        </div>
        ${data.Anonymous || data.Recent ? '' : `<p><button type="button" class="share-link" data-share-info aria-haspopup="dialog">${shareTitle()}</button></p>`}
        <button type="button" class="poster-save">${glyph('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5')}${t('保存匿名 PNG', 'Save anonymous PNG')}</button>
      </fieldset>
      <div class="poster-status" role="status">${t('正在生成预览…', 'Preparing preview…')}</div>
      ${projectLinks()}
    </div>`,
    'posters',
  );
  const studio = guide.querySelector('.poster-studio');
  const canvas = studio.querySelector('.poster-sheet canvas');
  const sheet = studio.querySelector('.poster-sheet');
  const controls = studio.querySelector('fieldset');
  const status = studio.querySelector('.poster-status');
  const designs = studio.querySelectorAll('[data-template]');
  const sizes = studio.querySelectorAll('[data-scale]');
  const failed = t('无法生成海报，请重试。', 'Could not create the poster. Please try again.');
  try {
    const assets = await posterAssets(facts.champion);
    if (!studio.isConnected || !guide.open) return;
    function refresh() {
      status.textContent = '';
      for (const b of designs) b.setAttribute('aria-pressed', b.dataset.template === theme);
      for (const b of sizes) b.setAttribute('aria-pressed', Number(b.dataset.scale) === scale);
      const description = [themes[theme], facts.name, facts.mode];
      if (theme === 'profile') {
        description.push(facts.emblem, ...facts.axes.map((a) => a.label + ' ' + a.percent),
          ...facts.traits.map((a) => a.label + ' ' + a.value));
      }
      canvas.setAttribute('aria-label', description.join(' · '));
      paintPoster(canvas, theme, scale, facts, assets);
    }
    for (const b of designs) paintPoster(b.querySelector('canvas'), b.dataset.template, 0.15, facts, assets);
    refresh();
    controls.disabled = false;
    sheet.disabled = false;
    sheet.title = t('放大预览', 'Enlarge preview');
    sheet.addEventListener('click', () => {
      const enlarged = studio.classList.toggle('enlarged');
      sheet.setAttribute('aria-expanded', enlarged);
      sheet.title = enlarged ? t('返回海报选项', 'Back to options') : t('放大预览', 'Enlarge preview');
      guide.scrollTop = 0;
    });
    controls.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button || controls.disabled) return;
      if (button.dataset.template || button.dataset.scale) {
        theme = button.dataset.template || theme;
        scale = Number(button.dataset.scale) || scale;
        refresh();
        return;
      }
      if (!button.classList.contains('poster-save')) return;
      try {
        savePoster(canvas, posterFilename(theme, scale));
        status.textContent = t('已请求下载 PNG。', 'PNG download requested.');
      } catch {
        status.textContent = failed;
      }
    });
  } catch {
    status.textContent = failed;
    const retry = document.createElement('button');
    retry.dataset.poster = theme;
    retry.textContent = t('重试', 'Retry');
    status.append(' ', retry);
  }
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-poster]');
  if (button) openPosters(button.dataset.poster);
});
