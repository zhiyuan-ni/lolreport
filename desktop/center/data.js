'use strict';

function dataPhases() {
  return {
    inventory:t('读取存储用量','Checking storage'), backup:t('创建本地备份','Creating a backup'),
    preview:t('核对数据','Checking records'), import:t('导入历史战绩','Importing history'),
    restore:t('恢复本地档案','Restoring history'), clean:t('清理重复缓存','Removing duplicates'),
    folder:t('打开备份文件夹','Opening backups'),
  };
}

function dataProblems() {
  return {
    storage:t('无法读取存储用量，请检查文件夹权限','Could not check storage. Check folder permissions.'),
    backup:t('备份损坏或版本不受支持','The backup is damaged or unsupported.'),
    mismatch:t('档案不匹配。请选择同一账号和服务器的文件。','Choose files from the same account and region.'),
    source:t('文件不可用。请选择完整的历史导出或 LOLReport 备份。','Choose a complete history export or a LOLReport backup.'),
    stale:t('数据已变化，请重新预览','The data changed. Preview the changes again.'),
    skipped:t('已跳过无法删除的文件','Some files could not be removed.'),
    folder:t('无法打开备份文件夹','Could not open the backups folder.'),
  };
}

function storageSize(bytes) {
  const scale=Math.min(3,Math.max(0,Math.floor(Math.log(bytes||1)/Math.log(1024))));
  const n=bytes/1024**scale;
  return Number(n.toFixed(scale && n<100 ? 1 : 0))+' '+['B','KB','MB','GB'][scale];
}
function mergeResult(job) {
  return t(`新增 ${format(job.Added)} 场　·　更新 ${format(job.Updated)} 场`,
    `${format(job.Added)} added · ${format(job.Updated)} updated`);
}
function dataResult(job) {
  if(job.Action==='backup')return t('已备份至 backups 文件夹','Saved in backups')+'　·　'+count(job.Matches)+'　·　'+storageSize(job.Bytes);
  if(job.Action!=='apply')return '';
  if(job.Phase==='clean')return t(`已清理 ${job.Files} 个文件　·　释放 ${storageSize(job.Bytes)}`,`Removed ${job.Files} files · Freed ${storageSize(job.Bytes)}`);
  return (job.Phase==='restore'?t('恢复完成','Restored'):t('导入完成','Imported'))+'　·　'+mergeResult(job);
}

const fileDate = iso => new Date(iso).toLocaleString(t('zh-CN','en-GB'),{
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit',second:'2-digit',hourCycle:'h23',
});
function storagePanel(inv) {
  const saved=inv.Backups.reduce((s,f)=>s+f.Bytes,0);
  const items=[[t('战绩数据库','Database'),inv.Database,'#e7c287'],[t('对局缓存','Match cache'),inv.Details,'#6dc8de'],[t('本地备份','Backups'),saved,'#929ceb']];
  const total=inv.Database+inv.Details+saved;
  let start=0;
  const ring=items.filter(([,value])=>value).map(([,value,color])=>{
    const a=start;
    start+=value*360/total;
    return color+' '+a+'deg '+start+'deg';
  });
  const [size,unit]=storageSize(total).split(' ');
  return `<section class="panel space-panel">
    <div class="panel-title">${icon('disk')}<h2>${t('存储用量','Storage')}</h2></div>
    <div class="space-breakdown">
      <div class="space-ring" style="--ring:${ring.length?'conic-gradient('+ring.join(',')+')':'#263748'}">
        <b>${size}</b><small>${unit}</small>
      </div>
      <div class="space-key">${items.map(([name,value,color])=>`<div><i style="background:${color}"></i>${name}<b>${storageSize(value)}</b></div>`).join('')}</div>
    </div>
    <div class="data-foot"><span>${inv.Duplicates?t('可清理 ','Reclaimable ')+`<b>${storageSize(inv.Reclaimable)}</b>`:t('没有重复缓存','No duplicate files')}</span>
      <button class="text" data-manage="clean" ${inv.Duplicates?'':'disabled'}>${icon('bin')}${t('清理缓存','Clean cache')}</button>
    </div>
  </section>`;
}

function sourceRow(f,kind) {
  const restore=kind==='restore';
  return `<div class="file-row">
    ${icon(restore?'box':'history')}
    <time datetime="${esc(f.At)}">${fileDate(f.At)}</time>
    ${!restore?`<span>${f.Region}</span>`:!selected?`<span>${label({ID:f.Profile,Region:f.Region})}</span>`:''}
    <b>${restore?storageSize(f.Bytes):count(f.Matches)}</b>
    <button class="text" data-manage="${kind}" data-source="${f.ID}">${restore?t('恢复','Restore'):t('预览导入','Preview')}${icon('right')}</button>
  </div>`;
}
function backupsPanel(inv) {
  const n=inv.Backups.length;
  const title=t('打开备份文件夹','Open backups folder');
  return `<section class="panel backups-panel">
    <div class="panel-title">${icon('shield')}<h2>${t('备份与恢复','Backup & restore')}</h2>
      <button class="icon" title="${title}" aria-label="${title}" data-manage="folder">${icon('folder')}</button></div>
    ${n?`<div class="source-list">${inv.Backups.map(f=>sourceRow(f,'restore')).join('')}</div>`:
    `<div class="backup-empty"><div class="archive-emblem">${icon('box')}</div>
      <div><b>${t('暂无本地备份','No local backups')}</b><small>${inv.Matches?t('将所有年份保存为一个 ZIP 文件','Save all years in a single ZIP file'):t('可从已有 ZIP 文件恢复','Restore from an existing ZIP file')}</small></div></div>`}
    <div class="data-foot"><button class="secondary" data-manage="backup" ${inv.Matches?'':'disabled'}>${icon('save')}${t('创建备份','Create backup')}</button>
      <button class="text" data-manage="upload-restore">${icon('upload')}${t('从文件恢复','Restore from file')}</button></div>
  </section>`;
}

function dataPage(p) {
  const inv=state.Library;
  if(!inv||inv.Profile!==(selected||'')){
    if(state.Job?.Action==='library'&&state.Job.Status==='error')return `<button class="secondary" data-section="data">${t('重新读取','Reload')}</button>`;
    return `<div class="loading" role="status"><img src="/poro.webp" alt=""><p>${dataPhases().inventory}</p></div>`;
  }
  const hero=p?.Years[0]?.Heroes[0];
  const art=hero?'/art/'+hero.ID:'/opening.webp';
  const span=inv.Matches?[inv.First,inv.Last].filter((v,i,a)=>a.indexOf(v)===i).map(d=>d.replaceAll('-','.')).join('　–　'):'';
  const canSwitch=!p&&state.Profiles.length||!p?.Connected&&connected();
  let primary;
  if(p?.Connected)primary=`<button class="primary" data-action="scan">${icon('update')}${inv.Matches?t('增量更新','Sync new matches'):t('开始扫描','Start scan')}</button>`;
  else if(canSwitch)primary=`<button class="primary" data-section="profiles">${icon('profiles')}${t('选择档案','Select profile')}</button>`;
  else primary=`<button class="primary" data-action="refresh">${icon('update')}${state.Offline?t('刷新档案','Refresh library'):t('检测客户端','Check League')}</button>`;
  const recent=inv.Exports||[];
  const legacy=p?.Years.length&&!inv.Database;
  return `${lobbyGuide()}<div class="data-page">
    <section class="archive-band" style="--cover:url(${art})">
      <div class="eyebrow"><i></i>${t('本地战绩','Local history')}　/　${t('全部年份','All years')}</div>
      <div class="record-range">${inv.Matches?`<h2><strong>${format(inv.Matches)}</strong> ${t('场对局',inv.Matches===1?'match':'matches')}</h2>
        <span>${icon('years')}${span}</span>`:
        `<h2>${legacy?t('请先打开年度报告以迁移战绩','Open a report to migrate your history'):!p&&state.Profiles.length?t('选择要管理的档案','Select a profile'):t('暂无本地战绩','No local matches')}</h2>`}</div>
      <div class="actions">${primary}
        ${inv.Matches?`<button class="secondary" data-manage="upload-import">${icon('upload')}${t('导入历史','Import history')}</button>`:legacy?
        `<button class="secondary" data-section="years">${t('历年报告','Year archive')}</button>`:
        `<button class="secondary" data-manage="upload-restore">${icon('history')}${t('恢复备份','Restore backup')}</button>`}
      </div>
    </section>
    ${recentLink(p)}
    <div class="panels data-panels">${storagePanel(inv)}${backupsPanel(inv)}</div>
    ${inv.Matches?`<section class="panel imports-panel">
      <div class="panel-title">${icon('history')}<h2>${t('历史导出','Previous exports')}</h2><small>${t('本区 '+recent.length+' 份',recent.length+' in this region')}</small></div>
      ${recent.length?`<div class="source-list">${recent.map(f=>sourceRow(f,'import')).join('')}</div>`:
        `<p>${t('暂无历史导出','No previous exports')}</p>`}
    </section>`:''}
  </div>`;
}

function reviewDialog(title,content,action,accept,account=profile()) {
  const box=$('#review');
  box.innerHTML=`<div class="subhead"><h2 id="review-title">${title}</h2>
      <button class="icon" data-manage="cancel" aria-label="${t('关闭','Close')}">${icon('close')}</button></div>
    ${account?`<div class="review-owner">${icon('profile')}${label(account)}</div>`:''}
    ${content}
    <div class="actions"><button class="secondary" data-manage="cancel" autofocus>${action?t('取消','Cancel'):t('关闭','Close')}</button>
      ${action?`<button class="primary" data-manage="${action}">${accept}</button>`:''}
    </div>`;
  box.oncancel=null;
  box.showModal();
}
function reviewData(v) {
  showPreview(v);
  $('#review').oncancel=()=>request('discard',{Proof:v.Proof}).catch(lost);
}
function showPreview(v) {
  const who={ID:v.Profile,Region:v.Region};
  if(v.Action==='clean'){
    const summary=t(`${v.Files} 个重复文件`,`${v.Files} duplicate files`);
    return reviewDialog(t('清理缓存','Clean cache'),
      `<div class="file-impact"><b>${storageSize(v.Bytes)}</b>${summary}</div>
       <p>${t('仅删除已完整入库的对局副本。战绩、报告、备份和英雄素材均会保留。','Only remove copies verified against the database. Keep matches, reports, backups and champion assets.')}</p>`,
      v.Files?'confirm':'',t('确认清理','Remove copies'),who);
  }
  const restore=v.Action==='restore';
  const actions=v.NewProfile||v.Added||v.Updated||v.Social||v.Exclusions;
  const items=[[t('新增','New'),v.Added],[t('补全','Enriched'),v.Updated],[t('重复','Duplicates'),v.Unchanged]];
  const detail=actions?(v.NewProfile?t('将恢复为独立档案。','Recover this profile locally.'):t('仅补充缺失数据，保留已有战绩。','Keep existing games and fill gaps only.')):t('没有需要合并的战绩','No changes needed');
  const social=[v.Social?t('同时恢复社交回忆。','Restore shared memories too.'):'',v.Exclusions?t('同步排除记录。','Sync exclusions.'):''].join(' ');
  reviewDialog(restore?t('恢复预览','Restore preview'):t('导入预览','Import preview'),
    `<div class="merge-counts">${items.map(([name,value])=>`<div><b>${format(value)}</b>${name}</div>`).join('')}</div>
     <p>${detail} ${social}</p><p>${t('合并后共 ','After merge · ')}<b>${count(v.Total)}</b></p>`,
    actions?'confirm':'',restore?t('确认恢复','Restore'):t('确认导入','Import'),who);
}

function manageData(d) {
  const action=d.manage;
  const box=$('#review');
  if(box.open)box.close();
  if(action==='cancel')return box.oncancel?.();
  if(action==='confirm'){
    const v=state.Job.Preview;
    return run('apply',0,{Proof:v.Proof,Profile:v.Profile});
  }
  if(action==='backup')return reviewDialog(t('创建本地备份','Create a local backup'),
    `<div class="file-impact"><b>${count(state.Library.Matches)}</b>${t('全部年份','All years')}</div>
    <p>${t('ZIP 文件将保存到 backups 文件夹。备份未加密，可能包含好友和对手昵称，请妥善保管。','The ZIP is saved in backups. Keep it private. It is unencrypted and may include friend and opponent names.')}</p>`,
    'save',t('创建备份','Create backup'));
  if(action==='save'||action==='folder')return run(action==='save'?'backup':'folder',0,{Profile:selected||''});
  if(action==='upload-import')return reviewDialog(t('导入历史战绩','Import history'),
    `<p>${t('同时选择同一导出中的两个文件','Select both files from one export')}</p>
      <div class="file-spec">summary.json　+　players.csv</div>
      <p>${t('可一并选择 challenges.csv。至少一场本人对局需与档案一致。','Include challenges.csv if available. At least one personal match must overlap.')}</p>`,
    'pick',t('选择文件','Select files'));
  if(action==='pick')return $('#upload-history').click();
  if(action==='upload-restore')return $('#upload-backup').click();
  if(['clean','restore','import'].includes(action))return run('preview',0,{Profile:selected||'',Source:d.source||'',Kind:action});
}

function uploadData(event) {
  const input=event.target;
  const files=Array.from(input.files);
  input.value='';
  if(!files.length||pending)return;
  const restore=input.id==='upload-backup';
  const data=new FormData();
  data.set('profile',selected||'');
  let size=0;
  for(const file of files) {
    const field=restore?'backup.zip':file.name.toLowerCase();
    if(!restore&&!['summary.json','players.csv','challenges.csv'].includes(field))continue;
    if(data.has(field))return result({Status:'error',Problem:'source'});
    size+=file.size;
    data.set(field,file,field);
  }
  if(size>128*1024*1024||!restore&&(!data.has('summary.json')||!data.has('players.csv')))return result({Status:'error',Problem:'source'});
  return run('preview',0,data);
}
