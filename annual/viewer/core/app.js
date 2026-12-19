const $ = s => document.querySelector(s);
const main = $('#main'), popup = $('#detail');
const inReportWindow = () => globalThis.location?.protocol === 'http:' && location.hostname === '127.0.0.1' &&
  window !== parent && window.name.startsWith('LOLReport-');
if (inReportWindow()) document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing ||
      document.fullscreenElement || $('dialog[open]') || event.target.matches('input, textarea, select')) return;
  event.preventDefault();
  // The reader has no launcher credentials. Only request that its parent close it.
  parent.postMessage('LOLReport.close', '*');
});
const linkLanguage = pageOptions.get('lang');
let lang = ['en', 'zh'].includes(linkLanguage) ? linkLanguage : data.Language === 'zh' ? 'zh' : 'en';
let month = -1, query = '';
const startPage = pageOptions.get('page') || (data.Edition ? 'story' : 'overview');
let page = ['story','home','c','i','time','a'].includes(startPage) ? startPage : 'overview';
if(page==='a'&&!hasAugments)page='home';
const trail = [];
const t = (zh,en) => lang === 'zh' ? zh : en;
const reportLabel = () => data.Simulated ? t('模拟数据', 'Demo data') : data.Anonymous ? t('匿名版', 'Anonymous copy') : data.Region;
const pad = n => String(n).padStart(2,'0');
const fmt = n => n.toLocaleString('en-US');
const date = d => new Date(d+'T12:00Z').toLocaleDateString(t('zh-CN','en-US'),{month:'short',day:'numeric',timeZone:'UTC'});
const months = () => Array.from({length:12},(_,i)=>t((i+1)+'月','Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[i]));
const menu = () => ({home:t('总览','Overview'),c:t('英雄','Champions'),a:t('强化符文','Augments'),i:t('装备','Items'),time:t('活跃时间','Activity')});
const count = n => t(fmt(n)+' 场',fmt(n)+(n===1?' match':' matches'));
const distinct = values => [...new Set(values)];
const days = list => distinct(list.map(g=>g.date));
const group = (list,key) => {
 const totals = new Map();
 for(const g of list){
  for(const id of distinct([].concat(g[key]))) if(id>0) totals.set(id,(totals.get(id)||0)+1);
 }
 return [...totals].sort((a,b)=>b[1]-a[1]);
};
const ranks = Object.fromEntries(['c','a','i'].map(k=>[k,group(games,k)]));
const values = (list,n,fn) => {
 const result = Array(n).fill(0);
 list.forEach(g=>result[fn(g)]++);
 return result;
};
const monthOf = g => Number(g.date.slice(5,7))-1;
const monthly = values(games,12,monthOf);
const escapeText = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const label = (k,id) => escapeText(data.Catalog[k+id]?.[t(1,0)]?.trim() || menu()[k]+' #'+id);
const image = (k,id) => {
 const img = data.Catalog[k+id]?.[2];
 return img ? '<img class="portrait '+k+'" alt="" src="data:image/webp;base64,'+img+'">' : '<span class="portrait">'+id+'</span>';
};
const icons = {
 poster:'<rect x="6" y="3" width="20" height="26" rx="2"/><circle cx="13" cy="11" r="2"/><path d="m6 22 6-5 4 3 5-6 5 6M10 25h12"/>',
 letter:'<rect x="3" y="6" width="26" height="20" rx="3"/><path d="m4 8 12 10L28 8M4 24l9-9m15 9-9-9"/>',
 calendar:'<rect x="4" y="5" width="24" height="23" rx="3"/><path d="M4 12h24M10 3v5m12-5v5M10 17h1m5 0h1m5 0h1M10 22h1m5 0h1"/>',
 blades:'<path d="M4 3l6 2 15 16-4 4L5 9zM18 26l8-8M24 24l5 5M18 11l5-6 6-2-2 6-6 6M11 18l-5 5 3 3 6-5M5 18l9 9M8 24l-5 5"/>',
 helmet:'<path d="M16 2Q3 7 4 17l2 7 6 6V19l-5-3 6 1 3 2 3-2 6-1-5 3v11l6-6 2-7Q29 7 16 2zM16 19v8"/>',
 gem:'<path d="M16 1l4.8 10.2L31 16l-10.2 4.8L16 31l-4.8-10.2L1 16l10.2-4.8z"/><path fill="currentColor" stroke="none" d="M21 16c-1-5-8-5-9 0-1 6 7 6 7 2-2 1-4-1-3-3s4-1 5 1"/>'
};
const icon = k => '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[k]+'</svg>';
function render(animate=true){
 unmountCoverStage();
 if(data.Recent)page='overview';
 document.body.classList.toggle('reading',page==='story');
 document.body.classList.toggle('browsing',page!=='story' && page!=='overview');
 document.body.classList.toggle('on-cover',page==='overview');
 $('#story').hidden=page!=='story';
 document.documentElement.lang=t('zh-CN','en');
 document.title=data.Year+' '+(combined?t('年度报告','League Recap'):modeName()+t('年度报告',' Recap'))+' · LOLReport'+(data.Anonymous?' · '+reportLabel():'');
 if(page==='story'){renderStory(animate ? 1 : 0);return}
 resetMotion();
 stopPlay();
 renderNavigation();
 if(data.Recent)return renderRecent(animate);
 if(page==='overview'){
  main.innerHTML=annualOverview();
  mountLobbyHorizon();
  mountCrest(main.querySelector('.year-crest'));
  if(liveChampion && !data.IdleLibrary) mountCoverStage(liveChampion);
 }
 else renderDashboard();
 if(animate) revealMotion(main);
 const source=data.Anonymous?reportLabel():page==='overview'?modeName()+' · '+count(games.length):boardModeName()+' · '+count(dataBoard.rows.length);
 $('#foot').textContent=(data.Offline?t('离线快照 · ','Offline snapshot · '):'')+source;
}
popup.addEventListener('close',()=>{trail.length=0;popup.replaceChildren()});
popup.addEventListener('click',e=>{if(e.target===popup){
 const r=popup.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)popup.close();
}});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b)return;
 const d=b.dataset;
 if(b.hasAttribute('data-years')){openYears();return}
 if(d.year){switchYear(Number(d.year));return}
 if(b.classList.contains('back')){trail.pop();renderHistory();return}
 if(b.classList.contains('close')){popup.close();return}
 if(d.key){
  stopPlay();
  if(b.closest('.explorer')){boardDetail(d.key, Number(d.id));return}
  if(popup.contains(b) && trail[0]?.fromData){
   const last=trail.at(-1);
   boardDetail(d.key, Number(d.id), filterMatches(last.list, last.filter));
   return;
  }
  const album=d.key==='a'&&b.closest('.album-preview,.album-grid');
  const scope=(data.Recent || chronicle.open || gallery.open || analysisPanel.open || comparePanel.open || vault.open || trail[0]?.fromLobby) && popup.contains(b) && trail.length ? trail.at(-1).list : album?mayhemGames:games;
  detail(d.key,Number(d.id),scope);
  return;
 }
 if(d.day){stopPlay();if(b.closest('.explorer'))boardDetail('day',d.day);else detail('day',d.day);return}
 if(d.lang){lang=d.lang;render(false);return}
 if(d.page||d.month!==undefined){
  clearCues();
  if(d.edition && d.edition!==storyEdition){
   storyEdition=d.edition==='full'?'full':'highlights';
   chapter=storyBookmarks[storyEdition];
  }
  if(b.hasAttribute('data-letter'))chapter=1;
  const keepScroll=page==='time'&&d.month!==undefined;
  if(d.month!==undefined) selectBoardPeriod(Number(d.month));
  page=d.page||'time'; resetRanking();
  render();
  if(keepScroll)main.querySelector('[data-month="'+month+'"]')?.focus({preventScroll:true});
  else window.scrollTo(0,0);
 }
});
