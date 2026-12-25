// Turns the saved settings into the page's look (CSS variables + a few data attributes).
import { state } from './store.js?v=20261226011833';

const valid = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888';
const num = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };

/** Rough brightness 0-255, used to pick readable text on top of a colour. */
export function brightness(hex) {
  const n = parseInt(valid(hex).slice(1), 16);
  return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
}

/** Ready-made colour themes. */
export const PRESETS = {
  classic:   { name: 'Classic',   desk: '#a3765c', frame: '#1a1a1a', card: '#ffffff', ink: '#1a1a1a', grid: '#8c8c8c', accent: '#ff7a1a', tab: '#ffffff' },
  fridge:    { name: 'Fridge',    desk: '#2c2f33', frame: '#222222', card: '#eef0f2', ink: '#222222', grid: '#7f8790', accent: '#ff8a1f', tab: '#ffffff' },
  ocean:     { name: 'Ocean',     desk: '#0f4c6b', frame: '#0a2436', card: '#f3f9fc', ink: '#0a2436', grid: '#87a6b8', accent: '#ffc93c', tab: '#e3f1f8' },
  forest:    { name: 'Forest',    desk: '#355c40', frame: '#18291e', card: '#f5f8f2', ink: '#18291e', grid: '#8ea394', accent: '#ff6b3d', tab: '#e7efe3' },
  bubblegum: { name: 'Bubblegum', desk: '#f3b6cb', frame: '#3b1f2b', card: '#fff8fb', ink: '#3b1f2b', grid: '#c99aab', accent: '#ff3f86', tab: '#ffe3ee' },
  sunshine:  { name: 'Sunshine',  desk: '#ffcf3f', frame: '#1d1d1d', card: '#ffffff', ink: '#1d1d1d', grid: '#999999', accent: '#2f63d6', tab: '#fff3c4' },
  lavender:  { name: 'Lavender',  desk: '#b7a8e6', frame: '#2a2245', card: '#fbfaff', ink: '#2a2245', grid: '#a49cc4', accent: '#ff8f5a', tab: '#ece8ff' },
  midnight:  { name: 'Midnight',  desk: '#0b0d12', frame: '#000000', card: '#171b23', ink: '#e8ebf1', grid: '#3b4352', accent: '#8b7bff', tab: '#262c38' },
  mono:      { name: 'Mono',      desk: '#e9e9e9', frame: '#111111', card: '#ffffff', ink: '#111111', grid: '#b5b5b5', accent: '#111111', tab: '#ffffff' },
};

export const COLOR_FIELDS = [
  ['desk', 'Page background'], ['frame', 'Card header'], ['card', 'Card paper'], ['ink', 'Text'],
  ['grid', 'Grid lines'], ['accent', 'Highlight (today, month)'], ['tab', 'Month tabs'],
];

const FONT_URL = {
  'Caveat': 'Caveat:wght@600;700', 'Permanent Marker': 'Permanent+Marker', 'Patrick Hand': 'Patrick+Hand', 'Kalam': 'Kalam:wght@700',
  'Gochi Hand': 'Gochi+Hand', 'Inter': 'Inter:wght@400;600;700', 'Montserrat': 'Montserrat:wght@600;700;800', 'Space Mono': 'Space+Mono:wght@700',
};
/** Load Google Fonts on demand (one <link> per id). */
export function loadFonts(id, families) {
  const fams = [...new Set(families)].filter(f => FONT_URL[f]);
  const href = 'https://fonts.googleapis.com/css2?' + fams.map(f => 'family=' + FONT_URL[f]).join('&') + '&display=swap';
  let link = document.getElementById(id);
  if (!link) { link = document.createElement('link'); link.id = id; link.rel = 'stylesheet'; document.head.append(link); }
  if (link.href !== href) link.href = href;
}
export const loadAllFonts = () => loadFonts('fonts-all', Object.keys(FONT_URL));

export function applyTheme() {
  const s = state.settings, c = s.colors, el = document.documentElement, r = el.style;
  for (const [k] of COLOR_FIELDS) r.setProperty('--' + k, valid(c[k]));
  r.setProperty('--tabink', brightness(c.tab) > 140 ? '#1a1a1a' : '#ffffff');
  r.setProperty('--accentink', brightness(c.accent) > 140 ? '#111111' : '#ffffff');
  r.setProperty('--onDesk', brightness(c.desk) > 150 ? '#1a1a1a' : '#ffffff');
  loadFonts('fonts-used', [s.nameFont, s.headFont]);
  r.setProperty('--nf', `'${s.nameFont}', cursive`);
  r.setProperty('--hf', `'${s.headFont}', sans-serif`);
  r.setProperty('--ns', num(s.nameSize, 12, 34, 22) + 'px');
  r.setProperty('--nc', { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[s.nameCase] || 'none');
  r.setProperty('--pen', num(s.pen, .8, 5, 2.2));
  r.setProperty('--lw', num(s.lineWidth, 0, 4, 1) + 'px');
  r.setProperty('--ls', ['solid', 'dashed', 'dotted'].includes(s.lineStyle) ? s.lineStyle : 'solid');
  r.setProperty('--gap', num(s.boxGap, 0, 10, 3) + 'px');
  r.setProperty('--rowh', num(s.rowHeight, 24, 56, 34) + 'px');
  r.setProperty('--cr', num(s.cardRadius, 0, 40, 18) + 'px');
  el.dataset.box = ['square', 'rounded', 'circle'].includes(s.boxShape) ? s.boxShape : 'square';
  el.dataset.bg = ['solid', 'gradient', 'dots', 'grid'].includes(s.bgStyle) ? s.bgStyle : 'solid';
  el.dataset.tabs = ['square', 'round', 'text'].includes(s.tabShape) ? s.tabShape : 'square';
  el.dataset.shadow = s.cardShadow ? 'on' : 'off';
  el.dataset.border = s.cardBorder ? 'on' : 'off';
  el.dataset.layout = s.layout === 'cols' ? 'cols' : 'rows';
  el.style.colorScheme = brightness(c.card) < 100 ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', valid(c.desk));
}
