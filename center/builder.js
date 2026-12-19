'use strict';

let builderDraft;
const editionName=key=>key==='full'?t('完整报告','Full report'):t('精选回顾','Highlights');
const privacyName=(key,local=t)=>key==='anonymous'?local('匿名版','Anonymous'):local('私人版','Private');

function builderPage(p,current) {
  if(!current)return welcome();
  const y=p.Years.find(row=>row.Year===builderDraft?.Year)||current;
  const signature=JSON.stringify([p.ID,y.Year,y.Modes.map(m=>[m.Key,m.Matches])]);
  if(builderDraft?.signature!==signature){
    builderDraft={signature,Year:y.Year,Modes:y.Modes.map(m=>m.Key),step:1,Edition:prefs.Edition,Privacy:prefs.Privacy,Language:initialReportLanguage()};
  }
  const opts=builderDraft;
  const modes=y.Modes.filter(m=>opts.Modes.includes(m.Key));
  const next=opts.step===2;
  const steps=[t('选择战绩','Match selection'),t('阅读与隐私','Story & privacy')];
  return `<div class="builder-layout">
    <section class="builder-form panel">
      <div class="builder-steps">${steps.map((label,i)=>`<button data-build="step" data-value="${i+1}"
        ${opts.step===i+1?'aria-current="step"':''} ${i&&!modes.length?'disabled':''}>
        <span>${!i&&next?icon('check'):'0'+(i+1)}</span>${label}</button>`).join('<i></i>')}</div>
      <div id="build-fields">${next?builderSettings(opts):builderScope(p,y,opts)}</div>
      <div class="builder-actions">
        <button class="text" data-build="${next?'back':'reset'}">${next?t('上一步','Back'):t('重置选择','Reset')}</button>
        <button class="primary" data-build="${next?'create':'next'}" ${!modes.length?'disabled':''}>
          ${next?t('生成并打开','Build and open'):t('下一步','Continue')}${icon('forward')}</button>
      </div>
    </section>
    ${builderPreview(y,modes,opts)}
  </div>`;
}

function builderScope(p,y,opts){
  const all=opts.Modes.length===y.Modes.length;
  return `<div class="builder-year">
    <label for="build-year">${t('报告年份','Report year')}</label>
    <div class="period">${icon('years')}<select id="build-year">${p.Years.map(item=>
      `<option value="${item.Year}" ${item.Year===y.Year?'selected':''}>${item.Year}　·　${count(item.Matches)}</option>`).join('')}</select>${icon('down')}</div></div>
    <div class="builder-group"><h2>${t('游戏模式','Game modes')}<small>${opts.Modes.length} / ${y.Modes.length}</small></h2>
      <button class="text" data-build="toggle">${all?t('清空','Clear'):t('全选','Select all')}</button></div>
    <div class="builder-modes" role="group" aria-label="${t('游戏模式','Game modes')}">
      ${y.Modes.map(m=>`<button data-build="mode" data-value="${m.Key}" aria-pressed="${opts.Modes.includes(m.Key)}">
        <span class="builder-check">${icon('check')}</span>
        <img src="/portrait/${m.Hero||y.Heroes[0].ID}" alt="">
        <span>${nameOf(m)}</span><b>${count(m.Matches)}</b>
      </button>`).join('')}
    </div>`;
}

function builderSettings(opts){
  const group=(key,label,rows)=>`<fieldset class="build-choices"><legend>${label}</legend>
    <div>${rows.map(([value,name,note])=>`<button data-build="${key}" data-value="${value}" aria-pressed="${value===opts[key]}">
      <b><i></i>${name}</b>${note?`<small>${note}</small>`:''}</button>`).join('')}</div></fieldset>`;
  return group('Edition',t('故事篇幅','Story length'),[
    ['highlights',editionName('highlights'),t('聚焦年度高光','Key moments')],
    ['full',editionName('full'),t('展开全部可用章节','All available chapters')],
  ])+group('Privacy',t('隐私版本','Privacy'),[
    ['private',privacyName('private'),t('保留昵称与对局时间','Keep names and times')],
    ['anonymous',privacyName('anonymous'),t('移除昵称、区服及精确时间','Omit names, region and minutes')],
  ])+group('Language',t('报告语言','Report language'),[['zh','中文'],['en','English']])+
    `<p class="builder-tip">${icon('shield')}${opts.Privacy==='anonymous'?
      t('匿名文件仍包含逐场战绩、日期和小时。','Anonymous files retain match details, dates and hours.'):
      t('私人文件可能包含好友和对手昵称。','Private files may include friend and opponent names.')}</p>`;
}

function builderPreview(y,rows,opts){
  const local=(zh,en)=>opts.Language==='zh'?zh:en;
  const all=rows.length===y.Modes.length;
  const hero=all?y.Heroes[0].ID:rows[0]?.Hero;
  const totals=rows.reduce((s,m)=>({Matches:s.Matches+m.Matches,Wins:s.Wins+(m.Wins||0),Known:s.Known+(m.Known||0)}),{Matches:0,Wins:0,Known:0});
  const summary=!rows.length?t('请选择游戏模式','Choose at least one mode'):
    rows.length<=2?rows.map(m=>esc(local(m.Names[1],m.Names[0]))).join(' · '):
    all?local('全部模式','All modes'):local(rows.length+' 种模式',rows.length+' modes');
  const metrics=[[format(totals.Matches),local('对局场次','Matches')],[rate(totals),local('胜率','Win rate')],[rows.length,local('模式','Modes')]];
  return `<aside class="builder-preview" aria-live="polite" aria-atomic="true">
    <div class="builder-print" lang="${local('zh-CN','en')}" style="--splash:url(${hero?'/art/'+hero:'/opening.webp'})">
      <div class="print-head"><b>LOLReport</b><span>${icon('shield')}${privacyName(opts.Privacy,local)}</span></div>
      <div class="print-type">
        <div class="eyebrow"><i></i>${summary}</div>
        <strong>${y.Year}</strong>
        <h2>${local('年度报告','Year in review')}</h2>
      </div>
      <div class="print-stats">${metrics.map(([value,caption])=>`<div><b>${value}</b>${caption}</div>`).join('')}</div>
    </div>
    <div class="print-foot">${icon('book')}${editionName(opts.Edition)}<i></i>${opts.Language==='zh'?'中文':'English'}<i></i>HTML</div>
  </aside>`;
}

function updateBuilder(focus){
  $('#notice').replaceChildren();
  $('#view').innerHTML=builderPage(profile(),activeYear());
  if(focus)$(focus)?.focus({preventScroll:true});
}

function editBuilder(button){
  const d=button.dataset;
  const opts=builderDraft;
  if(!opts||section!=='builder')return;
  const y=profile().Years.find(item=>item.Year===opts.Year);
  let focus=`[data-build="${d.build}"]`+(d.value?`[data-value="${d.value}"]`:'');
  if(d.build==='create'){
    if(opts.step!==2||!opts.Modes.length)return;
    const {Year,Modes,Edition,Privacy,Language}=opts;
    return run('compose',Year,{Profile:selected,Options:{Year,Modes,Edition,Privacy,Language}});
  }
  if(d.build==='mode'){
    opts.Modes=opts.Modes.includes(d.value)?opts.Modes.filter(v=>v!==d.value):[...opts.Modes,d.value];
  }else if(d.build==='toggle'){
    opts.Modes=opts.Modes.length===y.Modes.length?[]:y.Modes.map(m=>m.Key);
  }else if(d.build==='reset'){
    opts.Modes=y.Modes.map(m=>m.Key);
  }else if(['Edition','Privacy','Language'].includes(d.build)){
    opts[d.build]=d.value;
  }else{
    opts.step=d.build==='next'||d.value==='2'?2:1;
    focus='[aria-current=step]';
    window.scrollTo(0,0);
  }
  updateBuilder(focus);
}

document.addEventListener('change',e=>{
  if(e.target.id!=='build-year'||pending)return;
  builderDraft.Year=Number(e.target.value);
  updateBuilder('#build-year');
});
