// Turns the saved settings into CSS variables on the page.
import { state } from './store.js?v=20261226003717';

const valid = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888';

/** Rough brightness 0-255, used to pick readable text on top of a colour. */
export function brightness(hex) {
  const n = parseInt(valid(hex).slice(1), 16);
  return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
}

export function applyTheme() {
  const s = state.settings, c = s.colors, root = document.documentElement.style;
  for (const k of ['desk', 'frame', 'card', 'ink', 'grid', 'accent', 'tab']) root.setProperty('--' + k, valid(c[k]));
  root.setProperty('--tabink', brightness(c.tab) > 140 ? '#1a1a1a' : '#ffffff');
  root.setProperty('--onDesk', brightness(c.desk) > 150 ? '#1a1a1a' : '#ffffff');
  root.setProperty('--nf', `'${s.nameFont}', cursive`);
  root.setProperty('--ns', s.nameSize + 'px');
  root.setProperty('--pen', s.pen);
  root.setProperty('--nc', { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[s.nameCase] || 'none');
  document.documentElement.style.colorScheme = brightness(c.card) < 100 ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', valid(c.frame));
}
