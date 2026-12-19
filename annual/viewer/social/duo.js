// Shared results are ordered newest first, just like the main story.
function longestRun(rows, result, session = () => true) {
  let best = [],
    run = [];
  for (const g of rows) {
    if (g.s?.won !== result) {
      run = [];
      continue;
    }
    if (run.length && !session(g, run.at(-1))) run = [];
    run.push(g);
    if (run.length > best.length) best = run;
  }
  return best;
}
function buckets(list, key) {
  const byKey = new Map();
  for (const g of list) {
    const k = key(g);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(g);
  }
  return [...byKey.values()].sort((a, b) => b.length - a.length);
}
const allyChampion = (g, id) => g.r?.c?.[g.r.a.indexOf(id)] || 0;
function duoStats(p) {
  const rows = p.ally;
  const dark = rows.filter((g) => g.hour < 5);
  const calendar = buckets(rows, (g) => g.date);
  const pairable = rows.filter((g) => g.c > 0 && allyChampion(g, p.id) > 0);
  const pairs = buckets(pairable, (g) => g.c + '/' + allyChampion(g, p.id));
  const reliable = buckets(
    withStats(rows, 'won').filter((g) => g.c > 0),
    (g) => g.c,
  )
    .filter((xs) => xs.length >= 5)
    .sort(
      (a, b) => sum(b, 'won') * a.length - sum(a, 'won') * b.length || b.length - a.length || a[0].c - b[0].c,
    );
  return {
    p,
    rows,
    dark,
    calendar,
    pairs,
    pairable,
    reliable,
    first: [rows.at(-1)],
    last: [rows[0]],
    win: longestRun(rows, 1),
    loss: longestRun(rows, 0),
    busiest: calendar[0],
  };
}
const duoReports = new Map(social.partners.map((p) => [p.id, duoStats(p)]));
const nightPartners = social.partners
  .filter((p) => duoReports.get(p.id).dark.length)
  .sort((a, b) => duoReports.get(b.id).dark.length - duoReports.get(a.id).dark.length);
function duoPicker() {
  const prompt = t('搜索搭子', 'Find a teammate');
  showSocial(
    duoPicker,
    t('选择搭子', 'Choose a friend'),
    '',
    '<div class="social-list"></div>',
    `<div class="album-fields social-search"><input type="search" placeholder="${prompt}" autocomplete="off" aria-label="${prompt}"><span></span></div>`,
  );
  const field = guide.querySelector('input');
  const filter = () => {
    const q = field.value.trim().toLowerCase();
    const list = social.partners.filter((p) =>
      [socialAlias(p), nameOf(p)].some((x) => x.toLowerCase().includes(q)),
    );
    guide.querySelector('.social-search span').textContent = list.length + ' / ' + social.partners.length;
    guide.querySelector('.social-list').innerHTML =
      list
        .map(
          (p) =>
            `<button class="social-row" data-duo="${p.id}">${contactMark(p)}<span><b>${nick(p)}</b><small>${count(p.ally.length)} · ${rate(p.ally)}</small></span><strong>${t('双人报告', 'Duo recap')} →</strong></button>`,
        )
        .join('') || t('没有找到搭子。', 'No matching friends.');
    guide.scrollTop = 0;
  };
  field.addEventListener('input', filter);
  filter();
}
// Keep only the selected friend's allied games. Date-based events also work
// when anonymous exports omit starting minutes and older snapshots lack picks.
function duoMemories(d) {
  const games = d.rows.slice().reverse();
  const events = new Map();
  function mark(g, key, label) {
    if (!g) return;
    if (!events.has(g)) events.set(g, { keys: [], labels: [] });
    const moment = events.get(g);
    moment.keys.push(key);
    moment.labels.push(label);
  }

  const first = games[0];
  mark(first, 'first', t('今年首次同队', 'First game together'));
  mark(games.find((g) => g.s?.won === 1), 'firstWin', t('共同首胜', 'First shared win'));
  mark(games.find((g) => g.s?.seconds >= recordMinSeconds && g.s.pentas > 0),
    'penta', t('你拿下了五杀', 'Your pentakill'));

  let gap = 0, reunion;
  for (let i = 1; i < games.length; i++) {
    const days = (Date.parse(games[i].date) - Date.parse(games[i - 1].date)) / 86400000;
    if (days > gap) {
      gap = days;
      reunion = games[i];
    }
  }
  if (gap >= 14) mark(reunion, 'return', t(`相隔 ${gap} 天再同队`, `Together again · ${gap} days later`));
  const otherMode = games.find((g) => queueOf(g).Mode !== queueOf(first).Mode);
  if (otherMode) mark(otherMode, 'mode', t('一起换个战场', 'A different mode'));
  const milestone = [10, 25, 50, 100, 250, 500, 1000, 2000].filter((n) => n <= games.length).at(-1);
  if (milestone) mark(games[milestone - 1], 'milestone',
    t(`同队第 ${fmt(milestone)} 场`, `Game ${fmt(milestone)} together`));
  if (games.length > 1) mark(games.at(-1), 'last', t('最近一次同队', 'Most recent game'));

  return games.filter((g) => events.has(g)).map((g) => {
    const { keys, labels } = events.get(g);
    const mode = modeList.find((m) => m.Key === queueOf(g).Mode);
    const caption = [mode && modeName(mode), clock(g), outcome(g)].filter(Boolean).join(' · ');
    return { keys, title: labels.join(' · '), caption, matches: [g] };
  });
}

function duoMemoryPanel(d) {
  const { rows, pairs, calendar } = d;
  const picks = pairs[0]?.length;
  const modes = distinct(rows.map((game) => queueOf(game).Mode)).length;
  const g = picks > 1 || (modes === 1 && pairs.length) ? pairs[0][0] : rows.at(-1);
  const partner = allyChampion(g, d.p.id);
  const names = [g.c, partner].filter(Boolean).map((id) => label('c', id)).join(' × ');
  const portraits = (game) => [game.c, allyChampion(game, d.p.id)].filter(Boolean)
    .map((id) => image('c', id)).join('');
  const n = rows.length;
  const heading = n === 1 ? t('这一场，我们同队', 'One game together')
    : picks > 1 ? t('熟悉的组合', 'A familiar pairing')
    : modes > 1 ? t('并肩走过的战场', 'Across different modes')
    : calendar.length === 1 ? t('记得那一天', 'One day together')
    : t('一路并肩', 'Side by side');
  let words;
  if (picks > 1) {
    words = t(`你们有 <b>${count(picks)}</b>用的是 <b>${names}</b> 这对组合。`,
      `You played <b>${names}</b> together in <b>${count(picks)}</b>.`);
  } else if (modes > 1) {
    words = t(`今年你们在 <b>${modes} 种模式</b>里同过队。第一场，你用的是<b>${label('c', rows.at(-1).c)}</b>。`,
      `You shared <b>${modes} modes</b> this year. You started with <b>${label('c', rows.at(-1).c)}</b>.`);
  } else if (partner) {
    words = t(`${date(g.date)}，你选择了<b>${label('c', g.c)}</b>，搭档选择了<b>${label('c', partner)}</b>。`,
      `On ${date(g.date)}, you picked <b>${label('c', g.c)}</b> and your teammate chose <b>${label('c', partner)}</b>.`);
  } else {
    words = t(`${date(g.date)}，你用<b>${label('c', g.c)}</b>打响了你们今年的第一场同队对局。`,
      `You opened your year together as <b>${label('c', g.c)}</b> on ${date(g.date)}.`);
  }
  const highlights = duoMemories(d).map(({ title, caption, matches: [game] }, i) =>
    `<li><button data-duo-stat="memory" data-part="${i}">
      <time datetime="${game.date}">${date(game.date)}</time>
      <span class="duo-icons" aria-hidden="true">${portraits(game)}</span>
      <span><b>${title}</b><small>${caption}</small></span>${nextArrow}
    </button></li>`).join('');
  const intro = `<span class="duo-medallion" aria-hidden="true">${portraits(g)}</span>
      <span><strong>${heading}</strong><span class="duo-words">${words}</span></span>`;
  return `${picks > 1
      ? `<button class="duo-intro" data-duo-stat="pairs" data-part="0">${intro}${nextArrow}</button>`
      : `<section class="duo-intro">${intro}</section>`}
    <ol class="duo-timeline" aria-label="${t('同队回忆', 'Shared memories')}">${highlights}</ol>`;
}

const duoFields = () => ({
  first: t('第一次同队', 'First game'),
  last: t('最后一次同队', 'Last game'),
  win: t('最长连胜', 'Win streak'),
  loss: t('最长连败', 'Loss streak'),
  busiest: t('最疯狂的一天', 'Busiest day'),
  dark: t('深夜同队', 'Midnight games'),
  rows: t('所有同队对局', 'All games'),
  pairs: t('英雄组合', 'Champion pairs'),
  reliable: t('你的高胜率英雄', 'Your best picks'),
  calendar: t('同队日历', 'Shared calendar'),
});
function duoCalendar(d) {
  const year = Number(data.Year),
    byDate = new Map(d.calendar.map((arr, i) => [arr[0].date, i]));
  const labels = months();
  return `<div class="duo-year">${labels
    .map((label, m) => {
      const length = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
      const start = (new Date(Date.UTC(year, m, 1)).getUTCDay() + 6) % 7;
      const cells = Array.from({ length: length }, (_, i) => {
        const key = year + '-' + pad(m + 1) + '-' + pad(i + 1),
          index = byDate.get(key);
        if (index === undefined) return '<i></i>';
        const n = d.calendar[index].length,
          alt = date(key) + ' · ' + count(n);
        return `<button data-duo-stat="calendar" data-part="${index}" title="${alt}" aria-label="${alt}" class="heat-${n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4}">${i + 1}</button>`;
      }).join('');
      return `<div><b>${label}</b><div class="duo-month">${'<span></span>'.repeat(start)}${cells}</div></div>`;
    })
    .join('')}</div>`;
}
function duoChoices(d, k) {
  return d[k]
    .map((rows, i) => {
      const g = rows[0],
        partner = k === 'pairs' ? allyChampion(g, d.p.id) : 0;
      const names = label('c', g.c) + (partner ? ' × ' + label('c', partner) : '');
      return `<button data-duo-stat="${k}" data-part="${i}"><span class="duo-icons">${image('c', g.c)}${partner ? image('c', partner) : ''}</span><b>${names}</b><span>${count(rows.length)}${rateLine(rows)}</span></button>`;
    })
    .join('');
}
function duoDetail(id) {
  const d = duoReports.get(id);
  if (!d) return;
  const { p, rows } = d, titles = duoFields();
  const range = (games) => {
    const start = games.at(-1).date, end = games[0].date;
    return start === end ? date(start) : date(start) + ' – ' + date(end);
  };
  const metric = (key, sub) =>
    `<button data-duo-stat="${key}"><span>${titles[key]}</span><b>${count(d[key].length)}</b><small>${sub}</small></button>`;
  const stats = [
    ...['win', 'loss', 'busiest'].filter((key) => d[key].length > 1).map((key) => metric(key, range(d[key]))),
    d.dark.length && rows.length > 1 ? metric('dark', t('柏林时间 0–5 点', '12–5 am in Berlin')) : '',
  ].join('');
  const picks = ['pairs', 'reliable']
    .filter((key) => rows.length > 1 && d[key].length)
    .map((key) => `<section><h3>${titles[key]}</h3><div class="duo-picks">${duoChoices(d, key)}</div></section>`)
    .join('');
  const cal = `<details class="calendar-area"${d.calendar.length > 1 ? ' open' : ''}>
    <summary>${titles.calendar} · ${d.calendar.length} ${t('天', d.calendar.length === 1 ? 'day' : 'days')}</summary>
    ${duoCalendar(d)}</details>`;
  const summary = rows.length > 1 ? `<div class="duo-summary">
    <div><b>${fmt(rows.length)}</b>${t('同队场次', 'Games')}</div>
    <div><b>${fmt(d.calendar.length)}</b>${t('同队天数', 'Days together')}</div>
    ${p.results.length ? `<div><b>${p.wins} / ${p.losses}</b>${t('胜 / 负', 'Wins / losses')}</div>
    <div><b>${rate(rows)}</b>${t('胜率', 'Win rate')}</div>` : ''}</div>` : '';
  const controls = `<div class="duo-actions">
    <button data-memories>← ${t('社交回忆', 'Memories')}</button>
    ${social.partners.length > 1 ? `<button data-duo-list>${t('换个搭子', 'Switch friend')}</button>` : ''}
    <button data-duo-stat="rows">${t('全部对局', 'All games')}</button>
    <button data-duo-save>${t('保存匿名海报', 'Save anonymous poster')} ↓</button></div>`;
  showSocial(
    () => duoDetail(id),
    t('我 × ', 'Me × ') + nick(p),
    [data.Year, modeName(), t('双人年度报告', 'Duo recap'), range(rows)].join(' · '),
    `<div class="duo-content">${summary}${duoMemoryPanel(d)}
     ${stats ? `<div class="duo-stats">${stats}</div>` : ''}
     ${picks ? `<div class="duo-columns">${picks}</div>` : ''}${cal}</div>`,
    controls,
  );
  guide.querySelector('[data-duo-save]').addEventListener('click', (e) => saveDuoPoster(d, e.currentTarget));
  for (const b of guide.querySelectorAll('[data-duo-stat]'))
    b.addEventListener('click', () => duoGames(id, b.dataset.duoStat, Number(b.dataset.part)));
}
function duoGames(id, k, index) {
  const d = duoReports.get(id);
  const moment = k === 'memory' ? duoMemories(d)[index] : null;
  const list = moment ? moment.matches : Number.isInteger(index) ? d[k]?.[index] : d[k];
  if (!list?.length) return;
  const partner = (g) => allyChampion(g, id);
  const title = moment ? moment.title : k === 'calendar' ? date(list[0].date) : duoFields()[k];
  showSocial(
    () => duoGames(id, k, index),
    title,
    nick(d.p) + ' · ' + count(list.length) + rateLine(list),
    '<div class="highlight-list"></div><button class="social-more"></button>',
    `<button class="return-link" data-duo="${id}">← ${t('双人报告', 'Duo recap')}</button>`,
  );
  fillGames(
    list,
    (g) =>
      `<article>${gameCard(g)}${partner(g) ? `<div class="match-facts duo-ally">${image('c', partner(g))} ${nick(d.p)} · ${label('c', partner(g))}</div>` : ''}</article>`,
  );
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-duo-list')) duoPicker();
  if (b.hasAttribute('data-duo')) duoDetail(+b.dataset.duo);
});

// Project only aggregate numbers and champion picks into the anonymous design.
// A legacy roster may lack the other pick. Never invent a pair from separate games.
function duoPosterFacts(d) {
  const pair = d.pairs[0];
  const champions = pair
    ? [pair[0].c, allyChampion(pair[0], d.p.id)]
    : group(d.rows, 'c').slice(0, 1).map(([id]) => id);
  const known = d.rows.filter((g) => g.s?.won === 0 || g.s?.won === 1);
  return {
    year: data.Year, mode: modeName(), champions,
    pairCount: pair?.length || 0,
    pairLeader: !!pair && pair.length > 1 && pair.length > (d.pairs[1]?.length || 0),
    total: d.rows.length, days: d.calendar.length, hours: values(d.rows, 24, (g) => g.hour),
    known: known.length, wins: sum(known, 'won'), bestRun: d.win.length,
    modeCount: distinct(d.rows.map((g) => queueOf(g).Mode)).length,
  };
}

async function duoPosterArt(champions, language) {
  const decode = (bytes) => posterImage(bytes && 'data:image/webp;base64,' + bytes);
  return Promise.all((champions.length ? champions : [0]).map(async (id) => {
    const key = data.ChampionArt?.[id];
    const record = data.Catalog['c' + id];
    const [art, icon] = await Promise.all([decode(data.Art[key]), decode(record?.[2])]);
    return {
      name: id ? record?.[language === 'zh' ? 1 : 0]?.trim() || '#' + id : '',
      // Ashe's bow spans the standard landscape crop. Center her face in a narrow split.
      art, icon, focus: key === 'Ashe' ? .8 : imageFocus(key) / 100,
    };
  }));
}

function drawDuoPoster(canvas, facts, portraits, local) {
  canvas.width = 1080;
  canvas.height = 1600;
  // Match the year posters and keep PNG readback consistent across both reports.
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const { night, accent, trim, ink } = modeTheme;
  const white = '#f9f8f2';
  const { pairCount, pairLeader, total, days, wins, known, bestRun, modeCount, hours } = facts;
  function text(value, x, y, size, color, width = 938, align = 'center', weight = 700) {
    ctx.textAlign = align;
    ctx.fillStyle = color;
    const font = (px) => `${weight} ${px}px Outfit, "Microsoft YaHei UI", "PingFang SC", sans-serif`;
    ctx.font = font(size);
    const length = ctx.measureText(value).width;
    if (length > width) ctx.font = font(Math.floor(size * width / length));
    ctx.fillText(value, x, y, width);
  }
  function block(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function diamond(x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    block(-r, -r, 2 * r, 2 * r, color);
    ctx.restore();
  }

  block(0, 0, 1080, 1600, night);
  // Crop each splash to its own focal point on either side of the gold seam.
  portraits.forEach(({ art, icon, focus }, i) => {
    ctx.save();
    const x = pairCount ? 270 + 540 * i : 540;
    if (pairCount) {
      const edge = i * 1080;
      ctx.clip(new Path2D(`M${edge} 0H624L456 800H${edge}Z`));
    }
    const w = pairCount ? 708 : 1080;
    if (art) {
      const ratio = Math.max(w / art.width, 800 / art.height);
      const sw = w / ratio, sh = 800 / ratio;
      ctx.drawImage(art, (art.width - sw) * focus, (art.height - sh) * .28,
        sw, sh, x - w / 2, 0, w, 800);
    } else {
      // Keep low-resolution catalog icons small when a splash is unavailable.
      const sky = ctx.createRadialGradient(x, 309, 0, x, 309, 430);
      sky.addColorStop(0, ink);
      sky.addColorStop(1, night);
      block(0, 0, 1080, 800, sky);
      for (const radius of [160, 148, 92]) {
        ctx.beginPath();
        ctx.arc(x, 309, radius, 0, Math.PI * 2);
        ctx.strokeStyle = radius === 92 ? trim : trim + '77';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (icon) {
        ctx.clip();
        ctx.drawImage(icon, x - 92, 217, 184, 184);
      } else diamond(x, 309, 28, trim);
    }
    ctx.restore();
  });
  const fade = ctx.createLinearGradient(0, 0, 0, 800);
  for (const [at, alpha] of [[0, 'e8'], [.31, '00'], [.46, '00'], [.76, 'd9'], [1, 'ff']])
    fade.addColorStop(at, night + alpha);
  block(0, 0, 1080, 800, fade);
  if (pairCount) {
    const seam = ctx.createLinearGradient(0, 350, 0, 557);
    seam.addColorStop(0, trim + 'b5');
    seam.addColorStop(1, trim + '00');
    ctx.strokeStyle = seam;
    ctx.lineWidth = 3;
    ctx.stroke(new Path2D('M624 0L502 580'));
  }
  text('LOLReport', 65, 87, 47, white, 432, 'left', 830);
  text(facts.year + '   /   ' + facts.mode, 1015, 85, 32, white, 477, 'right');
  const halo = ctx.createRadialGradient(540, 890, 0, 540, 890, 540);
  halo.addColorStop(0, ink + '76');
  halo.addColorStop(1, ink + '00');
  block(0, 350, 1080, 1080, halo);
  const icons = portraits.map((p) => p.icon);
  if (icons.every(Boolean) && portraits.every((p) => p.art)) {
    icons.forEach((image, i) => {
      const x = pairCount ? 479 + i * 122 : 540;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, 567, 51, 0, Math.PI * 2);
      ctx.strokeStyle = trim;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.clip();
      ctx.drawImage(image, x - 53, 514, 106, 106);
      ctx.restore();
    });
  }
  const names = portraits.map((p) => p.name).join('  ×  ');
  text(names || local('并肩作战', 'Side by side'), 540, 703, 64, white, 956, 'center', 800);
  const pairLabel = pairLeader ? local('最常用组合', 'Top pairing') : local('英雄组合', 'Shared picks');
  const caption = pairCount
    ? pairLabel + '   /   ' + local(fmt(pairCount) + ' 场', fmt(pairCount) + (pairCount === 1 ? ' game' : ' games'))
    : local('我的英雄', 'My champion');
  text(names ? caption : local('双人回忆', 'Duo recap'), 540, 759, 33, trim);
  text(fmt(total), 540, 948, 182, accent, 838, 'center', 830);
  text(local('场并肩作战', total === 1 ? 'Game together' : 'Games together'), 540, 1014, 43, white);
  for (const x of [68, 758]) {
    block(x, 998, 254, 2, trim + '7d');
    diamond(x === 68 ? 322 : 758, 999, 5, trim);
  }

  const metrics = [
    [fmt(days), local('同队天数', 'Days together')],
    [pct(wins, known), local('共同胜率', 'Win rate')],
    [known ? fmt(bestRun) : '—', local('最长连胜', 'Best win streak')],
  ];
  metrics.forEach(([value, name], i) => {
    const x = 216 + i * 324;
    if (i) block(x - 162, 1052, 2, 108, trim + '55');
    text(value, x, 1102, 68, white, 296, 'center', 760);
    text(name, x, 1157, 32, trim, 295, 'center', 550);
  });
  text(local('同队开局时段', 'Shared start times'), 68, 1221, 35, white, 475, 'left');
  const right = modeCount > 1 && (!known || known === total)
    ? local(modeCount + ' 种模式', modeCount + ' modes')
    : known ? local(`${fmt(wins)} 胜  ·  ${fmt(known - wins)} 负`, `${fmt(wins)} W  ·  ${fmt(known - wins)} L`) : '';
  text(right, 1012, 1221, 32, accent, 442, 'right');
  const peak = Math.max(1, ...hours);
  hours.forEach((n, i) => {
    const h = n ? Math.max(6, Math.round(91 * n / peak)) : 3;
    block(70 + 39.5 * i, 1332 - h, 32, h, n === peak ? trim : n ? accent : white + '51');
  });
  for (const h of [0, 6, 12, 18, 24])
    text(pad(h) + ':00', 66 + h * 39.5, 1371, 26, white, 112, h === 0 ? 'left' : h === 24 ? 'right' : 'center', 530);
  block(68, 1394, 944, 2, trim + '55');
  drawProjectFooter(ctx, 1494, white, 68, local('zh', 'en'));
}

async function saveDuoPoster(d, button) {
  button.disabled = true;
  const language = lang;
  const local = (zh, en) => (language === 'zh' ? zh : en);
  try {
    const facts = duoPosterFacts(d);
    const [portraits] = await Promise.all([duoPosterArt(facts.champions, language), document.fonts.ready]);
    const canvas = document.createElement('canvas');
    drawDuoPoster(canvas, facts, portraits, local);
    const a = document.createElement('a');
    a.download = `LOLReport-${facts.year}${posterSuffix()}-duo-${pad(d.p.alias)}-${language}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  } catch {
    button.textContent = local('保存失败，点击重试', 'Save failed. Try again');
  } finally {
    button.disabled = false;
  }
}
