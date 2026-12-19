// A step is one screen. Award numbers stay fixed when a shortlist is skipped.
const ceremony = $('#ceremony');
let presentations = [];
let awardSteps = [];
let awardPage = 0;
let podiumPosition = 0;
let awardTimer;

const cupIcon = () => glyph('M6 4h12v5a6 6 0 0 1-12 0V4ZM6 6H2q0 7 6 7m10-7h4q0 7-6 7M12 15v5m-5 1h10');
const ceremonyButton = () =>
  `<button class="ceremony-entry" data-ceremony aria-haspopup="dialog" aria-controls="ceremony">${cupIcon()}${ceremonyTitle()}</button>`;

function ceremonySequence(awards) {
  const steps = [{ phase: 'opening', number: 0, title: t('开场', 'Opening') }];
  awards.forEach((item, i) => {
    const number = i + 1;
    if (item.nominees.length > 1) steps.push({ phase: 'nominees', number, title: item.title });
    steps.push({ phase: 'winner', number, title: item.title });
  });
  steps.push({ phase: 'honors', number: awards.length + 1, title: t('荣誉榜', 'All awards') });
  return steps;
}

function awardResult(winner, tied) {
  return tied > 1 ? t(`${winner} · 并列 (${tied})`, `${winner} · ${tied}-way tie`) : winner;
}

function awardScene(item) {
  const art = item?.portrait && splash(item.portrait, null);
  return { art, cue: art ? 'dance' : 'idle' };
}

function nomineePortrait(entry) {
  const art = entry.portrait && splash(entry.portrait, null);
  if (art) return `<span class="nominee-art" style="--portrait:${sceneImage(art)};--focus:${imageFocus(art)}%"></span>`;
  if (entry.augment && data.Catalog['a' + entry.augment]?.[2]) return image('a', entry.augment);
  return glyph(medalPaths[entry.icon || 'star']);
}

function nominationLineup(item, number) {
  // Stage order depends on identity instead of score. Only the reveal gets metrics or a hero cue.
  const key = (n) => n.portrait || n.augment || n.icon;
  const order = [...item.nominees].sort((a, b) => String(key(a)).localeCompare(String(key(b)), 'en'));
  return `<div class="prize-label">${pad(number)} / ${pad(presentations.length)}　${t('本届提名', 'The nominees')}</div>
    <h2>${item.title}</h2>
    <div class="nominee-lineup">${order.map((n, i) => `
      <div class="nominee" style="--seat:${i}">
        <div class="nominee-panel" aria-hidden="true">${nomineePortrait(n)}</div>
        <b>${n.winner}</b>
      </div>`).join('')}</div>`;
}

function awardStat(metric) {
  // Keep the unit still. Only the numeric part enters the vertical reel.
  return metric.replace(/^([\d,]+)(?=\s)/, '<span>$1</span>');
}

// The award keeps its year-wide evidence. A shared podium can spotlight
// each winner separately, including those outside the three preview seats.
function winnerSpotlight(item, position) {
  const entry = item.joint[position];
  if (!entry) return item;
  const { rows, winner } = entry;
  const latest = rows[0], day = date(latest.date);
  let speech;
  if (item.key) {
    speech = item.tribute + ' ' + t(
      `${day} ${clock(latest)}，${winner}打出了并列最佳成绩。`,
      `You shared the top spot with ${winner} on ${day} at ${clock(latest)}.`,
    );
  } else if (item.placement) {
    speech = t(`${day}，你用${winner}打出了本年度的最佳名次。`,
      `You reached your best finish with ${winner} on ${day}.`);
  } else if (entry.augment) {
    speech = t(`你最近一次选中这枚强化符文，是 ${day} 和${awardChampion(latest)}一起上桥的那一局。`,
      `You last picked this augment on ${day}, playing ${awardChampion(latest)} on the bridge.`);
  } else if (entry.portrait) {
    speech = t(`从${date(rows.at(-1).date)}到${day}，你和${winner}一起打了 ${count(rows.length)}。`,
      `From ${date(rows.at(-1).date)} to ${day}, you played ${count(rows.length)} with ${winner}.`);
  } else speech = item.speech;
  return { ...item, ...entry, speech };
}

function sharedPodium(item, position) {
  if (item.tied < 2) return '';
  const button = (direction, label, arrow) =>
    `<button data-joint="${direction}" title="${label}" aria-label="${label}">${arrow}</button>`;
  return `<div class="shared-podium">
    ${button(-1, t('上一位获奖者', 'Previous winner'), prevArrow)}
    <b>${t('并列获奖', 'Joint winners')}　${pad(position + 1)} / ${pad(item.tied)}</b>
    ${button(1, t('下一位获奖者', 'Next winner'), nextArrow)}
  </div>`;
}

function presentationCopy(step, item) {
  if (step.phase === 'opening') {
    return `<div class="prize-label">${data.Year}　/　${escapeText(modeKicker())}</div>
      <h2>${ceremonyTitle()}</h2>
      <div class="prize-emblems" aria-hidden="true">${presentations.map((a) => glyph(medalPaths[a.icon])).join('')}</div>
      <p>${ceremonyOpening(presentations.length)}</p>`;
  }
  if (step.phase === 'nominees') return nominationLineup(item, step.number);
  if (item) {
    return `<div class="prize-label">${pad(step.number)}　/　${item.title}</div>
      <h2>${item.winner}</h2>
      <strong class="prize-stat">${awardStat(item.metric)}</strong>
      ${sharedPodium(item, podiumPosition)}
      <p>${item.speech}</p>
      <button data-evidence aria-haspopup="dialog">${t('查看获奖记录', 'View award records')} ${nextArrow}</button>`;
  }
  return `<div class="prize-label">${escapeText(modeName())}</div>
    <h2>${t('年度荣誉榜', 'Your honors')}</h2>
    <div class="prize-list">${awardSteps.map(({ phase, number }, i) => {
      if (phase !== 'winner') return '';
      const a = presentations[number - 1];
      return `<button data-present="${i}">${glyph(medalPaths[a.icon])}<span>${a.title}</span><b>${awardResult(a.winner, a.tied)}</b>${nextArrow}</button>`;
    }).join('')}</div>`;
}

function stageCenterpiece(phase, art) {
  if (phase === 'nominees') return '';
  const cup = art ? '<div class="prize-portrait"></div>' : $('#cup-template').innerHTML;
  return `<div class="cup-stage" aria-hidden="true">
      ${$('#marquee-template').innerHTML}${cup}
      ${phase !== 'opening' ? awardConfetti() : ''}
    </div>`;
}

function prizeActions(phase) {
  const end = awardSteps.length - 1;
  const final = phase === 'honors';
  const next = final ? t('重播典礼', 'Replay')
    : phase === 'opening' ? t('典礼开始', 'Begin ceremony')
    : phase === 'nominees' ? t('揭晓获奖者', 'Reveal winner')
    : awardPage === end - 1 ? t('查看荣誉榜', 'View honors') : t('下一项', 'Next award');
  return `<div class="prize-actions">
    <button class="prize-next" data-present="${final ? 0 : awardPage + 1}">${next} ${final ? glyph(medalPaths.retry) : nextArrow}</button>
    ${final ? `<button data-poster="honors" aria-haspopup="dialog">${posterTitle()}</button>` : ''}
    ${final ? vaultLink('cups') : ''}
    ${final || awardPage === end - 1
      ? `<button data-medals="all">${t('全部成就', 'Achievements')}</button>`
      : `<button data-present="${end}">${t('荣誉榜', 'All awards')}</button>`}
  </div>`;
}

function prizeNavigation(step) {
  const dots = awardSteps.map(({ number, title }, i) => {
    if (awardSteps[i - 1]?.number === number) return '';
    return `<button data-present="${i}" aria-label="${title}" title="${title}" ${number === step.number ? 'aria-current="step"' : ''}></button>`;
  }).join('');
  return `<button data-present="${awardPage - 1}" ${awardPage ? '' : 'disabled'} aria-label="${t('上一步', 'Previous')}">${prevArrow}</button>
    <div>${dots}</div>
    <button data-present="${awardPage + 1}" ${step.phase === 'honors' ? 'disabled' : ''} aria-label="${t('下一步', 'Next')}">${nextArrow}</button>`;
}

function playAwards(playing) {
  clearTimeout(awardTimer);
  awardTimer = undefined;
  const control = ceremony.querySelector('[data-award-play]');
  if (!control) return;
  const phase = awardSteps[awardPage].phase;
  playing = playing && phase !== 'honors' && !document.hidden;
  control.hidden = phase === 'honors';
  control.setAttribute('aria-pressed', String(playing));
  const label = playing ? t('暂停', 'Pause') : t('自动播放', 'Autoplay');
  control.innerHTML = (playing ? pauseShape : playShape) + `<span>${label}</span>`;
  control.title = label;
  control.setAttribute('aria-label', label);
  if (!playing) return;
  const delay = phase === 'winner' ? pageInterval() : 4400;
  awardTimer = setTimeout(() => {
    if (!ceremony.open || guide.open || popup.open || document.hidden) return playAwards(false);
    presentAward(awardPage + 1, true);
  }, delay);
}

function presentAward(index, autoplay = false, direction = 0) {
  const step = awardSteps[index];
  if (!step) return;
  awardPage = index;
  const { phase, number } = step;
  const award = presentations[number - 1];
  podiumPosition = direction ? (podiumPosition + direction + award.tied) % award.tied : 0;
  const item = phase === 'winner' ? winnerSpotlight(award, podiumPosition) : award;
  const stage = ceremony.querySelector('.ceremony-stage');
  const { art, cue } = awardScene(phase === 'winner' ? item : undefined);
  setScene(stage, art);
  stage.dataset.phase = phase;
  stage.dataset.cue = cue;
  const { strike, harmony } = chapterTiming(true);
  const reveal = motionEnabled() ? strike : 0;
  stage.style.setProperty('--reveal', reveal + 's');
  const sounds = { opening: 'opening', nominees: 'forward', winner: 'award', honors: 'finale' };
  soundCue(direction ? 'forward' : sounds[phase], reveal, harmony);

  const body = ceremony.querySelector('.ceremony-body');
  body.className = 'ceremony-body ' + phase;
  body.innerHTML = stageCenterpiece(phase, art) + `<div class="prize-copy">
      <div class="prize-citation">${presentationCopy(step, item)}</div>
      ${prizeActions(phase)}
    </div>`;
  const symbol = body.querySelector('.cup-symbol');
  if (symbol) {
    symbol.setAttribute('d', medalPaths[item?.icon || (phase === 'honors' ? 'star' : 'crown')]);
    body.querySelector('.cup-year').textContent = data.Year;
  }
  const stat = body.querySelector('.prize-stat span');
  if (stat && !direction && motionEnabled()) rollValue(stat, reveal * 1000, true);
  ceremony.querySelector('.ceremony-steps').innerHTML = prizeNavigation(step);
  ceremony.scrollTop = 0;
  playAwards(autoplay);
  if (ceremony.open && (!autoplay || phase === 'honors' || !ceremony.contains(document.activeElement))) {
    const focus = direction ? `[data-joint="${direction}"]` : '.prize-next';
    body.querySelector(focus).focus({ preventScroll: true });
  }
}

function openCeremony(winnerIndex, position = 0) {
  stopPlay();
  presentations = ceremonyAwards();
  awardSteps = ceremonySequence(presentations);
  ceremony.setAttribute('aria-label', ceremonyTitle());
  ceremony.innerHTML = `<div class="ceremony-stage">
    ${modeScenery()}
    <div class="house-lights" aria-hidden="true"><i></i><i></i></div>
    <div class="ceremony-bar">
      <b>${cupIcon()} ${data.Year} <span>${t('年度荣誉', 'Awards')}</span></b>
      <div>${escapeText(modeName())}</div>
      ${motionControl()}${modelControl()}${audioControl()}
      <button data-exit-ceremony aria-label="${t('关闭颁奖典礼', 'Close ceremony')}">${glyph('M6 6l12 12M6 18 18 6')}</button>
    </div>
    <div class="ceremony-body" aria-live="polite" aria-atomic="true"></div>
    <div class="ceremony-footer">
      <div class="ceremony-steps"></div>
      <button data-award-play></button>
    </div>
  </div>`;
  const target = awardSteps.findIndex((step) => step.phase === 'winner' && step.number === winnerIndex + 1);
  podiumPosition = 0;
  presentAward(target < 0 ? 0 : target, false, target < 0 ? 0 : position);
  ceremony.showModal();
  ceremony.querySelector('.prize-next').focus({ preventScroll: true });
}

function awardChoices(item) {
  // Individual evidence is scoped to a candidate. The original record also includes
  // every matching game when multiple champions share a single-game peak.
  const entries = item.joint.length > item.nominees.length ? item.joint : item.nominees;
  if (item.tied > 1 && (item.key || item.placement)) {
    const all = { winner: t('全部并列', 'All tied games'), metric: count(item.rows.length), rows: item.rows };
    return [...entries, all];
  }
  return entries;
}

function awardRecords(item) {
  if (item.medal) return showMedal(item.medal.id);
  const choices = awardChoices(item);
  const tabs = choices.length ? `<div class="award-records">${choices.map((n, i) => `
    <button data-candidate="${i}" aria-pressed="${i === podiumPosition}">
      ${n.won ? cupIcon() : ''}<span>${n.winner}</span><b>${n.metric}</b>
    </button>`).join('')}</div>` : '';
  showGuide(item.title, escapeText(modeName()), tabs + '<div class="highlight-list"></div><button class="social-more"></button>', 'highlights');
  function selectCandidate(candidate) {
    guide.querySelector('.guide-head h2').innerHTML = item.title + ' · ' + candidate.winner;
    guide.querySelector('.guide-head p').textContent = modeName() + ' · ' + count(candidate.rows.length);
    guide.querySelector('.highlight-list').replaceChildren();
    guideChampion(candidate.portrait);
    fillGames(candidate.rows, (g) => factCard(g, item.key));
    if (item.key === 'pentas') guideChampion(candidate.portrait, 'spell');
    guide.scrollTop = 0;
  }
  selectCandidate(choices[podiumPosition] || item);
  guide.querySelector('[data-candidate][aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
  const buttons = guide.querySelectorAll('[data-candidate]');
  for (const button of buttons) button.onclick = () => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
    selectCandidate(choices[Number(button.dataset.candidate)]);
  };
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-ceremony]')) openCeremony();
});
ceremony.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-award-play')) return playAwards(awardTimer === undefined);
  if (button.dataset.joint) return presentAward(awardPage, false, Number(button.dataset.joint));
  if (button.dataset.present !== undefined) return presentAward(Number(button.dataset.present));
  playAwards(false);
  if (button.hasAttribute('data-exit-ceremony')) ceremony.close();
  if (button.hasAttribute('data-evidence')) awardRecords(presentations[awardSteps[awardPage].number - 1]);
});
ceremony.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const index = {
    ArrowLeft: awardPage - 1,
    ArrowRight: awardPage + 1,
    Home: 0,
    End: awardSteps.length - 1,
  }[event.key];
  if (index !== undefined) {
    event.preventDefault();
    presentAward(index);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ceremony.open) playAwards(false);
});
ceremony.addEventListener('close', () => {
  if (ceremony.open) return;
  playAwards(false);
  clearCues();
  presentations = [];
  awardSteps = [];
  ceremony.replaceChildren();
});
