// Turns the saved settings into the page's look (CSS variables + a few data attributes).
import { buildPatterns } from './marks.js?v=20261230235327';
import { state } from './store.js?v=20261230235327';
import { valid, inkOn, isDark, readable, mix } from './color.js?v=20261230235327';

const num = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };

/** Ready-made colour themes, in groups for the picker.
 *  desk = page background, frame = card header, card = paper, ink = text, grid = lines, accent = highlight, tab = month tabs */
const T = (name, desk, frame, card, ink, grid, accent, tab) => ({ name, desk, frame, card, ink, grid, accent, tab });
export const THEME_GROUPS = [
  ['Classic', {
    classic:    T('Classic',     '#a3765c', '#1a1a1a', '#ffffff', '#1a1a1a', '#8c8c8c', '#ff7a1a', '#ffffff'),
    fridge:     T('Fridge',      '#2c2f33', '#222222', '#eef0f2', '#222222', '#7f8790', '#ff8a1f', '#ffffff'),
    mono:       T('Mono',        '#e9e9e9', '#111111', '#ffffff', '#111111', '#b5b5b5', '#111111', '#ffffff'),
    kraft:      T('Kraft paper', '#c9a77c', '#4a3524', '#f3e6d0', '#3b2a1c', '#b39a7a', '#c4472d', '#fbf3e4'),
    notebook:   T('Notebook',    '#dfe7f2', '#24408e', '#ffffff', '#1f2d5a', '#a9b8d6', '#e63946', '#e3ebf8'),
    newspaper:  T('Newspaper',   '#d8d4cc', '#2b2b2b', '#f6f3ec', '#1e1e1e', '#a8a39a', '#b3261e', '#ece7dc'),
  }],
  ['Warm', {
    sunshine:   T('Sunshine',    '#ffcf3f', '#1d1d1d', '#ffffff', '#1d1d1d', '#999999', '#2f63d6', '#fff3c4'),
    sunset:     T('Sunset',      '#f47c5c', '#3a1d24', '#fff7f2', '#3a1d24', '#d9a596', '#7a3cff', '#ffe4d8'),
    terracotta: T('Terracotta',  '#c8694a', '#2f1d16', '#fbf3ee', '#2f1d16', '#c9a497', '#1f7a6d', '#f6e2d8'),
    peach:      T('Peach',       '#ffc6a8', '#5a2e1f', '#fffaf6', '#4a2619', '#e0b8a4', '#ff5a36', '#ffe8db'),
    honey:      T('Honey',       '#e8a33d', '#2e2210', '#fffbf0', '#2e2210', '#cdb58a', '#b8321f', '#fdf0cf'),
    coffee:     T('Coffee',      '#6f4e37', '#2a1d14', '#f7efe6', '#2a1d14', '#b9a08a', '#d98b3a', '#efe2d3'),
  }],
  ['Cool', {
    ocean:      T('Ocean',       '#0f4c6b', '#0a2436', '#f3f9fc', '#0a2436', '#87a6b8', '#ffc93c', '#e3f1f8'),
    sky:        T('Sky',         '#8fc9f2', '#14365a', '#ffffff', '#14365a', '#a3bfd8', '#ff7a59', '#e2f1fd'),
    ice:        T('Ice',         '#e6f1f6', '#1e3a4c', '#ffffff', '#1e3a4c', '#b4c9d4', '#2aa7c9', '#eef6fa'),
    lagoon:     T('Lagoon',      '#1aa6a0', '#0b3634', '#f2fbfa', '#0b3634', '#8fbdb9', '#ff6f59', '#d9f3f1'),
    denim:      T('Denim',       '#3b5b8c', '#16233a', '#f4f6fa', '#16233a', '#9aa8c0', '#f2b134', '#e1e8f3'),
    arctic:     T('Arctic',      '#c7d3dd', '#2d3a46', '#f8fafc', '#2d3a46', '#aab7c3', '#5b8def', '#e9eef3'),
  }],
  ['Nature', {
    forest:     T('Forest',      '#355c40', '#18291e', '#f5f8f2', '#18291e', '#8ea394', '#ff6b3d', '#e7efe3'),
    sage:       T('Sage',        '#a7b89a', '#2e3a28', '#f8faf5', '#2e3a28', '#a9b59f', '#c0612b', '#eaf0e3'),
    matcha:     T('Matcha',      '#c5d6a0', '#334022', '#fbfdf5', '#2c3a1c', '#b1c08f', '#7a4a2b', '#eef4dc'),
    desert:     T('Desert',      '#e0b98a', '#3d2a1a', '#fff9f0', '#3d2a1a', '#d2b591', '#2f7c8f', '#f6e7cf'),
    moss:       T('Moss',        '#4f5d2f', '#1f2512', '#f3f5ea', '#1f2512', '#a2ab86', '#e3a92a', '#e3e8d0'),
    blossom:    T('Blossom',     '#f6cad6', '#4b2c3a', '#fffafb', '#4b2c3a', '#dcb2c0', '#3f9b6e', '#fde6ec'),
  }],
  ['Pastel', {
    bubblegum:  T('Bubblegum',   '#f3b6cb', '#3b1f2b', '#fff8fb', '#3b1f2b', '#c99aab', '#ff3f86', '#ffe3ee'),
    lavender:   T('Lavender',    '#b7a8e6', '#2a2245', '#fbfaff', '#2a2245', '#a49cc4', '#ff8f5a', '#ece8ff'),
    mint:       T('Mint',        '#b8e8d2', '#1d3d31', '#f7fffb', '#1d3d31', '#9fcab7', '#ff6b8b', '#e2f7ed'),
    lilac:      T('Lilac',       '#d9c6f0', '#3b2a55', '#fdfaff', '#3b2a55', '#bfaed6', '#00a3a3', '#f1e8fb'),
    cotton:     T('Cotton candy','#bde0fe', '#4a3a6b', '#fffafd', '#3e3159', '#c4b5dd', '#ff6fa9', '#ffe1ef'),
    butter:     T('Butter',      '#fbe8a6', '#3d3522', '#fffdf4', '#3d3522', '#d8cba0', '#6c63ff', '#fdf4d0'),
  }],
  ['Dark', {
    midnight:   T('Midnight',    '#0b0d12', '#000000', '#171b23', '#e8ebf1', '#3b4352', '#8b7bff', '#262c38'),
    charcoal:   T('Charcoal',    '#1e1e1e', '#0f0f0f', '#2a2a2a', '#f0f0f0', '#4a4a4a', '#ff7a1a', '#3a3a3a'),
    deepspace:  T('Deep space',  '#0b1026', '#05081a', '#141a38', '#e6e9ff', '#343c6b', '#4fd1c5', '#202852'),
    neonnight:  T('Neon night',  '#0d0221', '#06010f', '#1a0b33', '#f4e9ff', '#3d2b66', '#ff2fd0', '#2a1550'),
    wine:       T('Wine',        '#2b0d16', '#160609', '#3a1520', '#f7e6ea', '#6b3a47', '#f2b84b', '#4d1d2a'),
    emerald:    T('Emerald night','#0b1f17', '#04110c', '#12302a', '#e3f5ec', '#2f5a4c', '#ffd166', '#1b4237'),
    blackboard: T('Blackboard',  '#2f3e35', '#1a231e', '#33463b', '#f2f2ea', '#6e8577', '#ffd84d', '#40564a'),
  }],
  ['Bold', {
    poppop:     T('Pop',         '#ffde59', '#111111', '#ffffff', '#111111', '#111111', '#ff3131', '#ffffff'),
    arcade:     T('Arcade',      '#1b1464', '#0a0733', '#ffffff', '#1b1464', '#8f8cc4', '#00e5ff', '#d9d7ff'),
    tomato:     T('Tomato',      '#e63b2e', '#1d1d1d', '#fffaf5', '#1d1d1d', '#b9a59c', '#1d1d1d', '#ffe3d6'),
    electric:   T('Electric',    '#2d00f7', '#0d004d', '#ffffff', '#0d004d', '#a39ce6', '#f20089', '#e6e2ff'),
    lime:       T('Lime',        '#c6f432', '#1a1a1a', '#ffffff', '#1a1a1a', '#a0a0a0', '#7b2ff7', '#f2ffd0'),
    royal:      T('Royal',       '#4b1d8f', '#1e0b3d', '#fbf8ff', '#1e0b3d', '#b2a2cf', '#f5b700', '#ece3fb'),
  }],
  ['Seasons', {
    spring:     T('Spring',      '#cde8b5', '#2f4a2a', '#fffef8', '#2f4a2a', '#b8cca6', '#ff7aa2', '#eef8e2'),
    summer:     T('Summer',      '#ffb347', '#123c69', '#fffdf6', '#123c69', '#d8c3a0', '#e94f37', '#fff0d1'),
    autumn:     T('Autumn',      '#a0522d', '#2e1a0f', '#fff8ef', '#2e1a0f', '#cfae8f', '#d9822b', '#f8e4cc'),
    winter:     T('Winter',      '#dce6ef', '#1c2b3a', '#ffffff', '#1c2b3a', '#b6c3cf', '#c0392b', '#eef3f8'),
    festive:    T('Festive',     '#1f5132', '#0e2618', '#fffaf2', '#1d2a20', '#b7b09f', '#c8102e', '#f4ead6'),
    diwali:     T('Diwali',      '#5b1a6e', '#2a0a33', '#fff8ec', '#2a0a33', '#cfb28f', '#ff9f1c', '#fde9c8'),
  }],
];
/** Every theme by key. */
export const PRESETS = Object.assign({}, ...THEME_GROUPS.map(([, g]) => g));

export const COLOR_FIELDS = [
  ['desk', 'Page background'], ['frame', 'Card header'], ['card', 'Card paper'], ['ink', 'Text'],
  ['grid', 'Grid lines'], ['accent', 'Highlight (today, month)'], ['tab', 'Month tabs'],
];

/** Fonts for habit names and the card title, in groups. [name, Google Fonts spec, size scale] */
export const FONT_GROUPS = [
  ['Handwriting', [
    ['Caveat', 'Caveat:wght@600;700'], ['Patrick Hand', 'Patrick+Hand'], ['Kalam', 'Kalam:wght@700'], ['Gochi Hand', 'Gochi+Hand'],
    ['Indie Flower', 'Indie+Flower'], ['Shadows Into Light', 'Shadows+Into+Light'], ['Architects Daughter', 'Architects+Daughter', .9],
    ['Gloria Hallelujah', 'Gloria+Hallelujah', .85], ['Covered By Your Grace', 'Covered+By+Your+Grace', 1.1], ['Reenie Beanie', 'Reenie+Beanie', 1.2],
    ['Just Another Hand', 'Just+Another+Hand', 1.25], ['Handlee', 'Handlee'], ['Coming Soon', 'Coming+Soon', .9], ['Schoolbell', 'Schoolbell'],
    ['Nanum Pen Script', 'Nanum+Pen+Script', 1.25], ['Sue Ellen Francisco', 'Sue+Ellen+Francisco', 1.15], ['Annie Use Your Telescope', 'Annie+Use+Your+Telescope'],
    ['Waiting for the Sunrise', 'Waiting+for+the+Sunrise'], ['Nothing You Could Do', 'Nothing+You+Could+Do', .85], ['Mynerve', 'Mynerve'],
    ['Edu SA Beginner', 'Edu+SA+Beginner:wght@600'], ['Short Stack', 'Short+Stack', .85], ['Itim', 'Itim'], ['Mali', 'Mali:wght@600', .9],
    ['Delius', 'Delius', .9], ['Neucha', 'Neucha'], ['Swanky and Moo Moo', 'Swanky+and+Moo+Moo'], ['Loved by the King', 'Loved+by+the+King', 1.1],
    ['Zeyada', 'Zeyada', 1.1], ['Homemade Apple', 'Homemade+Apple', .8], ['Rock Salt', 'Rock+Salt', .75],
  ]],
  ['Marker & fun', [
    ['Permanent Marker', 'Permanent+Marker'], ['Amatic SC', 'Amatic+SC:wght@700', 1.2], ['Luckiest Guy', 'Luckiest+Guy', .9], ['Bangers', 'Bangers'],
    ['Chewy', 'Chewy'], ['Fredericka the Great', 'Fredericka+the+Great', .9], ['Cabin Sketch', 'Cabin+Sketch:wght@700'], ['Rubik Doodle Shadow', 'Rubik+Doodle+Shadow', .9],
    ['Sedgwick Ave', 'Sedgwick+Ave'], ['Finger Paint', 'Finger+Paint', .85], ['Londrina Solid', 'Londrina+Solid'],
  ]],
  ['Script', [
    ['Dancing Script', 'Dancing+Script:wght@700'], ['Pacifico', 'Pacifico', .85], ['Satisfy', 'Satisfy'], ['Sacramento', 'Sacramento', 1.3],
    ['Kaushan Script', 'Kaushan+Script', .95], ['Yellowtail', 'Yellowtail', 1.05], ['Marck Script', 'Marck+Script'], ['Great Vibes', 'Great+Vibes', 1.2],
    ['Lobster', 'Lobster'], ['Cookie', 'Cookie', 1.15], ['Courgette', 'Courgette', .9], ['Allura', 'Allura', 1.25],
  ]],
  ['Clean', [
    ['Inter', 'Inter:wght@400;600;700', .85], ['Montserrat', 'Montserrat:wght@600;700;800', .8], ['Poppins', 'Poppins:wght@600', .85],
    ['Nunito', 'Nunito:wght@700', .85], ['Quicksand', 'Quicksand:wght@700', .85], ['Comfortaa', 'Comfortaa:wght@700', .8],
    ['Fredoka', 'Fredoka:wght@600', .9], ['Baloo 2', 'Baloo+2:wght@700', .9], ['Righteous', 'Righteous', .85], ['Oswald', 'Oswald:wght@600', .9],
    ['Bebas Neue', 'Bebas+Neue', 1.05], ['Playfair Display', 'Playfair+Display:wght@700', .85], ['Lora', 'Lora:wght@700', .85], ['DM Serif Display', 'DM+Serif+Display', .9],
  ]],
  ['Retro & typewriter', [
    ['Space Mono', 'Space+Mono:wght@700', .75], ['Courier Prime', 'Courier+Prime:wght@700', .8], ['Special Elite', 'Special+Elite', .8],
    ['VT323', 'VT323', 1.15], ['Press Start 2P', 'Press+Start+2P', .5], ['Silkscreen', 'Silkscreen', .7], ['Monoton', 'Monoton', .7],
    ['Bungee', 'Bungee', .75], ['Major Mono Display', 'Major+Mono+Display', .75],
  ]],
];
const FONT_URL = {}, FONT_SCALE = {};
for (const [, list] of FONT_GROUPS) for (const [name, spec, scale] of list) { FONT_URL[name] = spec; FONT_SCALE[name] = scale || 1; }
export const fontScale = f => FONT_SCALE[f] || 1;

/** Load Google Fonts on demand (one <link> per id). */
export function loadFonts(id, families) {
  const fams = [...new Set(families)].filter(f => FONT_URL[f]);
  const href = 'https://fonts.googleapis.com/css2?' + fams.map(f => 'family=' + FONT_URL[f]).join('&') + '&display=swap';
  let link = document.getElementById(id);
  if (!link) { link = document.createElement('link'); link.id = id; link.rel = 'stylesheet'; document.head.append(link); }
  if (link.href !== href) link.href = href;
}
export const loadAllFonts = () => FONT_GROUPS.forEach(([, list], i) => loadFonts('fonts-all-' + i, list.map(f => f[0])));

export function applyTheme() {
  if (state.user && !state.ready) return; // still opening: keep the remembered look
  const s = state.settings, c = s.colors, el = document.documentElement, r = el.style;
  for (const [k] of COLOR_FIELDS) r.setProperty('--' + k, valid(c[k]));
  // text colours are worked out from what they sit on, so any colour you pick stays readable
  const card = valid(c.card), accent = valid(c.accent);
  r.setProperty('--ink', readable(c.ink, card, 7));
  r.setProperty('--tabink', inkOn(valid(c.tab)));
  r.setProperty('--accentink', inkOn(accent));
  r.setProperty('--frameink', inkOn(valid(c.frame)));
  r.setProperty('--onDesk', inkOn(valid(c.desk)));
  r.setProperty('--accent-card', readable(accent, card));               // the highlight used as text on the card
  r.setProperty('--accent-frame', readable(accent, valid(c.frame)));    // ... and on the header
  r.setProperty('--danger', readable('#c0392b', card, 4.5));
  r.setProperty('--cardsolid', mix(valid(c.desk), card, num(s.paperAlpha, 60, 100, 100) / 100)); // see-through paper, as one flat colour
  loadFonts('fonts-used', [s.nameFont, s.headFont]);
  r.setProperty('--nf', `'${s.nameFont}', cursive`);
  r.setProperty('--hf', `'${s.headFont}', sans-serif`);
  // each font gets a size correction so every choice looks about the same size
  r.setProperty('--ns', (num(s.nameSize, 12, 34, 22) * fontScale(s.nameFont)).toFixed(1) + 'px');
  r.setProperty('--nc', { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[s.nameCase] || 'none');
  r.setProperty('--pen', num(s.pen, .8, 5, 2.2));
  buildPatterns(num(s.pen, .8, 5, 2.2), num(s.patSize, .5, 2.5, 1));
  el.dataset.wash = s.wash ? 'on' : 'off';
  r.setProperty('--lw', num(s.lineWidth, 0, 4, 1) + 'px');
  r.setProperty('--ls', ['solid', 'dashed', 'dotted'].includes(s.lineStyle) ? s.lineStyle : 'solid');
  r.setProperty('--gap', num(s.boxGap, 0, 10, 3) + 'px');
  r.setProperty('--rowh', num(s.rowHeight, 24, 56, 34) + 'px');
  r.setProperty('--cr', num(s.cardRadius, 0, 40, 18) + 'px');
  el.dataset.box = ['square', 'rounded', 'circle'].includes(s.boxShape) ? s.boxShape : 'square';
  el.dataset.bg = ['solid', 'gradient', 'dots', 'grid'].includes(s.bgStyle) ? s.bgStyle : 'solid';
  el.dataset.tabs = ['square', 'round', 'text'].includes(s.tabShape) ? s.tabShape : 'square';
  const pick = (v, list, d) => list.includes(v) ? v : d;
  el.dataset.months = pick(s.months, ['tabs', 'letters', 'bar', 'arrows', 'menu', 'big', 'plain', 'hidden', 'wheel', 'side', 'bottom', 'corner'], 'tabs');
  el.dataset.band = s.months === 'corner' && s.showHeader === false ? 'off' : 'on';
  el.dataset.shadow = pick(s.shadow, ['none', 'soft', 'strong', 'hard'], 'soft');
  el.dataset.outline = pick(s.outline, ['off', 'thin', 'thick'], 'off');
  r.setProperty('--ocolor', `var(--${pick(s.outlineColor, ['frame', 'ink', 'accent'], 'frame')})`);
  el.dataset.cw = pick(s.cardWidth, ['full', 'medium', 'narrow'], 'full');
  el.dataset.pad = pick(s.cardPad, ['compact', 'comfy', 'spacious'], 'comfy');
  el.dataset.tilt = String([-1, 0, 1].includes(+s.tilt) ? +s.tilt : 0);
  el.dataset.deco = pick(s.deco, ['none', 'pin', 'tape', 'magnet'], 'none');
  el.dataset.paper = pick(s.paper, ['plain', 'lined', 'dots', 'grid'], 'plain');
  r.setProperty('--palpha', num(s.paperAlpha, 60, 100, 100) + '%');
  el.dataset.glass = num(s.paperAlpha, 60, 100, 100) < 100 ? 'on' : 'off';
  el.dataset.header = pick(s.headerStyle, ['solid', 'gradient', 'stripes', 'light'], 'solid');
  el.dataset.talign = pick(s.titleAlign, ['left', 'center'], 'left');
  el.dataset.tcase = pick(s.titleCase, ['upper', 'none'], 'upper');
  r.setProperty('--tsize', num(s.titleSize, 12, 34, 17) + 'px');
  r.setProperty('--tspace', { tight: '.02em', normal: '.12em', wide: '.3em' }[s.titleSpacing] || '.12em');
  el.dataset.done = s.showDone === false ? 'off' : 'on';
  const cw = num(s.nameCol, 0, 400, 0);
  el.dataset.cnw = cw >= 80 ? 'fixed' : 'auto';
  r.setProperty('--cnw', cw + 'px');
  el.dataset.nwrap = s.nameWrap === 'wrap' ? 'wrap' : 'cut';
  el.dataset.layout = s.layout === 'cols' ? 'cols' : 'rows';
  r.colorScheme = isDark(card) ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', valid(c.desk));
  rememberLook(el);
}

/** Keep the finished look on this device; index.html puts it back before anything is drawn, so your colours never flash. */
let lastLook = '';
function rememberLook(el) {
  if (!state.ready) return;
  const { view, ...data } = el.dataset;
  const look = JSON.stringify({ css: el.style.cssText, data, font: document.getElementById('fonts-used')?.href, desk: valid(state.settings.colors.desk) });
  if (look === lastLook) return;
  lastLook = look;
  try { localStorage.setItem('ht.look', look); } catch {}
}
