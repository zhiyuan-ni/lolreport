const comparisonEmpty = () => `<div class="compare-empty">${t('所选时段没有对局', 'No matches in this period')}</div>`;
const comparisonSelect = (key, label, pairs, selected) =>
  `<label class="analysis-field"><select data-compare-field="${key}" aria-label="${label}">
    ${pairs.map(([value, name]) =>
      `<option value="${value}" ${selected === value ? 'selected' : ''}>${escapeText(name)}</option>`).join('')}
  </select>${glyph('M6 9l6 6 6-6')}</label>`;

const comparisonButton = (row, kind, key, title, content) =>
  `<button data-compare-row="${kind}" data-ref="${key}" data-which="${row.year}"
     title="${row.year} · ${title} · ${t('查看对局', 'View matches')}">${content}</button>`;

function comparisonBanner(state, row, side, live) {
  const favorites = comparisonFavorites(row);
  const id = favorites[0];
  const art = data.ChampionArt?.[id];
  const scene = comparison?.Art?.[art];
  const backdrop = !art ? '' : scene
    ? `data-art="${art}" style="--scene:url('data:image/webp;base64,${scene}');--crop:${imageFocus(art)}%"` : coverImage(art);
  const other = state.years[1 - side];
  const choices = comparisonYears.filter((y) => y !== other);
  const selector = choices.length === 1 ? `<b>${row.year}</b>` :
    comparisonSelect('year' + side, side ? t('较晚年份', 'Later year') : t('较早年份', 'Earlier year'),
      choices.map((y) => [y, y]), row.year);
  const leader = favorites.length === 1 ? memoirName(id) : t(`${favorites.length} 位并列`, `${favorites.length} tied`);
  const feature = id ? `<span class="compare-favorite">${image('c', id)}
    <span><small>${t('最常用英雄', 'Most played')}</small><b>${leader} · ${count(row.Champions[id].Matches)}</b></span></span>` : '';
  const pick = id && data.IdleLibrary && !live ?
    `<button class="compare-pick" data-compare-focus="${side}" title="${t('切换 3D 英雄', 'Switch 3D champion')}">${feature}${cubeMark}</button>` : feature;
  const rate = comparisonRate(row);
  return `<article class="compare-year${live ? ' compare-lead' : ''}" ${backdrop}>
    <div class="compare-art" aria-hidden="true">${live && id ? '<div class="compare-actor"></div>' : ''}</div>
    <div class="compare-copy"><div class="compare-number">${selector}</div>
      <div class="compare-counts">${row.Matches
        ? comparisonButton(row, 'metric', 'matches', matchesLabel(), count(row.Matches))
        : t('暂无对局', 'No matches')}
      ${rate != null ? comparisonButton(row, 'metric', 'won', winLabel(), `<span>${winLabel()} </span>${analysisFormat('won', rate)}`) : ''}</div>
      ${pick}
      <button class="compare-open" data-compare-open="${row.year}">${t('打开年报', 'Open year')} ${nextArrow}</button>
    </div></article>`;
}

function comparisonFormat(key, value, delta = false) {
  if (value == null) return '—';
  if (key === 'hours') {
    const minutes = value !== 0 && Math.abs(value) < .05;
    const n = minutes ? Math.round(value * 60) : Math.round(value * 10) / 10;
    if (minutes && !n) return (value < 0 ? '−' : '') + '&lt;1' + t(' 分钟', ' min');
    return (delta && n > 0 ? '+' : '') + fmt(n) + (minutes ? t(' 分钟', ' min') : t(' 小时', ' h'));
  }
  return analysisFormat(key === 'together' ? 'won' : key, value, delta);
}

const comparisonHead = (pair, title, change = t('变化', 'Change')) =>
  `<div class="compare-row compare-labels"><span>${title}</span>${pair.map((row) =>
    `<span>${row.year}</span>`).join('')}<span>${change}</span></div>`;

const comparisonMetrics = () => ({
  matches: matchesLabel(), days: t('活跃天数', 'Active days'), hours: t('游戏时长', 'Hours'),
  variety: analysisLabel('variety'), won: winLabel(), placement: t('平均名次', 'Avg. place'), kda: 'KDA',
  ...labMetrics(), kills: t('分均击杀', 'Kills/min'), together: t('同行占比', 'With friends'),
});

function comparisonMetricRow(pair, key, details = false) {
  const label = comparisonMetrics()[key];
  const values = pair.map((row) => comparisonValue(row, key));
  if (values.every((n) => n == null)) return '';
  const delta = comparisonDelta(...values);
  const cells = pair.map((row, i) => {
    if (values[i] == null) return '<span>—</span>';
    let sample = '';
    if (key === 'together') sample = fmt(row.Together) + ' / ' + fmt(row.Covered);
    else if (details) sample = count(key === 'won' ? row.Known : row.Metrics[key].Count);
    const value = `<b>${comparisonFormat(key, values[i])}</b>${sample ? `<small>${sample}</small>` : ''}`;
    return key === 'together' && !row.Together ? `<span>${value}</span>` :
      comparisonButton(row, 'metric', key, label, value);
  });
  return `<div class="compare-row"><b>${label}</b>${cells.join('')}
    <strong class="${details || key === 'won' ? analysisDirection(key, delta) : ''}">${comparisonFormat(key, delta, true)}</strong></div>`;
}

function comparisonSummary(state, pair) {
  const peak = Math.max(1, ...pair.flatMap((r) => r.Months));
  const columns = months().map((name, i) => {
    const first = pair[0].Months[i], last = pair[1].Months[i];
    const label = [name, ...pair.map((r) => r.year + ' · ' + count(r.Months[i]))].join(' / ');
    return `<button data-compare-month="${i + 1}" aria-pressed="${state.period === i + 1}"
      title="${label}" aria-label="${label}" ${first + last ? '' : 'disabled'}
      class="${inComparisonPeriod(i + 1, state.period) ? '' : 'muted'}">
      <span>${[first, last].map((n) => `<i style="height:${n * 100 / peak}%">${n ? `<b>${fmt(n)}</b>` : ''}</i>`).join('')}</span>
      <small>${name}</small></button>`;
  }).join('');
  return `<div class="compare-summary">
    <section><div class="compare-subhead"><h2>${t('每月对局', 'Matches by month')}</h2>
      <div class="compare-key">${pair.map((r) => `<span>${r.year}</span>`).join('')}</div></div>
      <div class="compare-chart${peak >= 100 ? ' dense' : ''}">${columns}</div></section>
    <section>${comparisonHead(pair, t('年度数据', 'Highlights'))}
      ${['matches', 'won', 'days', 'hours', 'variety'].map((key) => comparisonMetricRow(pair, key)).join('') || comparisonEmpty()}
    </section></div>${comparisonArchive(state, pair)}`;
}

// Keep long histories visible without replacing the detailed two-year view.
function comparisonArchive(state, pair) {
  if (comparisonYears.length <= 2) return '';
  const rows = comparisonYears.map((year) => pair.find((r) => r.year === year) ||
    comparisonTotals(year, state.mode, state.period));
  const peak = Math.max(1, ...rows.map((r) => r.Matches));
  return `<section class="compare-archive">
    <h2>${t('历年轨迹', 'All years')}</h2>
    <div class="compare-strip"><span>${t('年份', 'Year')}</span><span>${t('最常用英雄', 'Most played')}</span>
      <span>${matchesLabel()}</span><span>${winLabel()}</span><span>${t('活跃天数', 'Active days')}</span><span></span></div>
    ${rows.map((row) => {
      const ids = comparisonFavorites(row);
      const hero = ids.length === 1 ? image('c', ids[0]) + memoirName(ids[0]) :
        ids.length ? t(`${ids.length} 位并列`, `${ids.length} tied`) : '—';
      const side = state.years.indexOf(row.year);
      return `<button class="compare-strip" data-compare-open="${row.year}" data-side="${side}"
        title="${t('打开年报', 'Open year')} · ${row.year}">
        <b>${row.year}</b><span>${hero}</span>
        <span><i style="--share:${row.Matches * 100 / peak}%"></i>${row.Matches ? fmt(row.Matches) : '—'}</span>
        <span>${comparisonFormat('won', comparisonRate(row))}</span>
        <span>${row.Days ? fmt(row.Days) : '—'}</span>${nextArrow}</button>`;
    }).join('')}</section>`;
}

function comparisonPerformance(pair) {
  const rows = ['won', 'placement', 'kda', 'damage', 'taken', 'gold', 'assists', 'kills']
    .map((key) => comparisonMetricRow(pair, key, true)).join('');
  return rows ? comparisonHead(pair, t('战绩指标', 'Performance')) + rows :
    `<div class="compare-empty">${t('暂无战绩指标', 'No performance data')}</div>`;
}

function comparisonFriend(id) {
  const names = comparison.Friends;
  const name = names[id]?.trim();
  if (hiddenNames || !name) return t('好友 ', 'Friend ') + pad(id + 1);
  const duplicate = names.some((other, i) => i !== id && other.trim() === name);
  return escapeText(name) + (duplicate ? ' · ' + pad(id + 1) : '');
}

function comparisonPeople(state, pair, friends) {
  const kind = friends ? 'friend' : 'hero', key = friends ? 'Partners' : 'Champions';
  const sections = [['all', t('全部', 'All')], ['both', t('两年都有', 'Both years')],
    ['earlier', t('仅 ', 'Only ') + pair[0].year], ['later', t('仅 ', 'Only ') + pair[1].year]];
  const rows = comparisonRoster(pair, key, state.group);
  const controls = comparisonSelect('group', t('出场年份', 'Years played'), sections, state.group);
  const title = friends ? t('同行好友', 'Allied friends') : t('出场英雄', 'Champions played');
  return `<div class="compare-subhead"><h2>${title} · ${fmt(rows.length)}</h2>
    <div>${friends ? privacyControl() : ''}${controls}</div></div>
    ${comparisonHead(pair, friends ? t('好友', 'Friend') : t('英雄', 'Champion'), friends ? t('变化', 'Change') : t('场次变化', 'Match change'))}
    ${friends ? comparisonMetricRow(pair, 'together') : ''}
    ${rows.map((id) => {
      const label = friends ? comparisonFriend(id) : memoirName(id);
      const values = pair.map((r) => r[key][id]);
      const cells = pair.map((row, i) => {
        const sample = values[i];
        if (!sample) return '<span>—</span>';
        const rate = comparisonRate(sample);
        return comparisonButton(row, kind, id, label, `<b>${count(sample.Matches)}</b>
          <small>${rate == null ? '—' : winLabel() + ' ' + analysisFormat('won', rate)}</small>`);
      });
      const delta = comparisonDelta(...values.map((v) => v?.Matches));
      return `<div class="compare-row"><b>${friends ? '' : image('c', id)}${label}</b>${cells.join('')}
        <strong>${comparisonFormat('matches', delta, true)}</strong></div>`;
    }).join('') || `<div class="compare-empty">${t('没有符合条件的记录', 'No matching records')}</div>`}`;
}

function comparisonHabits(state, pair) {
  function section(key, title, kind, names) {
    const groups = names.map(([id, label]) => {
      const values = pair.map((r) => r[key][id] || 0);
      if (!values.some(Boolean)) return '';
      const ratios = pair.map((r, i) => r.Matches ? values[i] * 100 / r.Matches : null);
      const cells = pair.map((row, i) => {
        if (ratios[i] == null) return '<span>—</span>';
        const body = `<b>${count(values[i])} <small>${analysisFormat('won', ratios[i])}</small></b>
          <i class="compare-fill" style="--share:${ratios[i]}%"></i>`;
        return values[i] ? comparisonButton(row, kind, id, label, body) : `<span>${body}</span>`;
      });
      return `<div class="compare-row"><b>${label}</b>${cells.join('')}
        <strong>${comparisonFormat('won', comparisonDelta(...ratios), true)}</strong></div>`;
    }).join('');
    return groups ? `<section>${comparisonHead(pair, title, t('占比变化', 'Share change'))}${groups}</section>` : '';
  }
  const timeLabels = (weekly) => analysisPeriods([], 'matches', weekly).map(({ label }, i) => [i, label]);
  const modes = comparisonModes(state.years).map((id) => [id, comparisonMode(id)]);
  const content = [
    state.mode === 'all' && modes.length > 1 ? section('Modes', t('模式', 'Mode'), 'mode', modes) : '',
    section('Hours', t('时段', 'Time of day'), 'hour', timeLabels(false)),
    section('Weekdays', t('星期', 'Day of week'), 'weekday', timeLabels(true)),
  ].join('');
  return content || comparisonEmpty();
}
