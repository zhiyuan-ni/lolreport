'use strict';
// A separate short-lived session protects the local API, including model requests.
const key = location.hash.slice(1) || sessionStorage.getItem('center');
if (location.hash) {
  try {
    sessionStorage.setItem('center', key);
    history.replaceState(null, '', location.pathname);
  } catch {}
}
const $ = selector => document.querySelector(selector);
const request = (path, fields = {}, signal) => fetch('/' + path, {
  method: 'POST', signal, cache: 'no-store', credentials: 'omit',
  headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
  body: JSON.stringify(fields),
});
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
let lang = 'en', useStage = true, state, selected, year, featured, section = 'home', pending = false;
const t = (zh, en) => lang === 'zh' ? zh : en;
const nameOf = item => esc(item.Names[lang === 'zh' ? 1 : 0] || item.Names[0]);
const format = n => n.toLocaleString('en-US');
const count = n => t(format(n) + ' 场', format(n) + (n === 1 ? ' game' : ' games'));
const rate = y => y.Known ? (y.Wins * 100 / y.Known).toFixed(1) + '%' : '—';
const shortDate = value => new Date(value + 'T12:00Z').toLocaleDateString(t('zh-CN','en-GB'),
  { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
const profile = () => state.Profiles.find(p => p.ID === selected);
const activeYear = () => profile()?.Years.find(y => y.Year === year);
const connected = () => state.Profiles.find(p => p.Connected);
const paths = {
  home: 'M3 9l9-7 9 7v11H3z M9 20v-7h6v7',
  builder: 'M4 20l5-1 12-12-4-4L5 15z M14 6l4 4 M3 6h6M6 3v6 M16 18h5m-2.5-2.5v5',
  years: 'M4 5h16v16H4z M4 10h16 M8 3v4m8-4v4 M8 14h2m4 0h2m-8 3h2',
  profiles: 'M16 21v-2a5 5 0 00-5-5H8a5 5 0 00-5 5v2 M13 7a3.5 3.5 0 11-7 0 3.5 3.5 0 017 0 M16 4a3.5 3.5 0 010 7m1 4q4 1 4 6',
  data: 'M3 6a9 3.5 0 1 0 18 0 9 3.5 0 1 0-18 0v12a9 3.5 0 0 0 18 0V6M3 12c0 4.7 18 4.7 18 0',
  folder: 'M2 6a2 2 0 0 1 2-2h6l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z M2 10h20',
  save: 'M12 3v12m-5-5 5 5 5-5 M4 15v5h16v-5',
  upload: 'M12 16V3m-5 5 5-5 5 5 M4 15v5h16v-5',
  disk: 'M3 13l3-9h12l3 9v6H3z M3 13h18 M15 16h.1m3 0h.1',
  bin: 'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7m4-7v7',
  box: 'M3 4h18v5H3z M5 9v11h14V9 M10 13h4',
  settings: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 11-4 0 2 2 0 014 0m6 6a2 2 0 11-4 0 2 2 0 014 0m-6 6a2 2 0 11-4 0 2 2 0 014 0',
  forward: 'M4 12h16m-6-6 6 6-6 6',
  right: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  update: 'M20 5v6h-6 M4 19v-6h6 M20 11a8 8 0 00-14-4M4 13a8 8 0 0014 4',
  profile: 'M16 8a4 4 0 11-8 0 4 4 0 018 0M4 21a8 7 0 0116 0',
  close: 'M5 5l14 14m0-14L5 19',
  client: 'M4 4h16a2 2 0 012 2v9a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2z M12 17v4 M8 21h8',
  shield: 'M3 5l9-3 9 3v6q0 6-9 11Q3 17 3 11z M12 7l3 5-3 4-3-4z',
  swords: 'M3 3l4 1 13 16m-6-2 4-4M3 3l1 5 6 5 M4 20l5-6 M6 14l4 4 M14 9l3-5 4-1-1 5-4 4',
  book: 'M12 7q-4-4-10-2v14q6-2 10 2 4-4 10-2V5q-6-2-10 2v14',
  cube: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10',
  check: 'M4 12l5 5L20 6',
  history: 'M3 10a9 9 0 11.6 6 M3 4v6h6 M12 7v6l3 2',
};
const icon = key => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
const dot = live => `<i class="dot${live ? ' on' : ''}"></i>`;
const titles = () => ({ home:t('报告中心','Report center'), years:t('历年报告','Year archive'), builder:t('定制报告','Build report'), profiles:t('我的档案','Profiles'), data:t('数据管理','Manage data') });
const label = p => [p.Region || t('档案','Profile'), '#' + p.ID.slice(0,6)].join(' · ');
const connection = () => state.Offline ? t('离线模式','Offline mode') : connected() ? t('客户端已连接','League connected') : state.Detection==='manual'?t('手动检测','Manual check'):t('客户端未连接','League offline');
const reload = () => `<button class="icon" data-action="refresh" title="${t('重新检测','Check again')}" aria-label="${t('重新检测','Check again')}">${icon('update')}</button>`;

function shell() {
  const p = profile();
  document.documentElement.lang = t('zh-CN','en');
  document.title = titles()[section] + ' · LOLReport';
  $('#rail').innerHTML = `<button class="wordmark" data-section="home"><img src="/poro.webp" alt=""><span>LOLReport</span></button>
    <nav>${Object.entries(titles()).map(([k,title]) => `<button data-section="${k}" ${k === section ? 'aria-current="page"' : ''}>
      ${icon(k)}${title}</button>`).join('')}</nav>
    <div class="rail-end">
      <div class="connection">${dot(connected())}<span>${connection()}</span>${reload()}</div>
      <button data-options aria-keyshortcuts="Control+," title="Ctrl + ,">${icon('settings')}${t('设置','Settings')}<small>v${esc(state.Version)}</small></button>
    </div>`;
  $('header').innerHTML = `<h1>${titles()[section]}</h1>
    <div class="tools">${section === 'home' && p?.Years.length > 1 ?
      `<label class="period">${icon('years')}<select aria-label="${t('年份','Year')}" id="year">
      ${p.Years.map(y=>`<option ${year===y.Year?'selected':''}>${y.Year}</option>`).join('')}</select>${icon('down')}</label>` : ''}
      <button class="identity" data-section="profiles"><span class="avatar">${icon('profile')}${dot(p?.Connected)}</span>
        ${p ? label(p) : t('选择档案','Select profile')}${icon('right')}</button>
      <button class="icon mobile" data-options aria-label="${t('设置','Settings')}">${icon('settings')}</button>
    </div>`;
}

function accountList() {
  if (!state.Profiles.length) return welcome();
  return `${lobbyGuide()}<div class="subhead"><h2>${t('本地档案','Local profiles')}</h2><button class="text" data-action="refresh">${icon('update')}${t('重新检测','Check again')}</button></div>
    <div class="accounts">${state.Profiles.map(p => {
      const n = p.Years.reduce((sum,y)=>sum+y.Matches,0);
      const note = p.Unavailable ? t('暂时无法读取','Archive unavailable') : p.Years.length ?
        [p.Years.map(y=>y.Year).join(' / '),count(n)].join('　·　') : t('还没有战绩','No matches yet');
      return `<button data-profile="${p.ID}" ${p.Unavailable ? 'disabled' : ''} aria-pressed="${selected===p.ID}">
        ${p.Years.length ? `<img src="/portrait/${p.Years[0].Heroes[0].ID}" alt="">` : icon('profile')}
        <span><b>${label(p)}</b><small>${note}</small></span>
        ${p.Connected ? `<em>${dot(true)}${t('当前登录','Signed in')}</em>` : ''}
        ${icon('right')}</button>`;
    }).join('')}</div>`;
}

function updateButton(p) {
  if (p?.Connected) return `<button class="secondary" data-action="scan">${icon('update')}${t('更新战绩','Update matches')}</button>`;
  if (connected()) return `<button class="secondary" data-section="profiles">${icon('profiles')}${t('切换档案','Switch profile')}</button>`;
  return `<button class="secondary" data-action="refresh">${icon('update')}${state.Offline ? t('刷新档案','Refresh library') : t('检测客户端','Check League')}</button>`;
}

function archive(p) {
  if (!p) return accountList();
  if (!p.Years.length) return welcome();
  return `${lobbyGuide()}<div class="subhead"><h2>${label(p)}</h2>${updateButton(p)}</div><div class="covers">
    ${p.Years.map(y => `<article class="cover" style="--art:url(/art/${y.Heroes[0].ID})">
      <div class="eyebrow">${nameOf(y.Heroes[0])}</div>
      <h2>${y.Year}</h2><p>${count(y.Matches)}　·　${t('胜率','Win rate')} ${rate(y)}</p>
      <div class="actions"><button class="primary" data-action="open" data-year="${y.Year}">${t('进入报告','Open report')}${icon('forward')}</button>
      <button class="text" data-section="builder" data-year="${y.Year}">${icon('builder')}${t('定制','Build')}</button>
      <button class="text" data-show="${y.Year}">${t('预览','Preview')}</button></div></article>`).join('')}</div>`;
}

function modePanel(y) {
  const colors = ['#e7c287','#64c6de','#8f9dee','#74bd9e','#d78c89','#86a7cd','#9b8cbf','#cc9465','#72aab2','#bd9ca9','#8193a6'];
  const segment = (m,i) => `<i style="--color:${colors[i%colors.length]};flex:${m.Matches}" title="${nameOf(m)} · ${count(m.Matches)}"></i>`;
  return `<section class="panel modes"><div class="panel-title">${icon('swords')}<h2>${t('模式分布','Game modes')}</h2>
      <small>${t(y.Modes.length+' 种模式',y.Modes.length+(y.Modes.length===1?' mode':' modes'))}</small></div>
    <div class="segments">${y.Modes.map(segment).join('')}</div>
    <div class="mode-list">${y.Modes.map((m,i)=>{
      const pct=m.Matches*100/y.Matches;
      return `<div><i style="--color:${colors[i%colors.length]}"></i>${nameOf(m)}<b>${count(m.Matches)}</b>
        <span>${pct<.1?'&lt;0.1':pct>99.9&&pct<100?'&gt;99.9':pct.toFixed(1)}%</span></div>`;
    }).join('')}</div></section>`;
}
function heroPanel(y) {
  return `<section class="panel picks"><div class="panel-title">${icon('shield')}<h2>${t('年度英雄','Top champions')}</h2>
      <small>${t('共 '+y.Champions+' 位',y.Champions+' total')}</small></div>
    <div class="heroes">${y.Heroes.map((hero,i)=>`<button data-hero="${hero.ID}" aria-pressed="${featured===hero.ID}">
      <small>${String(i+1).padStart(2,'0')}</small><img alt="" src="/portrait/${hero.ID}">
      <span>${nameOf(hero)}</span><i><em style="width:${100*hero.Matches/y.Heroes[0].Matches}%"></em></i>
      <b>${count(hero.Matches)}</b>${icon('right')}</button>`).join('')}</div></section>`;
}
function feature(y) {
  const hero=y.Heroes.find(v=>v.ID===featured)||y.Heroes[0];
  featured=hero.ID;
  return `<div class="art" style="--art:url(/art/${hero.ID})">
      <canvas hidden aria-hidden="true"></canvas>
      <span class="hero-name"><i></i>${nameOf(hero)}<i></i></span>
    </div>`;
}
function recentLink(p) {
  const r=p?.Recent;
  if(!r)return '';
  const dates=new Intl.DateTimeFormat(t('zh-CN','en-GB'),
    {timeZone:'UTC',year:'numeric',month:t('long','short'),day:'numeric'})
    .formatRange(new Date(r.First+'T12:00Z'),new Date(r.Last+'T12:00Z'));
  const title=t('最近战报','Recent recap');
  const results=r.Results.slice().reverse().map(w=>`<i class="${w===1?'won':w===0?'lost':'unknown'}"></i>`).join('');
  const fresh=r.Scan && state.Job?.Recent>0 && state.Job.Profile===p.ID;
  const source=fresh?t('本次新增','New this scan'):r.Scan?t('上次新增','Last batch'):t('最近对局','Latest games');
  const record=[r.Known?t(`${r.Wins} 胜 ${r.Known-r.Wins} 负`,`${r.Wins}W ${r.Known-r.Wins}L`):'',
    r.Matches>r.Known?t(`${r.Matches-r.Known} 场未知`,`${r.Matches-r.Known} unknown`):''].filter(Boolean).join(' · ');
  return `<button type="button" class="recent-link" data-action="recent">
    <img alt="" src="/portrait/${r.Hero.ID}">
    <span class="recent-label"><b>${title}</b><small>${dates}</small></span>
    <span class="recent-count">${source} · ${count(r.Matches)}${record?`<strong>${record}</strong>`:''}</span>
    ${r.Results.length>1?`<span class="recent-track" aria-hidden="true">${results}</span>`:''}
    <span class="recent-go">${t('查看战报','View recap')}${icon('forward')}</span>
  </button>`;
}

function scanNote(job, initial) {
  if(!job.Added && !job.Updated)return t('战绩已是最新','Your matches are up to date');
  if(!initial && job.Added) {
    const parts=[];
    if(job.Recent)parts.push(t(`新对局 ${count(job.Recent)}`,`${format(job.Recent)} new`));
    const older=job.Added-(job.Recent||0);
    if(older)parts.push(t(`补录 ${count(older)}`,`${count(older)} backfilled`));
    if(job.Updated)parts.push(t(`补全 ${count(job.Updated)}`,`${format(job.Updated)} updated`));
    return parts.join(' · ');
  }
  return mergeResult(job);
}

function home(p,y) {
  if(!p && state.Profiles.length) return accountList();
  if(!y) return welcome();
  const stats=[[format(y.Matches),t('对局场次','Matches')],[rate(y),t('胜率','Win rate')],[format(y.Champions),t('使用英雄','Champions')],[format(y.Days),t('活跃天数','Active days')]];
  return `${lobbyGuide()}${guidedProfile===p.ID?firstSteps(2):''}<section class="banner">${feature(y)}
    <div class="copy">
      <div class="eyebrow"><i></i>${p.Region}　/　${t('全部模式','All modes')}</div>
      <h2><strong>${year}</strong> ${t('年度报告','Year in review')}</h2>
      <dl>${stats.map(([value,name])=>`<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <div class="actions"><button class="primary" data-action="open">${t('进入报告','Open report')}${icon('forward')}</button>${updateButton(p)}<button class="text builder-shortcut" data-section="builder">${icon('builder')}${t('定制报告','Customize')}</button></div>
    </div></section>
    ${y===p.Years[0]?recentLink(p):''}
    <div class="summary"><h2>${t('年度概览','Year overview')}</h2><small>${icon('history')}${t('最近对局','Last game')}　${shortDate(y.Last)}</small></div>
    <div class="panels">${modePanel(y)}${heroPanel(y)}</div>`;
}

// Reuse the report renderer with a single local, strictly validated resting rig.
const effectFile = () => null;
let stage, stageScript, generation=0;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
async function readIdle(id,signal) {
  const r = await request('model',{Hero:id},signal);
  if (r.status !== 200) throw Error('Local model unavailable');
  return r.blob();
}
function engine() {
  if (!stageScript) stageScript = new Promise((resolve,reject)=>{
    const script = document.createElement('script');
    script.src='/stage.js';
    script.onload=resolve;
    script.onerror=reject;
    document.head.append(script);
  });
  return stageScript;
}
function clearStage() {
  generation++;
  stage?.dispose();
  stage=null;
}
function syncStage() {
  stage?.setState(!reduce.matches && document.hasFocus() && !document.hidden && !$('#task').open && !$('#options').open && !$('#reader').open,true);
}
reduce.addEventListener('change',syncStage);
document.addEventListener('visibilitychange',syncStage);
window.addEventListener('focus',syncStage);
window.addEventListener('blur',syncStage);
async function showStage() {
  const host=$('.art');
  if (!host||!useStage) return;
  const canvas=host.querySelector('canvas'), id=featured, current=generation;
  function failed() {
    if(current!==generation)return;
    host.classList.remove('live');
    canvas.hidden=true;
    clearStage();
  }
  try {
    await engine();
    if(current!==generation)return;
    canvas.hidden=false;
    stage=createStage(canvas,failed,id);
    if(!stage)return failed();
    await stage.prepare(id);
    if(current!==generation)return;
    stage.design('dawn');
    stage.lens('full','cover',true);
    stage.cue('idle');
    syncStage();
    host.classList.add('live');
    host.addEventListener('pointermove',e=>{
      const rect=canvas.getBoundingClientRect();
      stage?.point((e.clientX-rect.left)/rect.width-.5, (e.clientY-rect.top)/rect.height-.5);
    });
    host.addEventListener('pointerleave',()=>stage?.point(0,0));
  } catch {failed();}
}

function render() {
  clearStage();
  if (!profile() || profile().Unavailable) {
    const signedIn = connected();
    selected = signedIn && !signedIn.Unavailable ? signedIn.ID :
      state.Profiles.length===1 && !state.Profiles[0].Unavailable ? state.Profiles[0].ID : null;
    if (!selected && state.Profiles.length && section!=='data') section='profiles';
    year=null;
  }
  const p=profile();
  if(!activeYear()) {year=p?.Years[0]?.Year;featured=null;}
  const y=activeYear();
  shell();
  const view=$('#view');
  view.innerHTML = section==='builder' ? builderPage(p,y) : section==='data' ? dataPage(p) : section==='profiles' ? accountList() : section==='years' ? archive(p) : home(p,y);
  view.setAttribute('aria-busy','false');
  showStage();
}

// Keep showcase preferences across quick opens without putting a profile ID or
// a temporary reader URL in the report's local storage.
const showcaseScopes=new Map();
function showcaseScope(job) {
  if(job.Action!=='open')return crypto.randomUUID();
  if(!showcaseScopes.has(job.Profile))showcaseScopes.set(job.Profile,crypto.randomUUID());
  return showcaseScopes.get(job.Profile);
}

window.addEventListener('message',event=>{
  if(event.data!=='LOLReport.close')return;
  const frame=$('#reader[open] iframe');
  if(frame && event.source===frame.contentWindow && event.origin===new URL(frame.src).origin)$('#reader').close();
});

function openReader(job, fromSettings) {
  const reader=$('#reader');
  const back=fromSettings?t('设置','Settings'):titles()[section];
  const title=job.Action==='sample'?t('示例报告','Sample report'):
    job.Action==='recent'?t('最近战报','Recent recap'):
    privacyName(job.Action==='compose'?builderDraft.Privacy:'private');
  reader.innerHTML=`<div class="reader-bar">
    <button type="button" class="reader-back" aria-keyshortcuts="Escape" autofocus>${icon('forward')}${back}<kbd>Esc</kbd></button>
    <span id="reader-title">${title}</span>
  </div><div class="reader-body"><img src="/poro.webp" alt="LOLReport"></div>`;
  const frame=document.createElement('iframe');
  frame.name='LOLReport-'+showcaseScope(job);
  frame.title=title;
  frame.allow='fullscreen; autoplay';
  frame.sandbox='allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox';
  frame.referrerPolicy='no-referrer';
  frame.addEventListener('load',()=>{
    frame.classList.add('loaded');
    frame.focus();
  });
  frame.src=job.Viewer;
  reader.querySelector('.reader-body').appendChild(frame);
  reader.addEventListener('close',()=>{
    reader.replaceChildren();
    request('leave',{Source:job.Viewer}).catch(()=>{});
    if(fromSettings)settings('about','[data-action=sample]');
    else if(job.Output)result(job);
    syncStage();
  },{once:true});
  reader.showModal();
  syncStage();
}

function progress(job) {
  const box=$('#task');
  const phase={
    checking:t('正在检测客户端','Checking League'),listing:t('获取对局列表','Collecting matches'),
    details:t('读取对局详情','Reading match details'),friends:t('整理社交回忆','Preparing shared memories'),
    saving:t('保存本地档案','Saving profile'),reading:t('读取本地档案','Reading profile'),
    rendering:t('生成年度报告','Building your report'),
    ...dataPhases(),
  };
  if(!box.open){
    box.innerHTML=`<small>LOLReport</small><h2 id="job-title"></h2>
      ${job.Action==='scan'?`<strong class="lobby-reminder">${lobbyReminder()}</strong>`:''}
      <progress max="100"></progress><p></p>
      <button data-cancel class="secondary">${t('取消扫描','Cancel scan')}</button>`;
    box.showModal();
    syncStage();
  }
  $('#job-title').textContent=phase[job.Phase];
  const bar=box.querySelector('progress');
  if(job.Total&&job.Phase==='details')bar.value=Math.min(100,100*job.Checked/job.Total);
  else bar.removeAttribute('value');
  box.querySelector('[data-cancel]').hidden=job.Action!=='scan'||job.Phase==='saving';
  box.querySelector('p').textContent=job.Total ?
    t(`已检查 ${job.Checked} / ${job.Total}　·　对局 ${job.Matches}　·　缓存 ${job.Cached}`,`Checked ${job.Checked} / ${job.Total} · ${job.Matches} matches · ${job.Cached} cached`) :
    job.Found ? t(`发现 ${job.Found} 场对局`,`${job.Found} games found`) : job.Matches ? count(job.Matches) : '';
}

function result(job, initial=false) {
  const area=$('#notice');
  const problems={
    archive:t('本地档案读取失败','Could not read the local archive'),
    empty:t('暂无可用对局，请在完成一场非自定义对局后重试','No matches found. Play a match outside a custom lobby, then try again.'),
    changed:t('登录账号已更换，请重新选择档案','Account changed. Select a profile again.'),
    connection:t('请登录英雄联盟客户端','Sign in to the League of Legends client and return to the lobby.'),
    incomplete:t('扫描中断，请保持大厅登录后重试','Scan interrupted. Stay signed in at the lobby and retry.'),
    partial:t('部分对局需要重新获取','Some matches need another scan'),
    write:t('无法写入，请检查文件夹权限','Check write access to the report folder'),
    render:t('报告生成失败','Could not generate the report'),
    ...dataProblems(),
  };
  let message='';
  if(job.Status==='error') message=problems[job.Problem]||t('操作失败','Action failed');
  else if(job.Status==='canceled') message=t('扫描已取消','Scan canceled');
  else if(job.Action==='sample')message=t('已打开示例报告 · 虚构对局','Sample opened · Fictional matches');
  else if(job.Action==='refresh'&&!state.Offline&&activeYear()&&!connected()&&state.Detection!=='manual') {
    const [status,hint]=detectionInfo();
    message=state.Detection==='missing'?status:hint;
  }
  else if(job.Action==='scan') message=scanNote(job,initial)+(job.Cached?t(' · 复用 '+format(job.Cached)+' 场',' · '+format(job.Cached)+' cached'):'');
  else if(job.Action==='recent') message=t('最近战报已保存','Recent recap saved');
  else if(job.Action==='open') message=t(`${job.Year} 年度报告已生成`,`${job.Year} report created`);
  else if(job.Action==='compose')message=t(`${job.Year} 年度报告已生成　·　${count(job.Matches)}`,`${job.Year} report created · ${count(job.Matches)}`);
  else message=dataResult(job);
  if(job.Problem==='skipped')message=dataResult(job)+' · '+message;
  area.className=job.Status;
  const retry=(job.Status==='error'||job.Status==='canceled')&&['scan','open','recent','refresh','sample'].includes(job.Action);
  const canRepeat=job.Problem!=='stale'&&(job.Action==='sample'||(job.Profile===selected&&(['open','recent'].includes(job.Action)||profile()?.Connected)));
  const action=canRepeat?job.Action:'refresh';
  area.innerHTML=!message?'':`<span>${message}</span>${job.Output?`<button class="text" data-locate="${job.Output}">${icon('folder')}${t('打开文件夹','Open folder')}</button>`:''}${retry?`<button class="text" data-action="${action}" data-year="${job.Year}">${t('重试','Retry')}</button>`:''}
    <button class="icon" data-dismiss aria-label="${t('关闭','Dismiss')}">${icon('close')}</button>`;
}

function lost() {
  $('#task').close();
  $('#notice').className='error';
  $('#notice').innerHTML=`<span>${t('本地连接已断开，请重新打开报告中心。','Connection lost. Reopen the report center.')}</span>
    <button class="text" data-reconnect>${t('重新连接','Reconnect')}</button>`;
  if(!state)$('#view').replaceChildren();
}
async function run(action, target=year, fields) {
  if(pending)return;
  pending=true;
  const fromSettings=$('#options').open;
  $('#options').close();
  $('#notice').replaceChildren();
  try {
    const firstScan=action==='scan' && profile()?.Years.length===0;
    const args=fields??(action==='sample'?{Language:lang}:action==='recent'?{Profile:selected}:action==='open'||action==='scan'?{Profile:selected,Year:target||0}:{});
    let res=args instanceof FormData ? await fetch('/preview',{method:'POST',headers:{Authorization:'Bearer '+key},body:args,credentials:'omit'}) : await request(action,args);
    if(res.status===400)return result({Status:'error',Problem:'source'});
    if(res.status===409 && ['apply','compose','locate','recent'].includes(action))return result({Status:'error',Problem:'stale'});
    const conflict=res.status===409;
    if(conflict)res=await request('state');
    for (;;) {
      if(!res.ok)throw Error('Local service unavailable');
      const next=await res.json();
      if(next.Job.Status!=='running') {
        if(!state)startDesktop(next);
        else if(next.Settings){
          prefs=next.Settings;
          lang=prefs.Language;
          useStage=prefs.Stage==='auto';
        }
        state=next;
        break;
      }
      if(next.Job.Action!=='library' && (state||next.Job.Action!=='refresh')) progress(next.Job);
      await new Promise(resolve=>setTimeout(resolve,260));
      res=await request('state');
    }
    $('#task').close();
    const job=state.Job;
    if(firstScan&&job.Action==='scan'&&job.Profile===selected&&job.Status==='done')guidedProfile=selected;
    if(job.Action==='open'&&job.Status==='done'&&job.Profile===guidedProfile)guidedProfile=null;
    if(!conflict && action===job.Action && job.Status==='done' && job.Viewer) {
      if(action==='open')$('.first-steps')?.remove();
      openReader(job,fromSettings);
      return;
    }
    if(action==='scan'&&job.Status==='done'){year=null;if(section!=='data')section='home';}
    if(action==='apply'&&job.Status==='done'&&job.Phase==='restore'){selected=job.Profile;year=null;}
    if(action==='refresh'&&connected()&&!connected().Unavailable&&connected().ID!==selected) {
      selected=connected().ID;year=null;if(section!=='data')section='home';
    }
    render();
    if(section==='data'&&['refresh','scan'].includes(action)){
      pending=false;
      await run('library',year,{Profile:selected||''});
      if(job.Status==='done'&&action==='refresh')return;
    }
    result(job,firstScan);
    if(!conflict&&action==='preview'&&job.Status==='done'&&job.Preview)reviewData(job.Preview);
  } catch { lost(); }
  finally {pending=false;}
}

document.addEventListener('change',e=>{
  if(e.target.id!=='year')return;
  year=Number(e.target.value);
  featured=null;
  $('#notice').replaceChildren();
  render();
});
$('#task').addEventListener('cancel',e=>e.preventDefault());
$('#options').addEventListener('close',syncStage);
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if(b.classList.contains('reader-back'))return $('#reader').close();
  if(d.cancel!==undefined) {
    b.disabled=true;
    b.textContent=t('正在取消…','Canceling…');
    try{await request('cancel');}catch{lost();}
    return;
  }
  if(pending)return;
  if(d.reconnect!==undefined)return location.reload();
  if(d.welcomeLang)return changeSettings({Language:d.welcomeLang});
  if(d.build)return editBuilder(b);
  if(d.locate)return run('locate',0,{Profile:selected,Source:d.locate});
  if(d.manage)return manageData(d);
  if(d.section==='data'){
    section='data';
    state.Library=null;
    render();
    window.scrollTo(0,0);
    return run('library',year,{Profile:selected||''});
  }
  if(d.action)return run(d.action,Number(d.year)||year);
  if(d.options!==undefined){settingsMessage='';return settings();}
  if(d.close!==undefined)return $('#options').close();
  if(d.tab||d.setting||d.defaults!==undefined||d.fullscreen!==undefined)return editSettings(d);
  $('#notice').replaceChildren();
  if(d.dismiss!==undefined)return;
  if(d.hero){
    if(featured===Number(d.hero))return;
    featured=Number(d.hero);
    clearStage();
    $('.art').outerHTML=feature(activeYear());
    for(const entry of document.querySelectorAll('[data-hero]'))entry.setAttribute('aria-pressed',String(entry===b));
    showStage();
    if(innerWidth<740)window.scrollTo(0,0);
    return;
  }
  if(d.profile){selected=d.profile;year=null;section='home';}
  if(d.show){year=Number(d.show);featured=null;section='home';}
  if(d.section==='builder')builderDraft=null;
  if(d.section==='builder'&&d.year){year=Number(d.year);featured=null;}
  if(d.section)section=d.section;
  render();
  window.scrollTo(0,0);
});

async function attach() {
  const live=await request('live');
  if(!live.ok)throw Error('Session expired');
  const stream=live.body.getReader();
  while(!(await stream.read()).done){}
  lost();
}
$('#upload-history').addEventListener('change',uploadData);
$('#upload-backup').addEventListener('change',uploadData);
attach().catch(lost);
run('state');
