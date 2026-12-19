// Fixed public URLs only. Each row encodes 29 modules, leftmost in bit 28.
// Generated with qrcode-terminal's QRCode(3, M) in byte mode. No online encoder
// or report data is involved. Regenerate the rows if a destination changes.
const projectCodes = {
  en: {
    href: 'https://lolreport.pro/',
    rows: [
      0x1fdb377f, 0x10571a41, 0x17513d5d, 0x1749135d, 0x17517f5d, 0x10493d41,
      0x1fd5557f, 0x000fb000, 0x13fa8497, 0x01b59a36, 0x1e46b124, 0x089196f9,
      0x1de4ba41, 0x101ad4ff, 0x165b96d5, 0x138e2165, 0x0c605c28, 0x1b0bd316,
      0x1ff92309, 0x1aa54cec, 0x19d9f1fe, 0x001c4518, 0x1fd74f58, 0x10546910,
      0x175dcff9, 0x17530b82, 0x174b6837, 0x104cde5d, 0x1fd8ebc0,
    ],
  },
  zh: {
    href: 'https://lolreport.pro/?lang=zh',
    rows: [
      0x1fd9317f, 0x10541a41, 0x175b315d, 0x17431b5d, 0x1752775d, 0x104b3941,
      0x1fd5557f, 0x0002b400, 0x13f88897, 0x0a3f9636, 0x134cbd24, 0x11019af9,
      0x085bb241, 0x1cb3dcff, 0x08749ad5, 0x0a922565, 0x12665028, 0x1683df16,
      0x1f6d2309, 0x188f40ec, 0x1a54fdfe, 0x00184918, 0x1fdf4b58, 0x105d6910,
      0x175fd3f8, 0x17560b82, 0x174dbc37, 0x104b565d, 0x1fd0c3c0,
    ],
  },
  github: {
    href: 'https://github.com/zhiyuan-ni/lolreport',
    rows: [
      0x1fd7407f, 0x10560641, 0x1758f25d, 0x174c8b5d, 0x17591a5d, 0x10448841,
      0x1fd5557f, 0x0009d300, 0x13f57897, 0x192c26b6, 0x13662d34, 0x08283ae9,
      0x0078e061, 0x0d987c7f, 0x166d7bd5, 0x0b15c635, 0x00590788, 0x1eb82616,
      0x19c5ea19, 0x1a98b24c, 0x1e7999fe, 0x0013ad18, 0x1fdca358, 0x10568f12,
      0x175493f9, 0x175d7c81, 0x1744e5b7, 0x104f606d, 0x1fdec750,
    ],
  },
};

function projectDestinations(language) {
  const chinese = language === 'zh';
  return [
    { ...projectCodes[chinese ? 'zh' : 'en'], title: chinese ? '获取 LOLReport' : 'Get LOLReport', label: 'lolreport.pro' },
    { ...projectCodes.github, title: chinese ? '去 GitHub 加星' : 'Star on GitHub', label: 'github.com/zhiyuan-ni/lolreport' },
  ];
}

// Both SVG and canvas use the same path with a four-module clear margin.
function projectCodePath(rows) {
  let path = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < 29; x++) {
      if (row & (1 << (28 - x))) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    }
  });
  return path;
}

function projectLinks() {
  const items = projectDestinations(lang).map(({ href, title, label, rows }) =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 37 37" shape-rendering="crispEdges" aria-hidden="true">
        <rect width="37" height="37" fill="white"/><path fill="#091322" d="${projectCodePath(rows)}"/>
      </svg>
      <span><b>${title} <i aria-hidden="true">↗</i></b><small>${label.replace('/', '/<wbr>')}</small></span>
    </a>`).join('');
  return `<div class="project-links" role="group" aria-label="LOLReport">${items}</div>`;
}

// All exports use the 1080-wide design grid. Keep modules on whole pixels at 1x and 2x.
function drawProjectFooter(ctx, centerY, color, inset = 72, language = lang) {
  ctx.save();
  const tile = 148;
  const textWidth = 540 - inset - tile - 32;
  projectDestinations(language).forEach(({ title, label, rows }, index) => {
    const x = index ? 1080 - inset - tile : inset;
    const edge = index ? x - 20 : x + tile + 20;
    ctx.save();
    ctx.translate(x, centerY - tile / 2);
    ctx.scale(4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 37, 37);
    ctx.fillStyle = '#091322';
    ctx.fill(new Path2D(projectCodePath(rows)));
    ctx.restore();
    ctx.textAlign = index ? 'right' : 'left';
    ctx.fillStyle = color;
    ctx.font = '650 32px Outfit, "Microsoft YaHei UI", "PingFang SC", sans-serif';
    ctx.fillText(title, edge, centerY - 5, textWidth);
    ctx.font = '500 23px Outfit, sans-serif';
    ctx.fillText(label, edge, centerY + 34, textWidth);
  });
  ctx.restore();
}
