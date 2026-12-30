// What goes inside a box when a day is done. Three kinds:
//   symbols   one small drawing in the middle of the box (cross, tick, heart…)
//   drawn     a sketch made fresh for every box, so no two look the same (scribble, shading…)
//   patterns  a repeating tile that fills the box at the same size on every screen (waves, dots…)

const SYMBOLS = {
  x:      '<path d="M4.5 4.5L15.5 15.5M15.5 4.5L4.5 15.5"/>',
  check:  '<path d="M4 10.5l3.8 4L16 5"/>',
  dot:    '<circle cx="10" cy="10" r="4.2" fill="currentColor" stroke="none"/>',
  circle: '<circle cx="10" cy="10" r="6.2"/>',
  slash:  '<path d="M4.5 15.5L15.5 4.5"/>',
  heart:  '<path d="M10 16s-6-3.6-6-8a3.2 3.2 0 0 1 6-1.6A3.2 3.2 0 0 1 16 8c0 4.4-6 8-6 8z" fill="currentColor" stroke="none"/>',
  star:   '<path d="M10 3l2.2 4.6 5 .6-3.7 3.4 1 5L10 14.100 5.500 16.600l1-5L2.800 8.200l5-.6z" fill="currentColor" stroke="none"/>',
  smile:  '<circle cx="10" cy="10" r="6.600"/><path d="M7.200 11.600c1.300 1.900 4.300 1.900 5.600 0M7.800 8v.3M12.200 8v.3"/>',
  flower: '<g fill="currentColor" stroke="none"><circle cx="10" cy="5.900" r="2.700"/><circle cx="13.900" cy="8.700" r="2.700"/><circle cx="12.400" cy="13.300" r="2.700"/><circle cx="7.600" cy="13.300" r="2.700"/><circle cx="6.100" cy="8.700" r="2.700"/></g>',
};
const STRETCHED = {
  fill:   '<rect width="20" height="20" fill="currentColor" stroke="none" opacity=".82"/>',
  hatch:  '<path d="M-2 6L6 -2M-2 11L11 -2M-2 16L16 -2M-2 21L21 -2M3 22L22 3M8 22L22 8M13 22L22 13" stroke-width="1.4" opacity=".9"/>',
};

/** A small random generator that always gives the same numbers for the same box, so sketches don't change when redrawn. */
function dice(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (a, b) => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6D2B79F5 | 0; return a + ((h ^ (h >>> 13)) >>> 0) / 4294967296 * (b - a); };
}
const f = n => +n.toFixed(1);
const P = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('');

/* each gets r(from, to) and draws in a 40 × 40 box that is stretched to the real one */
const DRAWN = {
  shade(r) { // loose diagonal shading that stops short of the edges
    let d = '';
    for (let k = 9 + r(-1, 1); k < 74; k += r(6.2, 8.6)) {
      const a = Math.max(3, k - 37), b = Math.min(37, k - 3);
      d += P([[a + r(-1.5, 1.5), k - a + r(-1.5, 1.5)], [b + r(-1.5, 1.5), k - b + r(-1.5, 1.5)]]);
    }
    return `<path d="${d}"/>`;
  },
  scratch(r) { // shading in both directions
    let d = '';
    for (let k = 12 + r(-2, 2); k < 72; k += r(9, 12)) {
      const a = Math.max(3, k - 37), b = Math.min(37, k - 3);
      d += P([[a + r(-1.5, 1.5), k - a + r(-1.5, 1.5)], [b + r(-1.5, 1.5), k - b + r(-1.5, 1.5)]]) + P([[40 - a + r(-1.5, 1.5), k - a + r(-1.5, 1.5)], [40 - b + r(-1.5, 1.5), k - b + r(-1.5, 1.5)]]);
    }
    return `<path d="${d}"/>`;
  },
  scribble(r) { // one line back and forth without lifting the pen
    const pts = []; let up = false;
    for (let k = 7; k < 76; k += r(4, 5.4)) { const a = Math.max(3, k - 37), b = Math.min(37, k - 3), x = up ? b : a; pts.push([x + r(-1.6, 1.6), k - x + r(-1.6, 1.6)]); up = !up; }
    return `<path d="${P(pts)}"/>`;
  },
  loops(r) { // a coil, the way you test a pen
    let d = `M3 ${f(r(24, 30))}`;
    for (let x = 6; x < 33; x += 6.2) d += `C${f(x + 8)} ${f(r(30, 37))} ${f(x + 9)} ${f(r(2, 7))} ${f(x + 1.5)} ${f(r(5, 9))}S${f(x - 2)} ${f(r(31, 36))} ${f(x + 6)} ${f(r(27, 32))}`;
    return `<path d="${d}"/>`;
  },
  marker(r) { // three broad highlighter strokes
    return `<g class="broad" opacity=".72">${[8.5, 20, 31.5].map(y => `<path d="M${f(r(4, 7))} ${f(y + r(-1, 1))}Q20 ${f(y + r(-2.4, 2.4))} ${f(r(33, 36))} ${f(y + r(-1, 1))}"/>`).join('')}</g>`;
  },
  brush(r) { // one zigzag with a fat brush
    return `<path class="broad" opacity=".85" d="${P([[5 + r(0, 2), 10 + r(-2, 2)], [34 + r(-2, 2), 7 + r(-2, 2)], [6 + r(-1, 2), 21 + r(-2, 2)], [35 + r(-2, 1), 19 + r(-2, 2)], [7 + r(-1, 2), 33 + r(-2, 2)], [34 + r(-2, 2), 31 + r(-2, 2)]])}"/>`;
  },
};

/* tiles: [width, height, drawing, line thickness compared with the pen] */
const wave = 'M-6 3.500q3-4.600 6 0t6 0t6 0t6 0';
const EVEN = ['back', 'cross', 'fine', 'bold', 'lines', 'upright', 'grid', 'wave', 'zigzag', 'weave', 'scales', 'bricks', 'checker']; // fitted to a whole number per box, so the days join up
const TILES = {
  back:    [8, 8, '<path d="M-2 -2L10 10M-2 6L2 10M6 -2L10 2"/>', .75],
  cross:   [8, 8, '<path d="M-2 -2L10 10M-2 6L2 10M6 -2L10 2M-2 10L10 -2M-2 2L2 -2M6 10L10 6"/>', .55],
  fine:    [4.500, 4.500, '<path d="M-1 5.500L5.500 -1M-1 1L1 -1M3.500 5.500L5.500 3.500"/>', .42],
  bold:    [12, 12, '<path d="M-3 15L15 -3M-3 3L3 -3M9 15L15 9"/>', 2.100],
  lines:   [10, 6, '<path d="M-1 3H11"/>', .75],
  upright: [6, 10, '<path d="M3 -1V11"/>', .75],
  grid:    [7, 7, '<path d="M-1 3.500H8M3.500 -1V8"/>', .55],
  wave:    [12, 7, `<path d="${wave}"/>`, .75],
  zigzag:  [10, 7, '<path d="M-2.500 7.500L2.500 1.500 7.500 7.500 12.500 1.500M-2.500 .5L2.500 -5.500 7.500 .5 12.500 -5.500M-2.500 14.500L2.500 8.500 7.500 14.500 12.500 8.500"/>', .7],
  weave:   [12, 12, '<path d="M1 2H5M1 4.500H5M7 8H11M7 10.500H11M7.800 1V5M10.300 1V5M1.800 7V11M4.300 7V11"/>', .6],
  dots:    [7, 7, '<circle cx="1.750" cy="1.750" r="1.150"/><circle cx="5.250" cy="5.250" r="1.150"/>', 'solid'],
  bubbles: [16, 16, '<circle cx="4.500" cy="5" r="3"/><circle cx="12" cy="11.500" r="2.500"/><circle cx="12" cy="3.500" r="1.200"/><circle cx="4" cy="12.500" r="1.300"/>', .5],
  scales:  [12, 12, '<path d="M0 0a6 6 0 0 0 12 0M-6 6a6 6 0 0 0 12 0M6 6a6 6 0 0 0 12 0M-6 -6a6 6 0 0 0 12 0M6 -6a6 6 0 0 0 12 0"/>', .55],
  bricks:  [14, 10, '<path d="M-1 0H15M-1 5H15M-1 10H15M3.500 0V5M10.500 5V10"/>', .55],
  honey:   [10.400, 18, '<path d="M5.200 0V3L0 6V12L5.200 15V18M5.200 3L10.400 6V12L5.200 15"/>', .55],
  checker: [9, 9, '<path d="M0 0h4.500v4.500H0zM4.500 4.500H9V9H4.500z"/>', 'solid'],
  plus:    [10, 10, '<path d="M2.500 .8V4.200M.8 2.500H4.200M7.500 5.800V9.200M5.800 7.500H9.200"/>', .6],
  rain:    [10, 12, '<path d="M3 1.500L2 5M8 7.500L7 11"/>', .75],
  confetti:[20, 20, '<path d="M3 3l2.500 1.500M12 2l-1 3M17 7l2 2M5 10l-2 2M10 10.500h3M16 14l-1.500 2.500M7 16l2 1.500M2 17.500v1"/>', .9],
  hearts:  [14, 14, '<path d="M3.500 6.300S.7 4.600.7 2.600a1.500 1.500 0 0 1 2.800-.8 1.500 1.500 0 0 1 2.800.8c0 2-2.800 3.700-2.800 3.700zM10.500 13.300s-2.800-1.700-2.800-3.700a1.500 1.500 0 0 1 2.800-.8 1.500 1.500 0 0 1 2.800.8c0 2-2.800 3.700-2.800 3.700z"/>', 'solid'],
  stars:   [14, 14, '<path d="M3.500 .3l.9 2.300 2.400.2-1.800 1.600.6 2.400-2.100-1.300-2.100 1.300.6-2.400L.2 2.800l2.400-.2zM10.500 7.300l.9 2.300 2.400.2-1.800 1.600.6 2.400-2.100-1.300-2.100 1.300.6-2.400-1.800-1.600 2.400-.2z"/>', 'solid'],
};

export const MARK_GROUPS = [
  ['Sketches', [['hatch', 'Sketch'], ['shade', 'Pencil shading'], ['scribble', 'Scribble'], ['scratch', 'Cross shading'], ['loops', 'Loops'], ['marker', 'Highlighter'], ['brush', 'Brush']]],
  ['Lines', [['fill', 'Solid'], ['back', 'Other way'], ['cross', 'Criss-cross'], ['fine', 'Fine lines'], ['bold', 'Bold stripes'], ['lines', 'Across'], ['upright', 'Upright'], ['grid', 'Grid'], ['wave', 'Waves'], ['zigzag', 'Zigzag'], ['weave', 'Basket']]],
  ['Shapes', [['dots', 'Dots'], ['bubbles', 'Bubbles'], ['scales', 'Fish scales'], ['bricks', 'Bricks'], ['honey', 'Honeycomb'], ['checker', 'Checks'], ['plus', 'Plus signs'], ['rain', 'Rain'], ['confetti', 'Confetti'], ['hearts', 'Hearts'], ['stars', 'Stars']]],
  ['Symbols', [['x', 'Cross'], ['check', 'Tick'], ['dot', 'Dot'], ['circle', 'Ring'], ['slash', 'Slash'], ['heart', 'Heart'], ['star', 'Star'], ['smile', 'Smile'], ['flower', 'Flower']]],
];
export const isSymbol = style => style in SYMBOLS || !(style in STRETCHED || style in DRAWN || style in TILES);

/** The filling for one habit: its own if it has one, otherwise the shared one. */
export const markFor = (s, id) => s.habitMarks?.[id] || s.mark;

/** The tiles become CSS masks, so they take each habit's colour. Rebuilt when the pen or the pattern size changes. */
let built = '';
export function buildPatterns(pen, size) {
  const key = pen + '|' + size; if (key === built) return; built = key;
  let el = document.getElementById('patterns');
  if (!el) { el = document.createElement('style'); el.id = 'patterns'; document.head.append(el); }
  el.textContent = Object.entries(TILES).map(([k, [w, h, art, line]]) => {
    const paint = line === 'solid' ? 'fill="#000"' : `fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round" stroke-width="${f(Math.max(.5, line * pen))}"`;
    const url = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 4}" height="${h * 4}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><g ${paint}>${art}</g></svg>`)}")`;
    const box = `${f(w * size)}px ${f(h * size)}px`;
    return `.pat-${k}{-webkit-mask-image:${url};mask-image:${url};-webkit-mask-size:${box};mask-size:${box}${EVEN.includes(k) ? ';-webkit-mask-repeat:round;mask-repeat:round;-webkit-mask-position:0 0;mask-position:0 0' : ''}}`;
  }).join('\n');
}

const REST = '<svg viewBox="0 0 20 20" aria-label="rest day" style="color:var(--grid)"><path d="M6 10H14"/></svg>';

/** status 1 = done, 2 = rest day. `seed` keeps a box's drawing the same every time it is shown. */
export function markSvg(status, seed, style, wobble) {
  if (status === 2) return REST;
  if (style in TILES) return `<i class="pat pat-${style}" role="img" aria-label="done"></i>`;
  if (style in DRAWN) return `<svg class="drawn" viewBox="0 0 40 40" preserveAspectRatio="none" aria-label="done">${DRAWN[style](wobble ? dice(seed) : (a, b) => (a + b) / 2)}</svg>`;
  if (style in STRETCHED) return `<svg viewBox="0 0 20 20" preserveAspectRatio="none" aria-label="done">${STRETCHED[style]}</svg>`;
  let tilt = '';
  if (wobble) {
    let h = 0;
    for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) % 997;
    tilt = ` style="transform:rotate(${(h % 15) - 7}deg) scale(${0.9 + (h % 7) / 50})"`;
  }
  return `<svg viewBox="0 0 20 20" aria-label="done"${tilt}>${SYMBOLS[style] || SYMBOLS.x}</svg>`;
}
