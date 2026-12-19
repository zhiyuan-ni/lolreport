'use strict';

// First-time guidance stays part of the center so all navigation remains usable.
let guidedProfile;
function firstSteps(current) {
  const steps=[t('连接客户端','Connect League'),t('扫描战绩','Scan matches'),t('打开报告','Open report')];
  return `<ol class="first-steps" aria-label="${t('首次使用','Getting started')}">${steps.map((text,i)=>
    `<li ${current===i?'aria-current="step"':current>i?'class="complete"':''}>
      <span>${current>i?icon('check'):'0'+(i+1)}</span>${text}</li>`).join('')}</ol>`;
}

const lobbyReminder = () => t('请保持当前账号登录，停留在大厅。','Stay in the lobby until the scan finishes.');

function lobbyGuide() {
  if(state.Offline || connected())return '';
  return `<div class="lobby-guide">${icon('client')}<div>
    <strong>${t('打开英雄联盟客户端','Open the League of Legends client')}</strong>
    <span>${t('登录 EUW 或 EUNE，停留在大厅。','Sign in on EUW or EUNE and stay in the lobby until the scan finishes.')}</span>
  </div></div>`;
}

function detectionInfo() {
  const check=t('进入大厅后，选择检测客户端。','Once the lobby loads, select Check League.');
  const info={
    manual:[t('手动检测','Manual check'),check],
    missing:[t('未检测到客户端','League not found'),check],
    lobby:[t('等待进入大厅','Waiting for the lobby'),t('完成登录或客户端更新，停留在大厅后重新检测。','Finish signing in or updating League. Check again from the lobby.')],
    region:[t('当前区服暂不支持','Region not supported'),t('目前支持 EUW 和 EUNE。切换账号后可以重新检测。','Use an EUW or EUNE account, then check again.')],
    permission:[t('无法读取客户端','Client access denied'),t('请用同一 Windows 用户打开英雄联盟与 LOLReport。','Run League and LOLReport from the same Windows account.')],
    timeout:[t('检测超时','Check timed out'),t('等待大厅加载完成，再重新检测。','Wait for the lobby to finish loading, then check again.')],
    unavailable:[t('客户端未响应','Client unavailable'),t('请重启英雄联盟，回到大厅后重新检测。','Restart League and check again when the lobby opens.')],
    offline:[t('离线模式','Offline mode'),t('打开示例或恢复备份。要扫描战绩，请正常启动 LOLReport。','Try the sample or restore a backup. Launch LOLReport normally to scan matches.')],
    ready:[t('客户端已连接','League connected'),t('战绩和好友回忆将保存在本机。','Your matches and shared memories will be saved on this computer.')],
  };
  return info[state.Offline?'offline':connected()?'ready':state.Detection]||info.missing;
}

function sampleButton(kind='secondary') {
  return `<button class="${kind}" data-action="sample">${icon('book')}${t('体验示例报告','Explore sample')}</button>`;
}

function welcome() {
  const ready=profile()?.Connected;
  const switchProfile=!ready && connected();
  const [status,hint]=detectionInfo();
  const title=ready?t('生成你的首份报告','Create your first report'):t('开启你的年度回顾','Your year in review');
  const action=switchProfile?`<button class="primary" data-section="profiles">${t('选择登录档案','Choose signed-in profile')}${icon('forward')}</button>`:
    `<button class="primary" data-action="${ready?'scan':'refresh'}">${ready?t('开始扫描','Start scan'):t('检测客户端','Check League')}${icon('forward')}</button>`;
  const restore=`<button class="${state.Offline?'secondary':'text'}" data-section="data">${icon('history')}${t('恢复备份','Restore backup')}</button>`;
  const guide=state.Offline?t('无需登录即可体验','Explore offline'):ready?t('准备就绪','Ready to scan'):t('首次使用','Get started');
  const intro=state.Offline || switchProfile ?
    `<p>${t('重温高光对局、最爱的英雄和并肩作战的时刻。','Revisit your best matches, favorite champions and the friends who played alongside you.')}</p>` :
    ready ? `<div class="lobby-guide">${icon('check')}<strong>${lobbyReminder()}</strong></div>` : lobbyGuide();
  return `<section class="banner welcome">
    <div class="welcome-content">
      <div class="eyebrow"><i></i>${guide}</div>
      <h2>${title}</h2>
      ${intro}
      <div class="actions">${state.Offline?sampleButton('primary')+restore:action+sampleButton()}</div>
    </div>
    ${state.Offline?'':firstSteps(ready?1:0)}
  </section>
  <div class="welcome-info">
    <div class="welcome-status">${dot(ready)}<div><strong>${status}${ready?' · '+esc(label(profile())):''}</strong><p>${hint}</p></div></div>
    ${state.Offline?'':restore}
  </div>
  <div class="welcome-foot">
    <details><summary>${t('遇到问题？','Need help?')}</summary>
      <p>${t('首次扫描需要进入游戏大厅并保持登录。如果更换了账号，请重新检测。','For your first scan, stay signed in at the League lobby. Check again after switching accounts.')}</p>
      <p>${t('已有备份时，前往数据管理，从 ZIP 文件恢复。示例报告使用虚构对局，不会写入你的档案。','Restore an existing ZIP in Manage data. The sample uses fictional matches and stays separate from your history.')}</p>
    </details>
    <button class="text" data-welcome-lang="${t('en','zh')}" lang="${t('en','zh-CN')}">${t('English','中文')}</button>
  </div>`;
}
