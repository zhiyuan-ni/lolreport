// Standalone SVG keeps the shelf, large exhibit and exported print identical.
// Each sculpture has a separate gradient namespace inside its own image.
const vaultStones = [
  ['#ffbd91', '#d48559', '#562518', '#291923'],
  ['#e7f2ff', '#85a6ca', '#2d4868', '#101f3c'],
  ['#ffdf89', '#eca43a', '#844026', '#38151a'],
  ['#99fff5', '#a69cff', '#584cbe', '#251e5e'],
  ['#8ce9ff', '#289fb2', '#155576', '#07233a'],
];

function vaultArtwork(entry, large = false) {
  const { kind, tint, icon, hero, level } = entry;
  const [light, mid, deep, shade] = vaultStones[tint];
  const metal = tint === 0 ? ['#6c3427', '#ffe4ba', '#e49460', '#91453a', '#ffbc87', '#783a2b'] :
    tint === 1 ? ['#475572', '#f9fcff', '#a7c7df', '#627c9a', '#e6fbff', '#495777'] :
    tint === 3 ? ['#8867cc', '#ccffff', '#9cdaf6', '#7664ca', '#ffe0fb', '#6ce1ea'] :
    ['#945122', '#fff0b5', '#f1b85e', '#905122', '#ffe097', '#b66625'];
  const gradient = (name, colors, direction = 'x2="0.88" y2="1"') =>
    `<linearGradient id="${name}" ${direction}>${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const gem = (x, y, size) => `<g transform="translate(${x} ${y}) scale(${size})">
    <path d="M0 -12 9 0 0 12 -9 0Z" fill="url(#rim)" stroke="#231b27" stroke-width=".7"/>
    <path d="M0 -9 6.2 0 0 9 -6.2 0Z" fill="url(#ice)"/>
    <path d="M0 -9 0 0 -6.2 0Z" fill="#fff" opacity=".8"/><path d="M0 0 6.2 0 0 9Z" fill="${deep}"/></g>`;
  const mirror = (shape) => shape + `<g transform="translate(240 0) scale(-1 1)">${shape}</g>`;
  const engraving = (y, size) => `<g transform="translate(${120 - size / 2} ${y - size / 2}) scale(${size / 24})"
    fill="none" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(0 1)" d="${medalPaths[icon]}" stroke="${shade}" stroke-width="2.4"/>
    <path d="${medalPaths[icon]}" stroke="url(#glow)" stroke-width="1.85"/></g>`;
  const orb = (y, r) => `<g transform="translate(120 ${y}) scale(${r / 60})">
    <circle r="61" fill="url(#rim)"/><circle r="56" fill="${shade}" stroke="url(#glow)" stroke-width="1"/>
    <circle r="52" fill="url(#face)" stroke="url(#rim)" stroke-width="2"/>
    <path d="M-50 0a50 50 0 0 1 98-13Q-32 -2 -39 31Z" fill="#fff" opacity=".08"/>
    <circle r="46" stroke="${light}" stroke-width="1.3" stroke-dasharray="1 7" opacity=".68" fill="none"/></g>`;
  let shape;
  if (kind === 'cups') {
    shape = mirror(`<path d="M71 54H30q0 52 65 80l-7-19Q49 95 43 66h28Z" fill="url(#rim)" stroke="#ffdc86" stroke-width="1.5"/>
      <path d="M37 60q6 41 54 62" fill="none" stroke="#743a19" stroke-width="2.8"/>
      <path d="M43 40 77 53 73 70Z" fill="url(#rim)"/>${gem(37, 60, .98)}`) +
      `<path d="M101 134Q120 171 78 187H162Q120 171 139 134Z" fill="url(#flute)"/>
       <path d="M56 42H184Q181 123 135 147H105Q59 123 56 42Z" fill="url(#flute)" stroke="url(#rim)" stroke-width="2.2"/>
       <path d="M68 61H172Q166 117 120 141 74 119 68 61Z" fill="url(#face)" stroke="url(#rim)" stroke-width="3"/>
       <path d="M53 38H187L180 53H60Z" fill="url(#rim)" stroke="#ffe8a3" stroke-width="1.4"/>
       <path d="M62 43H178M74 186H166" stroke="#835120" stroke-width="3"/>
       <path d="M96 143H144L138 153H102Z M72 184H168L181 214H59Z" fill="url(#rim)"/>
       <path d="M81 190H159L164 207H76Z" fill="url(#face)" stroke="#fed47f"/>
       <path d="M55 211H185L190 218H50Z" fill="url(#flute)"/>
       ${gem(120, 45, 1.5)}${gem(120, 148, 1.15)}${orb(94, 34)}${engraving(94, 40)}
       ${[93, 120, 147].map((x) => gem(x, 198, .59)).join('')}`;
  } else if (kind === 'cards') {
    const key = data.ChampionArt?.[hero];
    const scene = large && data.Art[key];
    const portrait = scene || data.Catalog['c' + hero]?.[2];
    const focus = scene ? imageFocus(key) : 50;
    const align = focus < 34 ? 'xMin' : focus > 66 ? 'xMax' : 'xMid';
    shape = `<path d="M120 8 151 22H192L202 32V191L187 206H161L120 232 79 206H53L38 191V32L48 22H89Z" fill="url(#rim)" stroke="url(#glow)" stroke-width="1.4"/>
      <path d="M120 15 150 28H186L196 38V183L181 199H157L120 223 83 199H59L44 183V38L54 28H90Z" fill="url(#face)" stroke="${shade}" stroke-width="2"/>
      ${portrait ? `<image x="49" y="34" width="142" height="144" preserveAspectRatio="${align}YMid slice" href="data:image/webp;base64,${portrait}"/>` : engraving(106, 76)}
      <path d="M48 33H192V179H48Z" fill="none" stroke="url(#rim)" stroke-width="2"/>
      ${mirror(`<path d="M40 77 40 24 95 24 64 37 53 46Z M40 144 61 171 89 179H43Z" fill="url(#rim)"/>
      <path d="M44 62 44 29 78 29 56 35Z" fill="${shade}"/>`)}
      ${gem(120, 25, 1.53)}
      ${Array.from({ length: 5 }, (_, i) => i < level ? gem(68 + i * 26, 189, .78) :
        `<path transform="translate(${68 + i * 26} 189)" d="M0 -6 5 0 0 6 -5 0Z" stroke="${mid}" fill="${shade}"/>`).join('')}
      ${gem(120, 210, .9)}`;
  } else if (kind === 'records') {
    shape = `<path d="M120 9 212 120 120 231 28 120Z" fill="url(#rim)"/>
      <path d="M120 22 199 120 120 218 41 120Z" fill="url(#face)" stroke="${shade}" stroke-width="3"/>
      ${mirror(`<path d="M120 35 71 112 57 120 75 132 120 205 27 120Z" fill="url(#flute)"/>
        <path d="M120 46 63 120 120 194 35 120Z" fill="url(#ice)"/>
        <path d="M70 96 10 120 70 144Z" fill="url(#rim)" stroke="#61381b"/>
        <path d="M66 107 22 120 66 133Z" fill="${deep}"/>${gem(40, 120, .82)}`)}
      ${orb(120, 63)}${engraving(120, 65)}${gem(120, 42, 1.57)}${gem(120, 198, 1.57)}`;
  } else {
    shape = mirror(`<path d="M93 134 45 220 77 209 87 233 115 147Z" fill="url(#face)" stroke="url(#rim)" stroke-width="2.5"/>
      <path d="M94 144 61 211 81 200 89 215 110 147Z" fill="url(#ice)"/>
      <path d="M72 59 12 39 22 78 39 95 24 90 38 122 60 136 43 132 61 164 93 174Z" fill="url(#rim)" stroke="${shade}" stroke-width="2"/>
      <path d="M65 70 20 48 30 72 69 102 37 88 71 128 44 119 76 151Z" fill="url(#ice)"/>
      <path d="M21 51 69 78 69 93Z M35 95 70 115 72 126Z M47 123 79 146 84 160Z" fill="url(#glow)"/>`) +
      `<path d="M120 10 147 36 182 46 188 78 206 110 186 143 179 168 144 183 120 211 96 183 61 168 54 143 34 110 52 78 58 46 93 36Z" fill="url(#rim)" stroke="url(#glow)" stroke-width="1.25"/>
      <circle cx="120" cy="111" r="73" fill="url(#flute)" stroke="${shade}" stroke-width="2"/>
      <circle cx="120" cy="111" r="68" fill="none" stroke="${deep}" stroke-width="4" stroke-dasharray="2 5"/>
      ${orb(111, 63)}${engraving(111, 67)}
      ${mirror(`<path d="M120 39 79 53 61 25 95 38 120 8Z" fill="url(#rim)"/>
       <path d="M120 40 90 46 75 35 95 41 120 19Z" fill="${deep}"/>${gem(48, 111, 1.08)}`)}
      ${gem(120, 31, 1.96)}${gem(120, 186, 1.65)}`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${large ? 600 : 240}" height="${large ? 600 : 240}" viewBox="0 0 240 240"><defs>
    ${gradient('rim', metal)}${gradient('flute', metal, 'x2="1" y2="0"')}
    ${gradient('ice', [light, mid, deep, light])}${gradient('glow', ['#fffdf3', light, '#fff3ce'])}
    <radialGradient id="face" cx=".35" cy=".2" r=".84"><stop stop-color="${mid}"/><stop offset=".48" stop-color="${deep}"/><stop offset="1" stop-color="${shade}"/></radialGradient>
    </defs>${shape}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
