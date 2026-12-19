'use strict';

let prefs, settingsTab='general', settingsMessage='';
const initialReportLanguage=()=>prefs.ReportLanguage==='match'?prefs.Language:prefs.ReportLanguage;

function startDesktop(snapshot) {
  prefs=snapshot.Settings;
  lang=prefs.Language;
  useStage=prefs.Stage==='auto';
  const p=snapshot.Profiles.find(item=>item.Connected)||(snapshot.Profiles.length===1?snapshot.Profiles[0]:null);
  if(p?.Years.length&&!p.Unavailable)section=prefs.Start;
}

function settingRow(title,control,note=''){
  return `<div class="setting-row"><div><b>${title}</b>${note?`<small>${note}</small>`:''}</div>${control}</div>`;
}
function choice(field,title,choices,note='') {
  const buttons=choices.map(([value,name])=>`<button data-setting="${field}" data-value="${value}"
    ${field==='Language'?'data-lang="'+value+'"':''} aria-pressed="${prefs[field]===value}">${name}</button>`).join('');
  return settingRow(title,`<div class="setting-choice" role="group" aria-label="${title}">${buttons}</div>`,note);
}
function toggle(field,title,yes,no,note) {
  const on=prefs[field]===yes;
  return settingRow(title,`<button class="switch" role="switch" data-setting="${field}" data-value="${on?no:yes}"
    ${field==='Stage'?'data-model':''} aria-checked="${on}" aria-label="${title}"><i></i></button>`,note);
}
function generalSettings(){
  const pages=titles();
  return choice('Language',t('界面语言','Language'),[['zh','中文'],['en','English']])+
    choice('Start',t('启动页','Start page'),[['home',t('首页','Home')],['years',t('历年','Archive')],['builder',pages.builder]])+
    toggle('Stage',t('英雄 3D 舞台','3D champion stage'),'auto','art',
      t('首页优先加载本地模型，缺少模型时使用插画。','Show local models on the home screen when available.'))+
    toggle('Check',t('启动时检测客户端','Check League on launch'),'startup','manual',
      t('关闭后仍可手动检测。','You can always check manually.'));
}
function reportSettings(){
  return choice('ReportLanguage',t('报告语言','Report language'),[['match',t('跟随界面','Match app')],['zh','中文'],['en','English']],
    t('适用于新打开的年度报告和新建定制报告。','For newly opened years and new custom reports.'))+
    `<h3>${t('定制报告默认选项','Custom report defaults')}</h3>`+
    choice('Edition',t('阅读长度','Story length'),[['highlights',editionName('highlights')],['full',editionName('full')]])+
    choice('Privacy',t('隐私版本','Privacy'),[['private',privacyName('private')],['anonymous',privacyName('anonymous')]],
      t('首页直接打开的年度报告始终为私人版。','Open report on the home screen always opens a private copy.'));
}
function desktopSettings(){
  const windows=[['compact',t('紧凑','Compact'),'1040 × 720'],['standard',t('标准','Standard'),'1280 × 860'],
    ['wide',t('宽屏','Wide'),'1560 × 960'],['browser',t('默认浏览器','Browser'),t('新标签页','Default app')]];
  return `<p class="settings-intro">${t('下次启动时生效。窗口会根据桌面可用区域自动缩小。','Applies on the next launch. Windows are sized to fit your desktop.')}</p>
    <div class="window-choices">${windows.map(([key,title,caption])=>`<button data-setting="Window" data-value="${key}" aria-pressed="${prefs.Window===key}">
      <span class="window-icon ${key}"><i></i></span><b>${title}</b><small>${caption}</small></button>`).join('')}</div>
    ${document.fullscreenEnabled?settingRow(t('当前窗口','Current window'),
      `<button class="text" data-fullscreen>${document.fullscreenElement?t('退出全屏','Exit full screen'):t('进入全屏','Enter full screen')}</button>`):''}
    ${settingRow(t('打开设置','Open settings'),'<kbd>Ctrl + ,</kbd>')}`;
}
function aboutSettings() {
  const [status,hint]=detectionInfo();
  return `<div class="about-brand"><img src="/poro.webp" alt=""><div><strong>LOLReport</strong>
    <small>v${esc(state.Version)} · EUW / EUNE</small></div></div>
    ${settingRow(status,reload(),hint)}
    ${settingRow(t('示例报告','Sample report'),sampleButton('text'),t('96 场虚构对局 · 4 种模式','96 fictional matches · 4 modes'))}`;
}

function settings(tab='general',focus){
  const box=$('#options');
  settingsTab=tab;
  const tabs={
    general:['settings',t('常规','General'),generalSettings],
    reports:['book',t('报告','Reports'),reportSettings],
    desktop:['cube',t('窗口','Window'),desktopSettings],
    about:['shield',t('关于','About'),aboutSettings],
  };
  const error=settingsMessage||(state.SettingsIssue?t('设置文件不可用，请手动检测客户端。','Settings unavailable. Check League manually.'):'');
  const top=box.querySelector('.settings-page')?.scrollTop||0;
  box.innerHTML=`<div class="settings-top"><h2 id="settings-title">${t('设置','Settings')}</h2>
      <button class="icon" data-close aria-label="${t('关闭','Close')}">${icon('close')}</button></div>
    <div class="settings-layout">
      <div class="settings-menu">${Object.entries(tabs).map(([id,[glyph,name]])=>
        `<button data-tab="${id}" ${tab===id?'aria-current="page"':''}>${icon(glyph)}${name}</button>`).join('')}</div>
      <section class="settings-page" aria-label="${tabs[tab][1]}">${tabs[tab][2]()}</section>
    </div>
    <footer><span role="status" class="${error?'save-error':''}">${error||icon('check')+t('自动保存到本机','Saved on this device')}</span>
      <button class="text" data-defaults>${t('恢复默认设置','Restore defaults')}</button></footer>`;
  if(!box.open)box.showModal();
  if(focus){
    box.querySelector('.settings-page').scrollTop=top;
    box.querySelector(focus)?.focus({preventScroll:true});
  }
  syncStage();
}

async function changeSettings(patch,focus){
  if(pending)return;
  pending=true;
  const next={...prefs,...patch};
  settingsMessage='';
  try {
    const response=await request('settings',{Settings:next});
    if(response.status!==204)throw Error('Settings not saved');
    const repaint=lang!==next.Language||useStage!==(next.Stage==='auto');
    state.Settings=prefs=next;
    state.SettingsIssue=false;
    lang=next.Language;
    useStage=next.Stage==='auto';
    if(repaint)render();
  } catch {
    settingsMessage=t('未保存，请检查文件夹权限后重试。','Not saved. Check folder permissions and try again.');
  } finally {pending=false;}
  if($('#options').open)settings(settingsTab,focus);
  else if(settingsMessage){
    $('#notice').className='error';
    $('#notice').textContent=settingsMessage;
  }
}
function editSettings(d){
  if(d.tab)return settings(d.tab,'[data-tab="'+d.tab+'"]');
  if(d.defaults!==undefined){
    return changeSettings(state.Defaults,'[data-defaults]');
  }
  if(d.fullscreen!==undefined){
    const action=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
    return action.catch(()=>{
      settingsMessage=t('无法切换全屏，请使用 F11。','Full screen unavailable. Try F11.');
      settings('desktop');
    });
  }
  const selector='[data-setting="'+d.setting+'"]'+(['Stage','Check'].includes(d.setting)?'':'[data-value="'+d.value+'"]');
  return changeSettings({[d.setting]:d.value},selector);
}

document.addEventListener('fullscreenchange',()=>{
  if($('#options').open&&settingsTab==='desktop')settings('desktop','[data-fullscreen]');
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key===','&&!pending&&state&&!document.querySelector('dialog[open]')){
    e.preventDefault();
    settings();
  }
});
