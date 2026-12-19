// Generate a reproducible fictional export. Refuse to overwrite any existing
// files. Run the normal recap builder on this directory afterwards.
const fs = require('node:fs');
const path = require('node:path');
const dir = process.argv[2];
if (!dir) throw new Error('Specify an empty directory for the fictional export');
fs.mkdirSync(dir, { recursive: true });
if (fs.readdirSync(dir).length) throw new Error('Expected an empty demo directory');
const write = (file, content) => fs.writeFileSync(path.join(dir, file), content, { flag: 'wx' });
let seed = 44;
function draw(n) {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return Math.floor(n * seed / 4294967296);
}

const seasons = [
  [2023, [0, 0, 0, 3, 5, 0, 0, 6, 8, 3, 0, 1], 53, [450]],
  [2025, [24, 19, 30, 21, 33, 36, 20, 42, 34, 17, 26, 22], 126, [420, 420, 420, 450, 450, 400]],
  [2026, [18, 30, 26, 28, 42, 47, 34, 29, 51, 35, 38, 15], 103, [450, 2400, 2400, 2400, 420, 1700]],
];
const social = {
  Names: ['Mistral', 'Marble', 'Willow', 'Fern', 'Marble', 'Nimbus'].map((name) => ({ friend: true, name })),
  Matches: {},
};
const rows = ['gameId,startUTC,role,champion,item0,item1,item2,item3,item4,item5,playerAugment1,playerAugment2,playerAugment3,playerAugment4,playerAugment5,playerAugment6,seconds,won,kills,deaths,assists,damage,taken,pentas,quadras,gold,spree,topDamage,placement,queue'];
let id = 100000;
for (const [year, months, main, modes] of seasons) {
  const others = [22, 53, 201, 111, 51, 81, 37, 85, 266, 18, 89, 222, 157, 238, 92, 267, 202, 7, 64, 15, 267, 99];
  for (const [month, n] of months.entries()) {
    for (let i = 0; i < n; i++) {
      id++;
      const day = 1 + Math.floor(i * (year === 2026 && month === 11 ? 14 : 27) / n);
      const hour = (year === 2026 ? 14 : 10) + draw(4) + (i % 2) * 4;
      const start = new Date(Date.UTC(year, month, day, hour, draw(60))).toISOString();
      const champion = draw(100) < 27 ? main : others[draw(others.length)];
      const queue = modes[draw(modes.length)];
      const seconds = i === 9 ? 185 : 810 + draw(950);
      const won = draw(100) < (year === 2026 ? 55 : 48);
      const kills = draw(18), assists = draw(31);
      rows.push([id, start, 'self', champion, 3111, 3089, '', '', '', '', queue === 2400 ? 1238 : '',
        '', '', '', '', '', seconds, i === 11 ? '' : +won, kills, draw(12), assists,
        draw(32000) + 7700, draw(31000) + 6600, 0, 0, 8300 + draw(7000), Math.min(kills, 3), 0,
        queue === 1700 ? (won ? 1 : 5) + draw(4) : '', queue].join(','));
      if (i % 17 === 0) continue;
      const a = [];
      if (draw(100) < (year === 2026 ? 36 : 24)) a.push(0);
      if (i % 5 === 1) a.push(year === 2026 ? 4 : 1);
      if (i % 6 === 2) a.push(2);
      if (i % 8 === 5) a.push(year === 2026 ? 3 : 5);
      if (queue === 1700) a.splice(1);
      social.Matches[id] = { a, e: [], c: a.map((j) => [61, 84, 89, 99, 517, 81][j]) };
    }
  }
}
write('summary.json', JSON.stringify({ Region: 'EUW1', Simulated: true }));
write('social.json', JSON.stringify(social));
write('players.csv', rows.join('\n') + '\n');
const target = 'LOLReport-2026.html#page=overview&amp;compare=1&amp;masked=1';
write('Compare.html', `<!doctype html><html lang="en"><meta charset="utf-8">
<title>LOLReport · Fictional comparison</title><meta http-equiv="refresh" content="0;url=${target}">
<a href="${target}">Open the simulated cross-year comparison</a></html>`);
