// Compare a player's own post-game records. No results or global population estimates enter these calculations.
const labMetrics = () => ({
  damage: t('分均伤害', 'Damage/min'),
  taken: t('分均承伤', 'Taken/min'),
  assists: t('分均助攻', 'Assists/min'),
  gold: t('分均金币', 'Gold/min'),
});
const labTabs = () => ({
  single: t('单枚对照', 'Augments'),
  pair: t('黄金组合', 'Pairs'),
  hero: t('英雄搭配', 'Champions'),
  build: t('出装研究', 'Builds'),
  chance: t('质变与棱彩', 'Transmute & tiers'),
  style: t('海克斯偏好', 'Preferences'),
});
const labThemes = () => ({
  damage: t('输出', 'Damage'),
  survival: t('生存', 'Survival'),
  growth: t('成长与经济', 'Growth & economy'),
  chance: t('随机机制', 'Random effects'),
  speed: t('速度', 'Speed'),
  support: t('团队', 'Team'),
  utility: t('功能', 'Utility'),
  general: t('通用', 'General'),
  unknown: t('未分类', 'Unclassified'),
});
const transmuteIDs = [1237, 1238, 1243];
const labMinimum = { single: 10, pair: 5, hero: 3, build: 3, chance: 5, style: 5 };
const labMedian = (values) => {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b),
    mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};
function labStyles(id, tags) {
  const groups = new Set();
  const mapping = {
    damage: 'damage',
    resilience: 'survival',
    speed: 'speed',
    ally: 'support',
    general: 'general',
    utility: 'utility',
    quest: 'growth',
    questline: 'growth',
    economy: 'growth',
    statanvil: 'growth',
  };
  for (const tag of tags[id] || []) if (mapping[tag]) groups.add(mapping[tag]);
  if ([1204, 1353, 1390].includes(id)) groups.add('growth');
  if ([...transmuteIDs, 12317, 1342].includes(id)) groups.add('chance');
  return groups.size ? [...groups] : ['unknown'];
}
function labIndex(list, reference, tiers) {
  const core = new Set(reference.CoreItems),
    groups = new Map();
  const facts = new Map();
  for (const g of list) {
    const a = distinct(g.a.filter((id) => id > 0)).sort((x, y) => x - y);
    const items = distinct(g.i.filter((id) => core.has(id))).sort((x, y) => x - y);
    const prism = g.a.filter((id) => tiers[id] === 'prismatic').length;
    const complete =
      g.a.length > 0 && g.a.every((id) => ['silver', 'gold', 'prismatic', 'eventchoice'].includes(tiers[id]));
    const styles = new Map();
    for (const id of a)
      for (const tag of labStyles(id, reference.Tags)) {
        if (!styles.has(tag)) styles.set(tag, []);
        styles.get(tag).push(id);
      }
    facts.set(g, { a, items, prism, complete, styles });
  }
  const hands = [...facts.values()].filter((x) => x.complete);
  const peak = Math.max(0, ...hands.map((x) => x.prism));
  const heroes = group(list, 'c').sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const withAug = list.filter((g) => facts.get(g).a.length);
  const rolls = withAug.filter((g) => facts.get(g).a.some((id) => transmuteIDs.includes(id)));
  const builds = list.filter((g) => g.c > 0 && facts.get(g).items.length >= 2);
  const champions = new Map(heroes.map(([id]) => [id, []]));
  for (const g of list) champions.get(g.c)?.push(g);
  function entries(mode, hero = 0) {
    const key = mode + '-' + hero;
    if (groups.has(key)) return groups.get(key);
    const byID = new Map(),
      byChampion = new Map();
    const base = (hero ? champions.get(hero) || [] : list).filter((g) => {
      const f = facts.get(g);
      return mode === 'build' ? f.items.length >= 2 : f.a.length >= (mode === 'pair' ? 2 : 1);
    });
    for (const g of base) {
      if (g.c > 0) {
        if (!byChampion.has(g.c)) byChampion.set(g.c, []);
        byChampion.get(g.c).push(g);
      }
      const f = facts.get(g);
      function add(key, ids = [], kind = 'a', picks = 1) {
        if (!byID.has(key)) byID.set(key, { key, mode, kind, ids, rows: [], picks: 0, measurements: {} });
        const r = byID.get(key);
        r.rows.push(g);
        r.picks += picks;
      }
      if (mode === 'chance') {
        const taken = f.a.filter((id) => transmuteIDs.includes(id));
        if (taken.length) add('any', [], 'a', taken.length);
        for (const id of taken) add('roll' + id, [id]);
        if (f.complete) add('prism' + f.prism);
      } else if (mode === 'style') {
        for (const [tag, ids] of f.styles) add(tag, [], 'a', ids.length);
      } else if (mode === 'build' || mode === 'pair') {
        const ids = mode === 'build' ? f.items : f.a;
        ids.forEach((v, i) => {
          for (const other of ids.slice(i + 1))
            add(v + '-' + other, [v, other], mode === 'build' ? 'i' : 'a');
        });
      } else for (const id of f.a) add(String(id), [id]);
    }
    const rows = [...byID.values()];
    for (const r of rows) r.pool = byChampion;
    groups.set(key, rows);
    return rows;
  }
  function measure(r, k) {
    if (r.measurements[k]) return r.measurements[k];
    const selected = new Set(r.rows);
    const controls = new Map(),
      values = [],
      gaps = [];
    const byTier = r.mode === 'chance' && r.key.startsWith('prism');
    for (const g of r.rows) {
      const value = labPerMinute(g, k);
      if (value === null) continue;
      values.push(value);
      if (!(g.c > 0)) continue;
      if (!controls.has(g.c)) {
        const other = r.pool
          .get(g.c)
          .filter(
            (o) => !selected.has(o) && (!byTier || facts.get(o).complete) && labPerMinute(o, k) !== null,
          );
        if (other.length >= 3)
          controls.set(g.c, { n: other.length, mid: labMedian(other.map((o) => labPerMinute(o, k))) });
        else controls.set(g.c, null);
      }
      const ref = controls.get(g.c);
      if (ref) gaps.push(value - ref.mid);
    }
    const comparison = {
      n: values.length,
      used: gaps.length,
      median: labMedian(values),
      gap: gaps.length >= labMinimum[r.mode] ? labMedian(gaps) : null,
      controls,
    };
    r.measurements[k] = comparison;
    return comparison;
  }
  return {
    facts,
    heroes,
    builds,
    rolls,
    peak,
    known: hands.length,
    pickCount: withAug.reduce((n, g) => n + facts.get(g).a.length, 0),
    withAug,
    entries,
    measure,
  };
}
function labPerMinute(g, k) {
  return g.s?.seconds >= recordMinSeconds && Number.isFinite(g.s[k]) ? (g.s[k] * 60) / g.s.seconds : null;
}
// Comparisons need similar games. The combined view therefore studies only Mayhem.
const labGames = mayhemGames.length ? mayhemGames : combined ? [] : games;
const labMode = combined ? modeList.find((m) => m.Key === 'mayhem') : view;
const lab = labIndex(labGames, data.Lab || { Tags: {}, CoreItems: [] }, data.Collection.Tiers);
const labName = () => (lab.withAug.length ? t('海克斯研究室', 'Augment lab') : t('出装研究室', 'Build lab'));
const labNumber = (x, k, sign = false) => {
  if (x === null) return '—';
  const normal = k === 'assists' ? 2 : 0;
  const digits =
    x && Math.abs(x) < 1 ? Math.max(normal, Math.min(12, Math.ceil(-Math.log10(Math.abs(x))))) : normal;
  const n = Number(x.toFixed(digits));
  return (
    (n > 0 && sign ? '+' : '') +
    (n === 0 ? '0' : n.toLocaleString('en-US', { maximumFractionDigits: digits }))
  );
};
const labNamed = (r) => r.ids.every((id) => [0, 1].every((i) => data.Catalog[r.kind + id]?.[i]?.trim()));
const labTitle = (r) => {
  if (r.mode === 'style') return labThemes()[r.key];
  if (r.key === 'any') return t('所有质变', 'Any Transmute');
  if (r.key.startsWith('prism')) {
    const n = Number(r.key.slice(5));
    return t('单局 ' + n + ' 枚棱彩', n + ' Prismatic ' + (n === 1 ? 'slot' : 'slots'));
  }
  return r.ids.map((id) => label(r.kind, id)).join(' × ');
};
function labRanking(rows, k, sort) {
  const common = (a, b) => b.rows.length - a.rows.length || a.key.localeCompare(b.key, 'en');
  const result = rows.slice();
  if (sort === 'count') return result.sort(common);
  if (sort === 'picks') return result.sort((a, b) => b.picks - a.picks || common(a, b));
  if (sort === 'chance')
    return result.sort((a, b) =>
      a.key.startsWith('prism') && b.key.startsWith('prism')
        ? b.key.localeCompare(a.key)
        : Number(a.key.startsWith('prism')) - Number(b.key.startsWith('prism')) || a.key.localeCompare(b.key),
    );
  const direction = sort === 'up' ? 1 : -1;
  return result
    .filter((r) => {
      if (r.rows.length < labMinimum[r.mode] || !labNamed(r)) return false;
      const gap = lab.measure(r, k).gap;
      return gap !== null && gap * direction > 1e-10;
    })
    .sort(
      (a, b) =>
        direction * (lab.measure(b, k).gap - lab.measure(a, k).gap) ||
        lab.measure(b, k).used - lab.measure(a, k).used ||
        common(a, b),
    );
}

const labAvailable = (mode) =>
  mode === 'build'
    ? lab.builds.length
    : mode === 'hero'
      ? lab.heroes.length && lab.withAug.length
      : mode === 'chance'
        ? lab.rolls.length || lab.known
        : mode === 'pair'
          ? lab.withAug.some((g) => lab.facts.get(g).a.length >= 2)
          : lab.withAug.length;
function labEntry(page) {
  const mode = { a: 'single', c: 'hero', i: 'build' }[page];
  if (!mode || !labAvailable(mode)) return '';
  return `<button class="album-link" data-lab="${mode}" aria-haspopup="dialog">${mode === 'single' ? labName() : labTabs()[mode]} ${nextArrow}</button>`;
}
const labImages = (r) => `<span class="lab-images">${r.ids.map((id) => image(r.kind, id)).join('')}</span>`;
function addLabChapters(add) {
  if ((lab.withAug.length || lab.builds.length) < 5) return;
  const all = lab.entries('single'),
    top = labRanking(all, 'damage', 'up')[0],
    low = labRanking(all, 'damage', 'down')[0];
  const pair = labRanking(lab.entries('pair'), 'damage', 'up')[0];
  const spotlight = (r, title, sort) => {
    if (!r) return '';
    const m = lab.measure(r, 'damage');
    return `<button data-lab="${r.mode}" data-scope="${sort}" data-lab-id="${r.key}">${labImages(r)}<span><small>${title} · ${t(m.used + ' 场可比', m.used + ' compared')}</small><b>${labTitle(r)}</b></span><strong>${labNumber(m.gap, 'damage', true)}</strong>${nextArrow}</button>`;
  };
  const highlights =
    spotlight(top, t('本命海克斯', 'Signature pick'), 'up') +
    spotlight(low, t('海克斯陷阱', 'Below usual'), 'down') +
    spotlight(pair, t('黄金组合', 'Standout pair'), 'up');
  const press = lab.withAug.length ? 'single' : 'build';
  add(
    'lab',
    'Viktor',
    'comparison',
    labName(),
    t('哪些选择最亮眼？', 'What stood out?'),
    highlights ? line(t('分均伤害 · 同英雄差值', 'Damage per minute vs. same champion')) : '',
    (highlights
      ? `<div class="lab-stars">${highlights}</div>`
      : stats([
          lab.withAug.length
            ? [count(lab.withAug.length), t('海克斯记录', 'Augment history')]
            : [fmt(lab.entries('build').length), t('装备组合', 'Item pairs')],
          [count(lab.builds.length), t('双件出装', 'Core builds')],
        ])) +
      `<button class="album-link" data-lab="${press}" data-scope="${top ? 'up' : 'count'}">${t('进入研究室', 'Open the lab')} ${nextArrow}</button>`,
  );
  if (!lab.rolls.length && !lab.peak) return;
  const rows = lab.entries('chance'),
    peak = rows.find((r) => r.key === 'prism' + lab.peak);
  const rolls = transmuteIDs.map((id) => rows.find((r) => r.key === 'roll' + id)).filter(Boolean);
  const trio = rolls
    .map(
      (r) =>
        `<button data-lab="chance" data-lab-id="${r.key}">${image('a', r.ids[0])}<span>${labTitle(r)}</span><b>${count(r.rows.length)}</b></button>`,
    )
    .join('');
  const record = lab.peak
    ? `<button class="lab-peak" data-lab="chance" data-lab-id="${peak.key}">${image('c', peak.rows[0].c)}<span><small>${t('极致棱彩', 'Prismatic record')}</small><b>${t('单局最多 ' + lab.peak + ' 枚', 'Up to ' + lab.peak + ' in a game')} · ${count(peak.rows.length)}</b></span>${nextArrow}</button>`
    : '';
  const rollPicks = rows.find((r) => r.key === 'any')?.picks;
  add(
    'chance',
    splash(peak?.rows[0].c, 'Ziggs'),
    'comparison',
    t('质变与棱彩', 'Transmute & tiers'),
    lab.rolls.length ? t('你的质变人生', 'Taking a chance') : t('极致棱彩', 'Prismatic peak'),
    lab.rolls.length
      ? fig(lab.rolls.length, t('场质变', 'Transmute games')) +
          line(
            t(
              `质变出现 <b>${rollPicks}</b> 次。`,
              `<b>${rollPicks}</b> Transmute picks.`,
            ),
          )
      : '',
    (trio ? `<div class="lab-trio">${trio}</div>` : '') +
      record +
      `<button class="text-action" data-lab="style">${t('查看海克斯偏好', 'Explore preferences')} →</button>`,
  );
}

function labSearch(r, query) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const names = [
    labTitle(r),
    r.key,
    ...r.ids.flatMap((id) => {
      const x = data.Catalog[r.kind + id] || [];
      return [x[0], x[1], String(id)];
    }),
  ]
    .join(' ')
    .toLowerCase();
  return words.every((w) => names.includes(w));
}

function labProfileRow(r) {
  const choices = group(
    r.rows.map((g) => ({ a: lab.facts.get(g).styles.get(r.key) })),
    'a',
  );
  const [id, n] = choices[0];
  const share = pct(r.picks, lab.pickCount);
  return `<button class="lab-profile" data-lab-open="${r.key}">${image('a', id)}
 <span><b>${labTitle(r)}</b><small>${label('a', id)} · ${n}</small></span>
 <span class="lab-share"><i><i style="width:${share}"></i></i><strong>${share}</strong></span>
 <span><b>${t(fmt(r.picks) + ' 次', fmt(r.picks) + ' picks')}</b><small>${count(r.rows.length)}</small></span>${nextArrow}</button>`;
}

function labRow(r, k, max) {
  const m = lab.measure(r, k);
  const extra =
    r.mode === 'chance' && r.key === 'any'
      ? t(r.picks + ' 次选择', r.picks + ' picks')
      : r.ids.length === 1
        ? albumTypes('a')[data.Collection.Tiers[r.ids[0]] || 'unknown'] || ''
        : null;
  const gap = m.gap;
  const tone = gap === null ? 'quiet' : gap < 0 ? 'minus' : 'plus';
  const bar =
    gap === null ? '' : `<i class="lab-axis"><i style="width:${(50 * Math.abs(gap)) / max}%"></i></i>`;
  const main = r.ids.length
    ? labImages(r)
    : `<span class="lab-chip">${
        r.key === 'any'
          ? image(
              'a',
              transmuteIDs.find((id) => r.rows[0].a.includes(id)),
            )
          : '◆ ' + r.key.slice(5)
      }</span>`;
  return `<button class="lab-row ${tone}" data-lab-open="${r.key}"><span class="lab-selection">${main}<span><b>${labTitle(r)}</b><small>${count(r.rows.length)}${extra ? ' · ' + extra : ''}</small></span></span>
 <span><b>${labNumber(m.median, k)}</b><small>${t(m.n + ' 场有效', m.n + ' valid')}</small></span>
 <span class="lab-delta">${bar}<span><b>${labNumber(gap, k, true)}</b><small>${t(m.used + ' 场可比', m.used + ' compared')}</small></span></span>${nextArrow}</button>`;
}
function labSorts(mode) {
  if (mode === 'chance') return { chance: t('按类型', 'By type') };
  if (mode === 'style') return { picks: t('按选择次数', 'By picks') };
  return {
    up: t('高于平时', 'Above usual'),
    down: t('低于平时', 'Below usual'),
    count: t('全部 · 按场次', 'All by games'),
  };
}
function labDefaultHero(mode) {
  return mode === 'build' ? lab.builds.length && group(lab.builds, 'c')[0][0] : lab.heroes[0]?.[0];
}
function startLab(mode, sort, id) {
  const state = {
    mode,
    k: 'damage',
    sort: sort || Object.keys(labSorts(mode)).at(-1),
    q: '',
    hero: labDefaultHero(mode),
    limit: 30,
    scroll: 0,
  };
  if (id) {
    const row = lab.entries(mode).find((r) => r.key === id);
    if (row) return labDetail(state, row);
  }
  showLab(state);
}
const labSelect = (attr, title, options, chosen) =>
  `<select aria-label="${title}" data-lab-select="${attr}">${Object.entries(options)
    .map(([v, s]) => `<option value="${v}" ${String(chosen) === v ? 'selected' : ''}>${s}</option>`)
    .join('')}</select>`;
function showLab(state) {
  const { mode, k } = state;
  const personal = mode === 'hero' || mode === 'build';
  const tabs = Object.entries(labTabs())
    .filter(([id]) => labAvailable(id))
    .map(([id, s]) => `<button data-lab-tab="${id}" aria-pressed="${mode === id}">${s}</button>`)
    .join('');
  const sorts = labSorts(mode);
  const sorter =
    Object.keys(sorts).length > 1 ? labSelect('sort', t('排序', 'Order'), sorts, state.sort) : '';
  const hint =
    mode === 'build' ? t('搜索装备或 ID', 'Find item or ID') : t('搜索海克斯或 ID', 'Find augment or ID');
  const field = sorter
    ? `<input type="search" autocomplete="off" aria-label="${hint}" placeholder="${hint}" value="${escapeText(state.q)}">`
    : '';
  const hero = personal
    ? `<label class="lab-hero">${image('c', state.hero)}<select aria-label="${t('选择英雄', 'Champion')}" data-lab-select="hero">${lab.heroes.map(([id, n]) => `<option value="${id}" ${state.hero === id ? 'selected' : ''}>${label('c', id)} · ${n}</option>`).join('')}</select></label>`
    : '';
  const inputs = `<div class="lab-controls"><div class="album-tabs">${tabs}</div><div class="lab-filters">${hero}${field}${mode === 'style' ? '' : labSelect('k', t('表现指标', 'Metric'), labMetrics(), k)}${sorter}</div></div>`;
  showGuide(
    labName(),
    [data.Year, modeName(labMode), count(labGames.length)].join(' · '),
    `<div class="lab-body"><div class="lab-info"></div><div class="lab-results"></div></div>`,
    'research',
    inputs,
  );
  if (personal) guideChampion(state.hero);
  const list = lab.entries(mode, personal ? state.hero : 0);
  if (personal && list.length >= 2) {
    const selector = guide.querySelector('.lab-filters');
    selector.insertAdjacentHTML('beforeend', `<button data-lab-vs>${t('双栏对比', 'Compare')}</button>`);
    selector.querySelector('[data-lab-vs]').onclick = () => {
      state.scroll = guide.scrollTop;
      labCompare(state, list);
    };
  }
  const results = guide.querySelector('.lab-results');
  const intro = guide.querySelector('.lab-info');
  const search = guide.querySelector('input');
  const renderRows = () => {
    const all = labRanking(list, k, state.sort),
      matched = state.q.trim() ? all.filter((r) => labSearch(r, state.q)) : all;
    const sortRank = ['up', 'down'].includes(state.sort);
    if (mode === 'style') {
      intro.innerHTML = t(
        `<strong>${fmt(lab.pickCount)} 次选择</strong>`,
        `<strong>${fmt(lab.pickCount)} picks</strong>`,
      );
      results.innerHTML =
        `<div class="lab-profile lab-profile-head"><span>${t('类型与最常选择', 'Type and top pick')}</span><span>${t('占全部选择', 'Share of picks')}</span><span>${t('出现次数', 'Frequency')}</span></div>` +
        matched.map(labProfileRow).join('');
      return;
    }
    intro.innerHTML = `<strong>${fmt(matched.length)} / ${fmt(list.length)}</strong>`;
    const max = matched.reduce((high, r) => Math.max(high, Math.abs(lab.measure(r, k).gap || 0)), 0) || 1;
    const heads = `<div class="lab-labels"><span>${labTabs()[mode]}</span><span>${t(labMetrics()[k] + '中位数', 'Median')}</span><span>${t('同英雄差值', 'vs. usual')}</span></div>`;
    results.innerHTML = matched.length
      ? heads + `<div class="lab-list"></div><button class="social-more"></button>`
      : `<p class="lab-empty">${sortRank ? t('没有符合门槛的记录。', 'No records meet this threshold.') : t('没有符合条件的记录。', 'No matching records.')}</p>`;
    if (sortRank)
      results.insertAdjacentHTML(
        'beforeend',
        `<button data-lab-all class="lab-all">${t('查看全部', 'See all')} →</button>`,
      );
    let shown = 0;
    const more = results.querySelector('.social-more');
    function append() {
      const end = Math.min(matched.length, state.limit);
      results.querySelector('.lab-list').insertAdjacentHTML(
        'beforeend',
        matched
          .slice(shown, end)
          .map((r) => labRow(r, k, max))
          .join(''),
      );
      shown = end;
      more.hidden = shown === matched.length;
      more.textContent = t('加载更多', 'Load more') + ' · ' + shown + ' / ' + fmt(matched.length);
    }
    if (more) {
      append();
      more.addEventListener('click', () => {
        state.limit += 30;
        append();
      });
    }
  };
  renderRows();
  guide.scrollTop = state.scroll;
  guide.querySelectorAll('[data-lab-select]').forEach((el) =>
    el.addEventListener('change', () => {
      const key = el.dataset.labSelect;
      state[key] = key === 'hero' ? Number(el.value) : el.value;
      if (key === 'hero') {
        state.q = '';
        state.sort = 'count';
      }
      state.limit = 30;
      state.scroll = 0;
      showLab(state);
      guide.querySelector('[data-lab-select="' + key + '"]').focus({ preventScroll: true });
    }),
  );
  if (search)
    search.addEventListener('input', () => {
      state.q = search.value;
      state.limit = 30;
      renderRows();
      guide.scrollTop = 0;
    });
  guide.querySelectorAll('[data-lab-tab]').forEach((el) =>
    el.addEventListener('click', () => {
      const next = el.dataset.labTab;
      if (next === mode) return;
      state.mode = next;
      state.sort =
        next === 'pair' && labRanking(lab.entries('pair'), state.k, 'up').length
          ? 'up'
          : Object.keys(labSorts(next)).at(-1);
      if (!state.hero) state.hero = labDefaultHero(next);
      state.limit = 30;
      state.scroll = 0;
      state.q = '';
      showLab(state);
      guide.querySelector('[data-lab-tab="' + next + '"]').focus({ preventScroll: true });
    }),
  );
  results.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-lab-all')) {
      state.sort = 'count';
      state.scroll = 0;
      showLab(state);
      return;
    }
    if (!b.dataset.labOpen) return;
    state.scroll = guide.scrollTop;
    labDetail(
      state,
      list.find((r) => r.key === b.dataset.labOpen),
    );
  });
}

function labDetail(state, r) {
  const { mode, k } = state;
  const m = lab.measure(r, k);
  const personal = mode === 'hero' || mode === 'build';
  const eligible = r.rows.filter((g) => labPerMinute(g, k) !== null && m.controls.get(g.c));
  const refSet = new Set();
  const selected = new Set(r.rows);
  for (const [id, baseline] of m.controls) {
    if (!baseline) continue;
    for (const other of r.pool.get(id)) {
      if (selected.has(other) || labPerMinute(other, k) === null) continue;
      if (r.key.startsWith('prism') && !lab.facts.get(other).complete) continue;
      refSet.add(other);
    }
  }

  const lists = { all: r.rows, used: eligible, other: labGames.filter((g) => refSet.has(g)) };
  const captions = {
    all: t('全部记录', 'All picks'),
    used: t('可比对局', 'Compared'),
    other: t('对照局', 'Reference'),
  };
  const tabs = Object.entries(lists)
    .map(
      ([id, list]) =>
        `<button data-lab-list="${id}" ${list.length ? '' : 'disabled'}>${captions[id]} · ${list.length}</button>`,
    )
    .join('');
  const selection = r.ids.length ? labImages(r) : '';
  const context = personal ? label('c', state.hero) : labTabs()[mode];
  const headline = `<div class="lab-summary">${selection}<span>${labMetrics()[k]}${t('中位数', ' median')}<b>${labNumber(m.median, k)}</b><small>${t(m.n + ' 场有效', m.n + ' valid games')}</small></span><span>${t('同英雄差值', 'vs. same champion')}<b>${labNumber(m.gap, k, true)}</b><small>${t(m.used + ' 场可比', m.used + ' compared')}</small></span></div>`;
  const matching =
    mode === 'style'
      ? group(
          r.rows.map((g) => ({ a: lab.facts.get(g).styles.get(r.key) })),
          'a',
        )
      : [];
  const patterns = matching.length
    ? `<details class="lab-help"><summary>${t(`查看本类 ${matching.length} 种海克斯 · ${r.picks} 次选择`, `See ${matching.length} augments · ${r.picks} picks`)}</summary><div class="lab-patterns">${matching.map(([id, n]) => `<button data-key="a" data-id="${id}">${image('a', id)}${label('a', id)} · ${n}</button>`).join('')}</div></details>`
    : '';
  showGuide(
    labTitle(r),
    context + ' · ' + count(r.rows.length),
    `<section class="lab-body">${headline}${patterns}<div class="album-tabs lab-groups">${tabs}</div></section><div class="highlight-list"></div><button class="social-more"></button>`,
    'research lab-detail',
    `<button class="return-link" data-lab-back>← ${labName()}</button>`,
  );
  if (personal) guideChampion(state.hero);
  guide.querySelector('[data-lab-back]').addEventListener('click', () => showLab(state));
  const view = (key) => {
    guide
      .querySelectorAll('[data-lab-list]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.labList === key)));
    guide.querySelector('.highlight-list').replaceChildren();
    fillGames(lists[key], (g) => {
      const value = labPerMinute(g, k),
        ref = m.controls.get(g.c);
      const comparison =
        ref && value !== null
          ? `<span>${t('对照', 'Baseline')} · ${count(ref.n)} <b>${labNumber(ref.mid, k)}</b></span>`
          : '';
      return `<article>${gameCard(g)}<div class="match-facts lab-facts"><span class="marked">${labMetrics()[k]} <b>${labNumber(value, k)}</b></span>${comparison}</div></article>`;
    });
  };
  view('all');
  guide
    .querySelectorAll('[data-lab-list]')
    .forEach((b) => b.addEventListener('click', () => view(b.dataset.labList)));
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-lab]');
  if (button) startLab(button.dataset.lab, button.dataset.scope, button.dataset.labId);
});
// Separate shared games so one performance cannot raise both sides of a comparison.
function labSplit(a, b) {
  const left = new Set(a.rows),
    right = new Set(b.rows);
  return [
    a.rows.filter((g) => !right.has(g)),
    b.rows.filter((g) => !left.has(g)),
    a.rows.filter((g) => right.has(g)),
  ];
}
function labSide(list, k) {
  const values = list.map((g) => labPerMinute(g, k)).filter((x) => x !== null);
  return { n: values.length, median: values.length >= 3 ? labMedian(values) : null };
}
function labCompare(state, list) {
  const rows = labRanking(list, state.k, 'count');
  const pair = [rows[0], rows[1]];
  // Prefer an alternative with multiple unique matches on both sides.
  pair[1] =
    rows.slice(1).find((r) =>
      labSplit(pair[0], r)
        .slice(0, 2)
        .every((a) => a.length >= 3),
    ) || pair[1];
  const back = `<button class="return-link" data-lab-back>← ${labTabs()[state.mode]}</button>`;
  showGuide(
    label('c', state.hero) + ' · ' + t('双栏对比', 'Head to head'),
    '',
    `<section class="lab-body"><div class="lab-vs"></div>
 <div class="album-tabs lab-groups"></div></section><div class="highlight-list"></div><button class="social-more"></button>`,
    'research lab-detail',
    back,
  );
  guideChampion(state.hero);
  guide.querySelector('[data-lab-back]').onclick = () => showLab(state);
  const panel = guide.querySelector('.lab-vs'),
    tabs = guide.querySelector('.lab-groups');
  const draw = () => {
    const samples = labSplit(...pair);
    const control = pair
      .map((r, i) => {
        const label = i ? 'B' : 'A';
        return `<label><span><b>${label}</b>${labImages(r)}</span><select data-side-pick="${i}" aria-label="${t('选择', 'Select')} ${label}">${rows.map((o) => `<option value="${o.key}" ${o === r ? 'selected' : ''} ${o === pair[1 - i] ? 'disabled' : ''}>${labTitle(o)} · ${o.rows.length}</option>`).join('')}</select><strong>${labTitle(r)}</strong></label>`;
      })
      .join('');
    const stats = Object.keys(labMetrics())
      .map((k) => {
        const cell = (list) => {
          const result = labSide(list, k);
          return `<span><b>${labNumber(result.median, k)}</b><small>${count(result.n)}</small></span>`;
        };
        return `<div class="lab-versus-row">${cell(samples[0])}<span>${labMetrics()[k]}</span>${cell(samples[1])}</div>`;
      })
      .join('');
    panel.innerHTML = `<div class="lab-choices">${control}</div>${stats}`;
    panel.querySelectorAll('select').forEach(
      (el) =>
        (el.onchange = () => {
          const i = +el.dataset.sidePick;
          pair[i] = rows.find((x) => x.key === el.value);
          draw();
          panel.querySelectorAll('select')[i].focus({ preventScroll: true });
        }),
    );
    const labels = [t('仅 A', 'A only'), t('仅 B', 'B only'), t('两者都有', 'Both')];
    tabs.innerHTML = samples
      .map(
        (xs, i) =>
          `<button data-lab-part="${i}" ${!xs.length ? 'disabled' : ''}>${labels[i]} · ${xs.length}</button>`,
      )
      .join('');
    function choose(i) {
      tabs.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
      guide.querySelector('.highlight-list').replaceChildren();
      fillGames(samples[i], (g) => factCard(g, state.k));
    }
    tabs.querySelectorAll('button').forEach((b, i) => (b.onclick = () => choose(i)));
    choose(samples.findIndex((xs) => xs.length));
  };
  draw();
}
