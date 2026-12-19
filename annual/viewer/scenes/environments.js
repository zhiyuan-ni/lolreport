// Each illustration has a clear central area for either a splash or a live
// champion. The same scene can be mounted in several places without SVG IDs.
const modeScenery = (() => {
  const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
  const mirror = (art) => art + `<g transform="translate(1200 0) scale(-1 1)">${art}</g>`;
  const star = (x, y, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">
    <circle r="13" opacity=".14"/><path d="M0 -22Q1 -2 16 0Q1 2 0 22Q-1 2 -16 0Q-1 -2 0 -22Z"/>
  </g>`;
  const flecks = (n) => repeat(n, (i) =>
    `<circle cx="${(i * 383 + 26) % 1200}" cy="${(91 * i * i + 37 * i + 83) % 797}" r="${1 + i % 4 * .54}"/>`);
  const conifer = (x, y, size) => `<path transform="translate(${x} ${y}) scale(${size})"
    d="M0 0L-15 33L-7 30L-25 58L-12 54L-34 91L-4 85V104H4V85L34 91L12 54L25 58L7 30L15 33Z"/>`;

  function observatory() {
    const stars = [[116,239],[224,321],[298,277],[284,156],[411,118],[281,471],[216,556],
      [856,104],[926,210],[1036,309],[884,399],[947,503],[1037,534],[846,626]];
    return `<g fill="none" stroke="currentColor">
      <path d="M-30 590Q320 646 891 264Q1042 154 1260 142" opacity=".06" stroke-width="92"/>
      <path d="M-60 606Q270 659 888 267T1327 126" opacity=".21" stroke-dasharray="1 9" stroke-width="18"/>
      <path d="M38 579C413 702 1043 184 1140 69M98 426Q689 32 1158 307" opacity=".29"/>
      <path d="M116 239L224 321L298 277L284 156L411 118M298 277L281 471L216 556M856 104L926 210L1036 309L884 399L947 503L1037 534M947 503L846 626" stroke-width="1.6" opacity=".69"/>
    </g>
    <g fill="#e1f6ff" class="world-glimmer">${flecks(92)}</g>
    <g fill="var(--trim)">${stars.map(([x, y], i) => star(x, y, i % 3 === 1 ? 1 : .45)).join('')}</g>
    <g transform="translate(872 267) rotate(-26)" fill="currentColor">
      <circle r="33" opacity=".36"/><ellipse rx="65" ry="12" stroke="currentColor" fill="none" stroke-width="2.5"/>
      <path d="M-31 -11A33 33 0 0 1 32 -6Q9 -34 -31 -11"/>
    </g>`;
  }

  function foundry() {
    const core = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})">
      <path d="M0 -73L63 -37V37L0 73L-63 37V-37Z" stroke="var(--trim)" stroke-width="2" fill="var(--night)" fill-opacity=".72"/>
      <path d="M0 -60L52 -30V30L0 60L-52 30V-30Z" stroke="currentColor" fill="none" stroke-width="5" stroke-dasharray="42 18"/>
      <g class="world-glimmer">
        <path d="M0 -44L28 -20V20L0 44L-28 20V-20Z" fill="#6b63fc" stroke="#a9faff" stroke-width="2"/>
        <path d="M0 -44L12 -7L0 44L-12 7Z" fill="#dcfeff"/><path d="M0 -44L-12 7L-28 20V-20ZM12 -7L28 -20V20L0 44Z" fill="#71caff"/>
      </g></g>`;
    return mirror(`<g stroke="currentColor" fill="none">
      <path d="M599 21L277 208V590L599 776M599 56L303 226V568L599 741" opacity=".44" stroke-width="3"/>
      <path d="M0 117H115L246 196V353L130 420H20M0 140H111L225 210V347L116 409H0M0 470H142L277 390M0 554H170L227 520V460L277 430" stroke-width="2.5" opacity=".7"/>
      <path d="M40 620H118L231 553L335 616V728M102 95L179 140L267 89L391 160" stroke="var(--trim)" stroke-width="2"/>
      <circle cx="246" cy="325" r="6" fill="var(--trim)"/><circle cx="226" cy="210" r="5"/>
      <path d="M250 237L278 220V288L250 305ZM287 453L301 445V559L287 551Z" fill="currentColor" opacity=".43"/>
    </g>`) + core(277, 390, 1) + core(923, 390, 1) + core(342, 160, .54) + core(858, 640, .54);
  }

  function glacier() {
    return `<path d="M0 248Q168 87 449 194T1200 79L1200 140Q841 347 434 235T0 293Z" fill="#74f6e1" opacity=".13"/>
      <path d="M55 271Q167 157 441 223T1150 142" stroke="#a6ffed" stroke-width="3" opacity=".39" fill="none"/>
      <path d="M0 485L138 320L184 380L287 263L469 492L626 426L700 495L795 352L842 408L967 223L1200 493V740H0Z" fill="#2f6491" opacity=".5"/>
      <path d="M169 397L287 263L385 386L318 349L283 308L249 392L252 340ZM842 408L967 223L1112 391L1000 310L962 265L924 380L919 334Z" fill="#d2f3ff"/>
      <path d="M134 442L287 263L241 417L229 373ZM788 490L967 223L884 460L884 372Z" fill="#79c9ec" opacity=".61"/>
      ${mirror(`<g fill="var(--night)"><path d="M0 267L72 380L96 366L198 465L241 441L462 655L600 689V800H0Z"/>
        <path d="M0 269L98 366L198 465L241 441L311 509L234 468L187 488Z" fill="#99cce9"/>
        ${conifer(162, 316, 1.65)}${conifer(203, 376, 1.18)}${conifer(264, 428, .81)}
        <path d="M165 543L184 406L244 566L296 472L282 651Z" fill="#4a86bf"/><path d="M184 406L215 566L165 543ZM296 472L282 651L266 557Z" fill="#b4eaff"/>
      </g>`)}
      <g fill="#f3fcff" class="world-snow">${flecks(104)}</g>`;
  }

  function hall() {
    return mirror(`<g fill="currentColor">
      <path d="M264 497V264L405 127L600 28V62L428 146L295 273V497Z" opacity=".19"/>
      <path d="M267 302V265L404 129L600 29M296 292V277L432 147L600 64" stroke="currentColor" fill="none" stroke-width="2"/>
      <path d="M68 100L220 10V446L144 535L68 446Z" fill="#684324" opacity=".5"/>
      <path d="M84 94V431L144 506L204 431V25M127 245L144 192L161 245L144 298Z" fill="none" stroke="currentColor" stroke-width="3"/>
      <path d="M237 273H339L318 303V583L352 643H211L254 583V303Z" opacity=".23"/>
      <path d="M232 262H341L326 284H247ZM225 622H349L359 634H214ZM260 309L271 324V571L260 581Z"/>
      <path d="M247 294H325M250 597H327M286 301V574M301 301V574M140 647H411M114 669H440" fill="none" stroke="var(--trim)" stroke-width="2"/>
      <path d="M286 175L307 220L286 248L265 220ZM296 505L366 245L396 226L322 503Z" opacity=".32"/>
      <g fill="var(--trim)" class="world-glimmer">${star(286, 218)}${star(411, 129, .58)}</g>
    </g>`);
  }

  function valley() {
    return `<circle cx="851" cy="255" r="87" fill="#fff3ac" opacity=".37"/>
      <path d="M0 449Q144 381 227 276T449 354Q556 498 770 360L992 243L1200 429V737H0Z" opacity=".3" fill="currentColor"/>
      <path d="M0 254L143 331L222 317L327 427L528 479L663 554L918 321L962 348L1148 240L1200 355V745H0Z" fill="#245453"/>
      <path d="M874 245Q891 218 914 232Q927 206 953 213Q927 213 916 242Q899 225 874 245ZM268 214Q280 201 298 216Q313 197 329 205Q311 210 298 226Q282 209 268 214Z" fill="var(--night)"/>
      ${mirror(`<path d="M0 329L132 444L321 404L458 582L600 648V800H0Z" fill="#16342f"/>
        <path d="M203 418L321 404L427 541L332 499L313 432Z" fill="#69b197" opacity=".6"/>
        <g fill="#0c2821">${conifer(103, 205, 2.92)}${conifer(174, 237, 2.23)}${conifer(235, 324, 1.37)}
          ${conifer(271, 364, .69)}${conifer(338, 348, 1.15)}${conifer(305, 462, 1.98)}
        </g><path d="M0 450Q115 413 356 583L600 721V800H0Z" fill="var(--night)"/>
        <path d="M34 443Q219 478 367 589L287 555L236 549L183 511Z" fill="#7ace95" opacity=".38"/>`)}
      <g fill="#e4ff91" class="world-glimmer">${flecks(31)}</g>`;
  }

  function ring() {
    return `<g fill="none" stroke-width="4" stroke="currentColor">
      ${repeat(6, (i) => `<ellipse cx="600" cy="563" rx="${301 + i * 54}" ry="${65 + i * 21}"
        stroke="${i % 2 ? '#f078ff' : '#85deff'}" opacity="${i === 2 ? .95 : .49}"/>`)}
      <ellipse cx="600" cy="563" rx="409" ry="107" stroke-width="25" opacity=".18"/>
      <ellipse cx="600" cy="563" rx="501" ry="143" stroke-width="9" stroke-dasharray="3 9" opacity=".46"/>
    </g>${mirror(`<g transform="skewX(-11)">
      <path d="M205 469V263L405 146V483L279 496Z" fill="#9c4dfa" opacity=".22"/>
      <path d="M207 465V263L402 148V366M265 499V417L382 351M0 454L343 248" fill="none" stroke-width="4" stroke="#e898ff"/>
      <path d="M233 400V352L366 273V321Z" fill="#fc70d3" opacity=".7"/>
      <g fill="#a5faff" class="world-glimmer">${repeat(5, i => `<path transform="translate(${i * 25} ${-i * 15})" d="M239 364L257 353V369L239 380Z"/>`)}</g>
    </g>`)}`;
  }
  function stadium() {
    return mirror(`<path d="M56 96L249 139L510 635L319 624Z" fill="#ffe2c4" opacity=".14"/>
      <path d="M0 445L320 533L600 542V771H0Z" fill="#430f2a" opacity=".46"/>
      <path d="M0 448L320 536L600 545M0 484L320 564L600 575" fill="none" stroke="currentColor" stroke-width="4"/>
      <g transform="translate(101 127) rotate(15)">
        <path d="M0 0H212V80H0Z" fill="var(--night)" stroke="currentColor" stroke-width="3"/>
        <g fill="#fff6e5" class="world-glimmer">
          ${repeat(12, i => `<circle cx="${20 + i % 6 * 34}" cy="${23 + Math.floor(i / 6) * 34}" r="11"/>`)}
        </g>
      </g>
      <path d="M183 237L308 268V458L240 405L183 421Z" fill="#bf3956"/>
      <path d="M192 240V410L240 396L298 439V267M214 305L245 335L275 320M214 331L245 361L275 346" stroke="var(--trim)" stroke-width="4" fill="none"/>
      <path d="M33 463L316 547L599 558" fill="none" stroke="#fdd2c6" stroke-width="7" stroke-dasharray="4 11"/>`);
  }

  function atlas() {
    return `<g stroke="currentColor" fill="none">
      ${repeat(8, i => `<path transform="translate(0 ${i * 19})" opacity=".5"
        d="M19 97Q211 53 375 184T591 216C980 47 782 531 1180 330M0 322Q141 647 481 424T1197 641"/>`)}
      <path stroke="var(--trim)" stroke-width="3" stroke-dasharray="3 8" d="M38 550Q272 469 323 404T681 320Q883 312 932 184"/>
      <g transform="translate(281 341)">
        <circle r="90" stroke="var(--trim)" stroke-width="3"/><circle r="79" stroke-width="9" stroke-dasharray="1 9"/>
        <path d="M0 -110L20 -20L110 0L20 20L0 110L-20 20L-110 0L-20 -20Z" fill="var(--night)" stroke-width="2"/>
        <path d="M0 0V-110L20 -20ZM0 0H110L20 20ZM0 0V110L-20 20ZM0 0H-110L-20 -20Z" fill="var(--trim)"/>
      </g>
    </g><g fill="var(--trim)" class="world-glimmer">${star(932,184,1.3)}${star(281,341,.71)}</g>`;
  }

  function lightning() {
    return `<g transform="rotate(-24 600 400)">
      ${repeat(17, i => `<path d="M96 ${i * 50}h${220 + i % 4 * 112}M1104 ${i * 50}h-${356 - i % 3 * 56}"
        opacity=".66" stroke="currentColor" stroke-width="${1 + i % 4 * 2}"/>`)}
    </g><g fill="#ed5be8">
      ${mirror(`<path d="M313 73L173 391L267 352L167 583L369 255L249 305L388 73Z"/>
        <path d="M304 98L188 376L287 328L167 583L331 289L222 333L348 94Z" fill="var(--trim)"/>
        <path d="M188 172L204 84L268 106ZM224 600L313 436L362 587Z"/>`)}
    </g>`;
  }

  function thicket() {
    return mirror(`<path d="M0 0L122 16Q111 294 257 361Q168 217 368 65Q275 203 315 298Q344 186 538 164Q334 235 354 387T543 656Q307 558 287 435Q133 404 67 219Z" fill="#436936"/>
      <path d="M12 667Q84 464 265 392Q28 494 48 109Q88 399 333 401Q141 523 73 718Z" fill="#7fa455"/>
      <path d="M267 459Q367 410 433 571Q299 448 267 459M326 304Q389 207 492 258Q362 255 326 304" fill="currentColor"/>
      <g fill="#b9f385">
        ${repeat(8, i => `<path transform="translate(239 349) rotate(${i * 35 - 92}) translate(0 -128)"
          d="M0 0Q-48 -25 0 -81Q23 -23 0 0Z" opacity="${i % 3 === 0 ? .8 : .46}"/>`)}
      </g><g fill="#f3ffb0" class="world-glimmer">${star(223,226,.85)}${star(295,470,.51)}${star(334,354,.41)}</g>`);
  }

  function practice() {
    return `<g fill="var(--trim)" transform="translate(883 224)">
      <circle r="58"/><circle r="80" fill="none" stroke="var(--trim)" stroke-width="17" stroke-dasharray="3 18"/>
    </g>
    <path d="M849 305Q838 252 908 267Q943 149 1012 245Q1094 226 1093 305ZM69 266Q59 193 142 201Q187 84 268 205Q348 189 359 266Z" fill="#f9fcff" opacity=".46"/>
    <path d="M41 600Q136 432 493 533T1034 441L1178 731H70Z" fill="#8ce5cc" opacity=".54"/>
    <path d="M148 621L268 403L347 627M266 406L263 626" stroke="#9c7e58" stroke-width="18" fill="none"/>
    <g transform="translate(252 401) rotate(16) scale(.93 1)">
      <circle r="97" fill="var(--trim)"/><circle r="86" fill="#617bc5"/>
      <circle r="62" fill="#eaf7ff"/><circle r="40" fill="#ee7e67"/><circle r="16" fill="var(--trim)"/>
    </g>`;
  }

  function crossings() {
    return `<g stroke="currentColor" fill="none" transform="rotate(-25 600 400)">
      ${repeat(5, i => `<ellipse cx="600" cy="400" rx="${319 + i * 49}" ry="${153 + i * 28}"
        stroke-width="${i % 2 + 1}" stroke-dasharray="${i % 2 ? '3 6' : '0'}"/>`)}
    </g>
    <g class="world-glimmer" fill="var(--trim)">${flecks(38)}${star(293,216,1.5)}${star(913,529,1.2)}</g>
    <path d="M33 603L354 383L211 507L386 461L196 556ZM763 361L1041 82L933 233L1018 252Z" fill="currentColor" opacity=".55"/>`;
  }

  const worlds = {
    all: observatory, mayhem: foundry, ranked: hall, normal: valley, arena: ring, aram: glacier,
    bots: practice, urf: lightning, classic: atlas, clash: stadium, brawl: thicket, other: crossings,
  };
  return (key = view.Key) => {
    const world = Object.hasOwn(worlds, key) ? key : 'other';
    return `<svg class="mode-scenery" data-world="${world}" aria-hidden="true" focusable="false"
      viewBox="0 0 1200 800" fill="none" stroke-linejoin="round">${worlds[world]()}</svg>`;
  };
})();
