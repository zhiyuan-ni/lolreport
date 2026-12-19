// Start from the original combined snapshot. A mode page replaces the top-level
// standings and builds in memory. Never serialize the running app or its DOM.
function anonymousSnapshot(source, start, language) {
  const {
    Year,
    Collection,
    Lab,
    Rankings,
    Roles,
    Offline,
    Art,
    ChampionArt,
    ChampionModels,
    Builds,
    Queues,
    Catalog,
  } = source;
  const stats = [
    'seconds',
    'won',
    'kills',
    'deaths',
    'assists',
    'damage',
    'taken',
    'pentas',
    'quadras',
    'gold',
    'spree',
    'topDamage',
    'placement',
  ];
  return {
    Anonymous: true,
    Simulated: source.Simulated === true || undefined,
    StartMode: start,
    Language: language,
    ...(source.Edition === 'full' || source.Edition === 'highlights' ? { Edition: source.Edition } : {}),
    Year,
    Collection,
    Lab,
    Rankings,
    Roles,
    Offline,
    Art,
    ChampionArt,
    ChampionModels,
    Builds,
    Queues,
    Catalog,
    Modes: source.Modes?.map(({ Key, Label, Names, Short, Rankings, Builds }) => ({
      Key,
      Label,
      Names,
      Short,
      Rankings,
      Builds,
    })),
    // Roster indexes are local to this file. Keep their order for duo and network pages.
    Contacts: source.Contacts?.map((p) => (p.friend ? { friend: true } : {})),
    Games: source.Games.map(({ q, date, hour, c, i, a, r, s, guests }) => ({
      q,
      date,
      hour,
      c,
      i,
      a,
      r: r && { a: r.a, e: r.e, c: r.c },
      guests: r && Array.isArray(guests) ? guests.filter(Number.isSafeInteger) : undefined,
      s: s && Object.fromEntries(stats.filter((key) => Number.isInteger(s[key])).map((key) => [key, s[key]])),
    })),
  };
}

function anonymousDocument(frame, source, start, language) {
  const [before, after] = frame;
  if (!before || !after || source.Anonymous) throw new Error('Missing private report template');
  const copy = anonymousSnapshot(source, start, language);
  // Keep catalog text inside the JSON script even when it contains markup.
  return [before, JSON.stringify(copy).replaceAll('<', '\\u003c'), after];
}

function saveAnonymousReport() {
  const frame = JSON.parse($('#share-frame').textContent);
  const source = JSON.parse($('#data').textContent);
  const parts = anonymousDocument(frame, source, view.Key, lang);
  const link = document.createElement('a');
  link.download = `LOLReport-${source.Year}-anonymous.html`;
  link.href = URL.createObjectURL(new Blob(parts, { type: 'text/html;charset=utf-8' }));
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  return link.download;
}

const shareTitle = () => t('分享完整报告', 'Share the full report');
function sharePanel() {
  if (data.Anonymous) return '';
  const total = data.Games.length;
  const summary = t(
    `${modeList.length === 1 ? modeName() : data.Edition ? modeName(everyMode) : '全部 ' + modeList.length + ' 种模式'} · ${count(total)}对局 · 离线可用`,
    `${modeList.length === 1 ? modeName() : data.Edition ? modeName(everyMode) : 'All ' + modeList.length + ' modes'} · ${count(total)} · Works offline`,
  );
  return `<section class="share-panel year-block">
    <div class="share-emblem" aria-hidden="true">
      <svg viewBox="0 0 84 96" stroke="currentColor" fill="none" stroke-width="2" stroke-linejoin="round">
        <path d="M22 13 3 19l17 72 54-13" opacity=".45"/>
        <path d="M19 6h37l19 19v55H19z" fill="var(--night)"/><path d="M56 6v19h19M29 22h15"/>
        <path d="M30 63V49m10 14V37m10 26V43m10 20V32" stroke-width="5"/>
        <path d="M28 70h38"/>
      </svg>
    </div>
    <div class="share-copy">
      <h2>${shareTitle()}</h2>
      <strong>${summary}</strong>
      <p>${t(
        '移除玩家昵称、账号标识和区服。保留对局日期、开局小时、战绩和代号化的组队记录。熟悉你战绩的人仍可能认出你。',
        'The copy omits player names, account IDs and region. It keeps dates, start hours, results and team history with aliases. Someone familiar with your games may still recognize you.',
      )}</p>
    </div>
    <div class="share-action">
      <button type="button" data-share-save>${glyph('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5')}${t('导出匿名版 HTML', 'Export anonymous HTML')}</button>
      <small role="status">${t('请保留原始报告供自己查看', 'Keep the original report private')}</small>
    </div>
  </section>`;
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-project-info]')) {
    showGuide('LOLReport', '', projectLinks(), 'share-dialog');
    return;
  }
  if (data.Anonymous) return;
  if (event.target.closest('[data-share-info]')) {
    showGuide(
      t('匿名版 HTML', 'Anonymous HTML'),
      '',
      sharePanel() + projectLinks(),
      'share-dialog',
    );
    return;
  }
  const button = event.target.closest('[data-share-save]');
  if (!button) return;
  const status = button.nextElementSibling;
  try {
    const file = saveAnonymousReport();
    status.textContent = t('已请求下载', 'Download requested') + ' · ' + file;
  } catch {
    status.textContent = t(
      '导出失败。请重试，切勿分享原始文件。',
      'Export failed. Try again and keep the original private.',
    );
  }
});
