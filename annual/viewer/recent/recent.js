// The reader receives only a scoped batch and earlier personal bests.
// Recompute the story after mode changes so all drill-downs use the same rows.
const recentTitle = () => t('最近战报', 'Recent recap');
const recentMode = (g) => modeList.find(m => m.Key === queueOf(g).Mode);
const recentLabels = () => ({
  pentas: t('五杀次数', 'Pentakills'), damage: t('对英雄伤害', 'Champion damage'),
  kills: t('击杀', 'Kills'), assists: t('助攻', 'Assists'),
  taken: t('承受伤害', 'Damage taken'), placement: t('名次', 'Placement'),
});

function recentRecords(rows, previous) {
  const best = new Map();
  // Walk oldest to newest so equal results credit the first match to set the record.
  for (const g of rows.slice().reverse()) {
    const key = g.date.slice(0, 4) + '/' + queueOf(g).Mode;
    const baseline = previous?.[key];
    if (!baseline) continue;
    for (const metric of ['pentas', 'placement', 'damage', 'kills', 'assists', 'taken']) {
      const was = baseline[metric], now = g.s?.[metric];
      if (!Number.isFinite(was) || !Number.isFinite(now) || now <= 0) continue;
      const slot = key + '/' + metric;
      const target = best.get(slot)?.now ?? was;
      if (metric === 'placement' ? now < target : now > target) {
        best.set(slot, { g, metric, was, now });
      }
    }
  }
  const positions = new Map(rows.map((g,i) => [g,i]));
  return [...best.values()].sort((a,b) => positions.get(a.g) - positions.get(b.g));
}

function recentStreak(rows) {
  let run = 0, longest = 0;
  for (const g of rows) {
    run = g.s?.won === 1 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

function recentBlocks(rows) {
  if (rows.length <= 20) return [];
  const chronological = rows.slice().reverse();
  const size = Math.ceil(rows.length / Math.min(6, Math.ceil(rows.length / 10)));
  const blocks = [];
  for (let i = 0; i < chronological.length; i += size) {
    blocks.push(chronological.slice(i, i + size).reverse());
  }
  return blocks;
}

function recentSpan(rows) {
  const first = new Date(rows.at(-1).date + 'T12:00Z'), last = new Date(rows[0].date + 'T12:00Z');
  const dates = new Intl.DateTimeFormat(t('zh-CN','en-US'),
    {year:'numeric', month:t('long','short'), day:'numeric', timeZone:'UTC'});
  return dates.formatRange(first, last);
}

function recentResults(rows) {
  const played = withStats(rows, 'won'), w = sum(played, 'won'), l = played.length - w;
  return played.length ? t(`${w} 胜 ${l} 负`, `${w}W · ${l}L`) : '—';
}

function recentTime(rows) {
  const total = sum(rows,'seconds');
  if (!total) return '—';
  if (total < 3600) return duration(total);
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60;
  return t(`${h} 时 ${m} 分`, `${h}h ${m}m`);
}

function recentMetrics(rows, placement) {
  const single = rows.length === 1;
  const placed = rows.filter(g => g.s?.placement > 0);
  const arena = placement && placed.length > 0;
  const stats = single ? [
    [outcome(rows[0]) || '—', t('结果','Result')],
    [kda(rows),'KDA'],
    [fmt(rows[0].s?.damage ?? '—'),t('伤害','Damage')],
    [recentTime(rows),t('时长','Duration')],
    [fmt(rows[0].s?.assists ?? '—'),t('助攻','Assists')],
    [fmt(rows[0].s?.kills ?? '—'),t('击杀','Kills')],
  ] : [
    [fmt(rows.length),t('对局场次','Matches')],
    arena ? [(sum(placed,'placement')/placed.length).toFixed(1),t('平均名次','Avg. place')] : [rate(rows),t('胜率','Win rate')],
    [kda(rows),'KDA'],
    [recentTime(rows),t('游戏时间','Play time')],
    [fmt(group(rows,'c').length),t('英雄','Champions')],
    arena ? [fmt(placed.filter(g=>g.s.placement===1).length),t('夺冠','First places')] :
      [withStats(rows,'won').length ? fmt(sum(rows,'won')) : '—',t('胜场','Wins')],
  ];
  return stats;
}

function recentStory() {
  const records = recentRecords(games, data.Recent.Previous);
  const penta = games.find(g => g.s?.pentas > 0);
  const streak = recentStreak(games);
  const featured = penta || records[0]?.g || bestFinish || (onAbyss && record('damage')) ||
    (view.Key === 'ranked' && games.find(g=>g.s?.won === 1)) || coreGames[0] || lastGame;
  const champion = label('c',featured.c);
  const picks = games.filter(g=>g.c===featured.c);
  const name = escapeText(modeName(recentMode(featured)));
  const single = games.length === 1;
  const metrics = recentMetrics(games, view.Key === 'arena');
  let title = champion, accent, line;
  const beat = records.find(r => r.g === featured);
  if (penta) {
    accent = t('拿下五杀','Pentakill!');
    line = [name,score(featured),outcome(featured)].filter(Boolean).join(' · ');
  } else if (beat) {
    accent = t('刷新年度纪录','New personal best');
    const stat = recentLabels()[beat.metric];
    line = `${name} · ${stat} ${fmt(beat.was)} → ${fmt(beat.now)}`;
  } else if (single) {
    accent = outcome(featured) || name;
    line = [outcome(featured) && name, score(featured) || recentSpan(games)].filter(Boolean).join(' · ');
  } else if (bestFinish) {
    accent = t(`最高第 ${bestFinish.s.placement} 名`, `Best finish · ${ordinal(bestFinish.s.placement)}`);
    line = t(`共 ${arenaFinishes.length} 场有名次，${metrics[5][0]} 次夺冠。`,
      `First place in ${metrics[5][0]} of ${count(arenaFinishes.length)} with placements.`);
  } else if (combined) {
    title = t(`${games.length} 场对局`, count(games.length));
    accent = t(`横跨 ${modeList.length} 种模式`, `${modeList.length} modes`);
    line = t(`${champion} 出战 ${picks.length} 场。最近一场是${escapeText(modeName(recentMode(lastGame)))}。`,
      `You played ${champion} in ${count(picks.length)}. Your latest game was ${escapeText(modeName(recentMode(lastGame)))}.`);
  } else if (view.Key === 'normal') {
    accent = t(`共尝试 ${ranks.c.length} 位英雄`, ranks.c.length === 1 ? 'One champion' : `${ranks.c.length} champions`);
    line = t(`你用${champion}打了 ${picks.length} 场。`, `You picked ${champion} for ${count(picks.length)}.`);
  } else if (onAbyss && featured.s?.damage > 0) {
    accent = t(`${fmt(featured.s.damage)} 伤害`,`${fmt(featured.s.damage)} damage`);
    line = t(`本次单场伤害最高 · ${name}`,`Your highest damage in a single ${name} game this recap.`);
  } else if (streak >= 2) {
    accent = t(`最长 ${streak} 连胜`, `${streak} wins in a row`);
    line = [name, recentResults(games), count(games.length)].join(' · ');
  } else {
    accent = picks.length > 1 ? t(`出战 ${picks.length} 场`,count(picks.length)) : outcome(featured) || name;
    line = [accent !== name && name, picks.length > 1 ? recentResults(picks) : score(featured),
      kda(picks) !== '—' && kda(picks) + ' KDA'].filter(Boolean).join(' · ') || recentSpan([featured]);
  }
  return {featured, title, accent, line, metrics, records, blocks:recentBlocks(games), single};
}

// Only these public facts are drawn on the PNG. Neither the date range nor
// player identifiers, region, inventory or individual match times are included.
let recentView, recentSharedRecord;
function recentPosterFacts() {
  const {metrics, featured} = recentView;
  const beat = recentSharedRecord;
  const g = beat?.g || featured;
  const mode = beat ? modeName(recentMode(g)) : modeName();
  const name = data.Catalog['c'+g.c]?.[t(1,0)]?.trim() || 'LOLReport';
  const tags = beat ? `${recentLabels()[beat.metric]}    ${fmt(beat.was)} → ${fmt(beat.now)}` :
    [count(games.length), recentResults(games), mode].join('   ·   ');
  return {year:recentTitle(), mode, name, tags, stats:beat?recentMetrics([g],false):metrics, champion:g.c};
}

function recentBadges(records) {
  if (!records.length) return '';
  const row = ({g,metric,was,now},index) => {
    const placement = metric === 'placement';
    const delta = Math.abs(now-was);
    const change = placement ? t(`上升 ${delta} 名`,`Up ${delta}`) : `+${fmt(delta)}`;
    return `<article class="recent-beat">
      <button data-recent-game="${games.indexOf(g)}">
        ${image('c',g.c)}
        <span>${label('c',g.c)}<small>${g.date.slice(0,4)} · ${escapeText(modeName(recentMode(g)))}</small></span>
        <span>${recentLabels()[metric]}<small>${fmt(was)} → <b>${fmt(now)}</b></small></span>
        <strong>${change}</strong>${nextArrow}
      </button>
      <button data-poster="hero" data-share-beat="${index}" title="${t('分享纪录','Share record')}" aria-label="${t('分享纪录','Share record')}">${icon('poster')}</button>
    </article>`;
  };
  return `<section class="recent-bests">
    <h2>${icon('blades')}${t('打破年度纪录','New personal bests')}<small>${records.length}</small></h2>
    ${records.slice(0,3).map(row).join('')}
    ${records.length>3?`<details><summary>${t('更多纪录','More records')} · ${records.length-3}</summary>${records.slice(3).map((r,i)=>row(r,i+3)).join('')}</details>`:''}
  </section>`;
}

function recentTrend(blocks) {
  if (games.length === 1) return '';
  const units = blocks.length ? blocks : games.slice().reverse().map(g=>[g]);
  const unknown = games.length-known.length;
  const line = [known.length && recentResults(games), unknown && t(`${unknown} 场结果未知`,`${unknown} unknown`)].filter(Boolean).join(' · ');
  const tiles = units.map((rows,i) => {
    const g = rows[0], wins = sum(rows,'won'), knownCount = withStats(rows,'won').length;
    const hint = blocks.length ? recentSpan(rows)+' · '+count(rows.length)+' · '+recentResults(rows) :
      `${label('c',g.c)} · ${outcome(g)||t('未知','Unknown')} · ${g.date} · ${clock(g)}`;
    if (blocks.length) {
      return `<button data-recent-block="${i}" title="${hint}">
        <b>${rate(rows)}</b>
        <span class="recent-stack"><i style="width:${wins*100/rows.length}%"></i><i style="width:${(knownCount-wins)*100/rows.length}%"></i></span>
        <small>${recentSpan(rows)}</small>
        <span>${count(rows.length)} · ${recentResults(rows)}</span>
      </button>`;
    }
    const result = g.s?.won;
    const token = g.s?.placement ? '#'+g.s.placement : result===1?t('胜','W'):result===0?t('负','L'):'–';
    return `<button data-recent-game="${games.length-i-1}" data-result="${result??-1}" title="${hint}" aria-label="${hint}">
      ${image('c',g.c)}<b>${token}</b>
    </button>`;
  });
  return `<section class="recent-trend"><h2>${blocks.length?t('分段表现','Performance over time'):t('对局走势','Match results')}<small>${line}</small></h2>
    <div class="${blocks.length?'recent-blocks':'recent-sequence'}">${tiles.join('')}</div>
    <div class="recent-axis"><span>${t('最早','Earliest')}</span><span>${t('最近','Latest')}</span></div>
  </section>`;
}

function recentBreakdown() {
  if (games.length < 6 && !combined) return '';
  const modes = combined ? `<section><h2>${t('模式分布','Modes played')}</h2>${modeButtons(modeRows().slice(1))}</section>` : '';
  const heroes = ranks.c.slice(0,4).map(([id,n]) => {
    const rows = games.filter(g=>g.c===id);
    return `<button data-key="c" data-id="${id}">${image('c',id)}<span>${label('c',id)}<small>${count(n)}</small></span>
      <b>${rate(rows)}</b><small>${kda(rows)} KDA</small>${nextArrow}</button>`;
  }).join('');
  const picks = `<section><h2>${t('常用英雄','Top picks')}</h2><div class="recent-list">${heroes}</div></section>`;
  if (combined) return `<div class="recent-grid">${modes}${picks}</div>`;
  const highs = ['kills','assists','damage','taken'].map(metric=>{
    const g = record(metric);
    return !g || g.s[metric]<=0 ? '' : `<button data-recent-game="${games.indexOf(g)}">
      ${image('c',g.c)}<span>${recentLabels()[metric]}<small>${label('c',g.c)}</small></span>
      <b>${fmt(g.s[metric])}</b>${nextArrow}</button>`;
  }).join('');
  return `<div class="recent-grid">${picks}${highs?`<section><h2>${t('单场高光','Match highlights')}</h2><div class="recent-list">${highs}</div></section>`:''}</div>`;
}

function recentSpecial() {
  if (view.Key==='mayhem' && ranks.a.length) {
    return `<section><h2>${t('常用强化符文','Top augments')}</h2><div class="recent-augments">${ranks.a.slice(0,6).map(([id,n])=>`<button data-key="a" data-id="${id}">${image('a',id)}${label('a',id)}<b>× ${n}</b></button>`).join('')}</div></section>`;
  }
  if (view.Key==='arena' && arenaFinishes.length) {
    return `<section class="recent-wins"><h2>${t('竞技场名次','Arena finishes')}</h2><p>${t('夺冠','First places')} <b>${arenaFinishes.filter(g=>g.s.placement===1).length}</b> · ${t('最佳名次','Best placement')} <b>${outcome(bestFinish)}</b></p></section>`;
  }
  if (view.Key==='ranked' && games.length>1) {
    const streak = recentStreak(games);
    const scored = withStats(games,'kills','deaths','assists');
    if (!known.length && !scored.length) return '';
    const positive = scored.filter(g=>kdaRatio([g])>1);
    return `<section class="recent-wins"><h2>${t('排位表现','Ranked form')}</h2><p>${known.length?t('最长连胜','Longest win streak')+' <b>'+streak+'</b>':''}
      ${scored.length?`${known.length?' · ':''}${t('KDA 高于 1','KDA above 1')} <b>${positive.length} / ${scored.length}</b>`:''}</p></section>`;
  }
  return '';
}

function renderRecent(animate) {
  recentView = recentStory();
  recentSharedRecord = null;
  const {featured:g, title, accent, line, metrics, records, blocks, single} = recentView;
  const cue = g.s?.pentas > 0 ? 'spell' : records.length ? 'dance' : 'idle';
  document.title = recentTitle() + ' · LOLReport';
  document.body.classList.add('recent-page');
  $('#nav').setAttribute('aria-label',recentTitle());
  $('#nav').innerHTML = `<button data-page="overview" aria-current="page">${recentTitle()}</button><button data-recent-all>${t('对局明细','Match history')}</button>`;
  const scope = data.Recent.Scan ? t('本次新增','Latest update') : t('最近对局','Latest games');
  const facts = metrics.slice(0,4).map(([value,label])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  const scopeLine = `${scope} · ${escapeText(modeName())}`;
  const crossYear = firstGame.date.slice(0,4) !== lastGame.date.slice(0,4);
  const champion = label('c',g.c);
  const links = `<button class="recent-primary" data-recent-game="${games.indexOf(g)}">${t('查看这场比赛','View match')}${nextArrow}</button>
    <button class="recent-share" data-poster="hero">${icon('poster')}${t('分享战报','Share recap')}</button>`;
  main.innerHTML = `<section class="year-cover recent-cover" ${coverImage(coverArt(g.c))} data-cue="${cue}">
    <div class="year-wrap">
      <div class="year-stage recent-hero" data-world="${view.Key}">
        <div class="year-backdrop" aria-hidden="true"><div class="lobby-horizon"></div>${modeScenery(view.Key)}<div class="lobby-dust"></div></div>
        <div class="recent-copy">
          <div class="year-kicker">${scopeLine}</div>
          <h1>${title}<span>${accent}</span></h1>
          <p>${line}</p>
          <div class="recent-actions">${links}</div>
        </div>
        <div class="recent-subject">${champion}${cue==='spell' && data.IdleLibrary ? replayCastButton() : ''}</div>
      </div>
      <div class="recent-summary">
        <dl class="recent-numbers">${facts}</dl>
        <div class="recent-period">${icon('calendar')}<span>${recentSpan(games)}</span></div>
      </div>
    </div>
  </section>
  <div class="year-wrap recent-body">
    ${recentBadges(records)}
    ${recentTrend(blocks)}
    ${recentSpecial()}
    ${recentBreakdown()}
    <section class="recent-matches">
      <h2>${single?t('对局详情','Match details'):t('最近对局','Latest matches')}
        ${games.length>5?`<button data-recent-all>${t('查看全部','View all')} · ${count(games.length)}${nextArrow}</button>`:''}
      </h2>
      <div class="recent-list">${games.slice(0,5).map((row,i)=>`<button data-recent-game="${i}">
        ${image('c',row.c)}<span>${label('c',row.c)}<small>${crossYear ? recentSpan([row]) : date(row.date)} · ${clock(row)}</small></span>
        <small class="recent-queue">${escapeText(modeName(recentMode(row)))}</small>
        <b>${score(row)||'—'}</b><strong data-result="${row.s?.won??-1}">${outcome(row)||'—'}</strong>${nextArrow}
      </button>`).join('')}</div>
    </section>
  </div>`;
  mountLobbyHorizon();
  $('#foot').textContent = [recentTitle(),modeName(),count(games.length)].join(' · ');
  if (animate) revealMotion(main);
}

if (data.Recent) document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.poster) recentSharedRecord = recentView.records[Number(d.shareBeat)] || null;
  if (d.recentAll !== undefined) detail('history',null,games,recentTitle());
  if (d.recentBlock !== undefined) {
    const block = recentView.blocks[Number(d.recentBlock)];
    if (block) detail('history',null,block,recentSpan(block));
  }
  if (d.recentGame !== undefined) {
    const row = games[Number(d.recentGame)];
    if (row) detail('history',null,[row],label('c',row.c)+' · '+escapeText(modeName(recentMode(row))));
  }
}, true);
