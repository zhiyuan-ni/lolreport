// An album joins the static patch list to the player's entire year, including older IDs.
function albumOf(key, reference, totals = ranks[key]) {
  const counts = new Map(totals),
    ids = new Set(reference);
  const older = [...counts.keys()].filter((id) => !ids.has(id));
  const rows = [...reference, ...older]
    .map((id) => ({
      id,
      n: counts.get(id) || 0,
      current: ids.has(id),
      type: (key === 'a' ? data.Collection.Tiers[id] : data.Roles[id]) || 'unknown',
    }))
    .sort((a, b) => b.n - a.n || a.id - b.id);
  return {
    key,
    rows,
    older,
    total: ids.size,
    lit: counts.size - older.length,
    once: rows.filter((r) => r.n === 1).length,
  };
}
const albums = {
  c: albumOf('c', data.Collection.Champions),
  a: albumOf('a', data.Collection.Augments, group(mayhemGames, 'a')),
};
const albumTitle = (k) =>
  k === 'a' ? t('海克斯图鉴', 'Augment collection') : t('英雄图鉴', 'Champion collection');
const albumTypes = (k) =>
  k === 'a'
    ? {
        silver: t('白银', 'Silver'),
        gold: t('黄金', 'Gold'),
        prismatic: t('棱彩', 'Prismatic'),
        eventchoice: t('事件', 'Event'),
        unknown: t('未知', 'Unknown'),
      }
    : {
        fighter: t('战士', 'Fighter'),
        mage: t('法师', 'Mage'),
        marksman: t('射手', 'Marksman'),
        tank: t('坦克', 'Tank'),
        assassin: t('刺客', 'Assassin'),
        support: t('辅助', 'Support'),
        unknown: t('未知', 'Unknown'),
      };
const collectionButton = (k) =>
  `<button class="album-link" data-album="${k}" aria-haspopup="dialog">${albumTitle(k)} <span>${albums[k].lit} / ${albums[k].total}</span> ${nextArrow}</button>`;
const albumNumber = (album) =>
  `<div class="album-number"><strong>${album.lit}</strong> / ${album.total}<span>${pct(album.lit, album.total)}</span></div>`;
const albumScope = (k) =>
  k === 'a' ? t('海斗 16.24 清单', 'Mayhem patch 16.24') : t('16.24 英雄清单', 'Patch 16.24 roster');

function addChampionCollection(add) {
  const album = albums.c;
  const groups = Object.entries(albumTypes('c'))
    .map(([role, title]) => {
      const pool = album.rows.filter((x) => x.type === role && x.current);
      if (!pool.length) return '';
      const count = pool.filter((x) => x.n).length;
      return `<button data-album="c" data-type="${role}"><span>${title}</span><b>${count} / ${pool.length}</b><i><em style="width:${(100 * count) / pool.length}%"></em></i></button>`;
    })
    .join('');
  const missing = album.total - album.lit;
  add(
    'champions',
    splash(album.rows.find((row) => row.current && row.n)?.id, 'Ryze'),
    'collection',
    albumTitle('c'),
    t('你的英雄池', 'Your roster'),
    albumNumber(album) +
      line(
        missing
          ? t(
              `还有 <b>${missing}</b> 位英雄没在今年的记录里登场。`,
              `<b>${missing}</b> ${missing === 1 ? 'champion is' : 'champions are'} absent from your picks.`,
            )
          : t('图鉴全部点亮！', 'You filled the roster!'),
      ),
    albumPreview(album) +
      `<div class="class-coverage">${groups}</div>` +
      collectionButton('c'),
  );
}

const slotTotals = mayhemGames
  .flatMap((g) => g.a)
  .reduce((out, id) => {
    const tier = data.Collection.Tiers[id] || 'unknown';
    out[tier] = (out[tier] || 0) + 1;
    return out;
  }, {});
const maxSlots = Math.max(0, ...mayhemGames.map((g) => g.a.length));
const fullHands = mayhemGames.filter((g) => g.a.length === maxSlots && maxSlots > 0);
function addAugmentCollection(add) {
  if (!maxSlots) return;
  const album = albums.a;
  const tiers = Object.entries(albumTypes('a'))
    .filter(([type]) => slotTotals[type] || album.rows.some((r) => r.type === type))
    .map(([type, title]) => {
      const exemplar = album.rows.find((r) => r.type === type);
      return `<button data-album="a" data-type="${type}" data-view="collected" class="${type}">${image('a', exemplar.id)}<span>${title}<b>${fmt(slotTotals[type] || 0)}</b></span></button>`;
    })
    .join('');
  add(
    'augmentAlbum',
    'Heimerdinger',
    'collection',
    albumTitle('a'),
    t('点亮海克斯', 'Your augment hunt'),
    albumNumber(album) +
      line(
        t(
          `海斗 16.24 清单里还有 <b>${album.total - album.lit}</b> 种未点亮。`,
          `<b>${album.total - album.lit}</b> still unseen on the patch 16.24 Mayhem list.`,
        ),
      ),
    albumPreview(album) +
      `<div class="tier-choices">${tiers}</div>` +
      `<div class="album-tools">${collectionButton('a')}${maxSlots ? `<button class="text-action" data-hands>${t(`单局最多 ${maxSlots} 枚 · ${fullHands.length} 场`, `Most in one game · ${maxSlots} picks in ${count(fullHands.length)}`)} →</button>` : ''}</div>` +
      note(
        t(
          `共记录 ${group(mayhemGames, 'a').length} 种，其中 ${album.once} 种只在一场出现。`,
          `${group(mayhemGames, 'a').length} types recorded. ${album.once} appeared in just one game.`,
        ),
      ),
  );
}

function openAlbum(key, view = 'reference', type = 'all') {
  const a = albums[key],
    isAug = key === 'a',
    types = albumTypes(key);
  const groups = {
    reference: [t('版本清单', 'Patch list'), (r) => r.current],
    collected: [isAug ? t('已选', 'Picked') : t('已用', 'Played'), (r) => r.n > 0],
    missing: [t('未点亮', 'Unseen'), (r) => r.current && !r.n],
    once: [t('仅一场', 'One game'), (r) => r.n === 1],
  };
  if (a.older.length) groups.extra = [t('清单外', 'Other picks'), (r) => !r.current];
  const buttons = Object.entries(groups)
    .map(
      ([v, [title, test]]) =>
        `<button data-filter="${v}">${title} <span>${a.rows.filter(test).length}</span></button>`,
    )
    .join('');
  const search = t('搜索名称或 ID', 'Search by name or ID');
  const hint = isAug ? t('全部品质', 'All tiers') : t('全部定位', 'All roles');
  const select = Object.entries(types)
    .filter(([id]) => a.rows.some((r) => r.type === id))
    .map(([id, title]) => `<option value="${id}">${title}</option>`)
    .join('');
  const tools = `<div class="album-filters"><div class="album-tabs">${buttons}</div>
 <div class="album-fields"><input type="search" autocomplete="off" placeholder="${search}" aria-label="${search}"><select aria-label="${hint}"><option value="all">${hint}</option>${select}</select><span aria-live="polite"></span></div></div>`;
  showGuide(
    albumTitle(key),
    `${albumScope(key)} · ${a.lit} / ${a.total} · ${pct(a.lit, a.total)}`,
    `<div class="album-grid"></div>`,
    'album',
    tools,
  );
  const field = $('.album-fields input'),
    picker = $('.album-fields select');
  picker.value = type;
  const filter = () => {
    const q = field.value.trim().toLowerCase();
    guide.scrollTop = 0;
    guide
      .querySelectorAll('[data-filter]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === view)));
    const entries = a.rows.filter((r) => {
      if (!groups[view][1](r) || (picker.value !== 'all' && picker.value !== r.type)) return false;
      const entry = data.Catalog[key + r.id] || [];
      return [entry[0], entry[1], entry[3], String(r.id)].some((s) => s?.toLowerCase().includes(q));
    });
    $('.album-fields span').textContent = t(`${entries.length} 项`, `${entries.length} results`);
    if (key === 'c') guideChampion(entries.length === 1 ? entries[0].id : null);
    $('.album-grid').innerHTML =
      entries
        .map(({ id, n, type, current }) => {
          const name = label(key, id);
          const sub = n ? count(n) : t('未点亮', 'Unseen');
          return `<button class="collectible ${type}" ${!n ? 'disabled' : key === 'c' ? `data-memoir="${id}" aria-haspopup="dialog"` : `data-key="${key}" data-id="${id}"`} title="${name} · ${types[type]} · #${id}">
     ${image(key, id)}<b>${name}</b><span>${types[type]} · ${sub}</span>${current ? '' : `<i>${t('清单外', 'Other')}</i>`}</button>`;
        })
        .join('') || `<p>${t('没有符合筛选条件的记录。', 'No results match these filters.')}</p>`;
  };
  guide.querySelectorAll('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      view = b.dataset.filter;
      filter();
    }),
  );
  picker.addEventListener('change', filter);
  field.addEventListener('input', filter);
  filter();
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.album) openAlbum(d.album, d.view, d.type);
  if (button.hasAttribute('data-hands')) {
    showGuide(
      t('单场海克斯纪录', 'Most augments per game'),
      t(
        `每场 ${maxSlots} 枚 · 共 ${count(fullHands.length)}`,
        `${maxSlots} augments per game · ${count(fullHands.length)}`,
      ),
      `<div class="highlight-list">${fullHands.map(gameCard).join('')}</div>`,
      'highlights',
    );
  }
});
