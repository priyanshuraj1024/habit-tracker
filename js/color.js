// Colour maths: keeps every colour you pick readable on whatever it sits on.

export const valid = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888';
const rgb = hex => { const n = parseInt(valid(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

/** How bright a colour looks, 0 (black) to 1 (white). Formula from the WCAG accessibility standard. */
export function luminance(c) {
  const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
}
/** Contrast between two colours, 1 (same) to 21 (black on white). */
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
export const isDark = c => luminance(c) < .22;
/** White text where it reads well on `bg`, otherwise near-black. */
export const inkOn = bg => contrast('#ffffff', bg) >= 3.5 ? '#ffffff' : '#141414';

const memo = new Map();
/** The colour itself if it reads well on `bg`; otherwise the nearest lighter or darker version that does. */
export function readable(color, bg, min = 3.6) {
  const key = color + bg + min;
  if (memo.has(key)) return memo.get(key);
  const c = valid(color), to = isDark(bg) ? '#ffffff' : '#000000';
  let out = c;
  for (let t = 0; t <= 1 && contrast(out = mix(c, to, t), bg) < min; t += .05);
  if (memo.size > 500) memo.clear();
  memo.set(key, out);
  return out;
}
