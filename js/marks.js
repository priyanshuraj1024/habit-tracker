// The little drawings that go inside a box when a day is done.

export const MARK_SHAPES = {
  x:      '<path d="M4.5 4.5L15.5 15.5M15.5 4.5L4.5 15.5"/>',
  slash:  '<path d="M4.5 15.5L15.5 4.5"/>',
  check:  '<path d="M4 10.5l3.8 4L16 5"/>',
  dot:    '<circle cx="10" cy="10" r="4.2" fill="currentColor" stroke="none"/>',
  circle: '<circle cx="10" cy="10" r="6.2"/>',
  fill:   '<rect width="20" height="20" fill="currentColor" stroke="none" opacity=".82"/>',
  hatch:  '<path d="M-2 6L6 -2M-2 11L11 -2M-2 16L16 -2M-2 21L21 -2M3 22L22 3M8 22L22 8M13 22L22 13" stroke-width="1.4" opacity=".9"/>',
  heart:  '<path d="M10 16s-6-3.6-6-8a3.2 3.2 0 0 1 6-1.6A3.2 3.2 0 0 1 16 8c0 4.4-6 8-6 8z" fill="currentColor" stroke="none"/>',
};

export const MARK_NAMES = [['x', 'Cross'], ['hatch', 'Sketch'], ['fill', 'Fill'], ['check', 'Tick'], ['dot', 'Dot'], ['circle', 'Ring'], ['slash', 'Slash'], ['heart', 'Heart']];

const REST = '<svg viewBox="0 0 20 20" aria-label="rest day" style="color:var(--grid)"><path d="M6 10H14"/></svg>';

/** status 1 = done, 2 = rest day. `seed` makes the hand-drawn wobble the same every time. */
export function markSvg(status, seed, style, wobble) {
  if (status === 2) return REST;
  const stretch = style === 'fill' || style === 'hatch';
  let tilt = '';
  if (wobble && !stretch) {
    let h = 0;
    for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) % 997;
    tilt = ` style="transform:rotate(${(h % 15) - 7}deg) scale(${0.9 + (h % 7) / 50})"`;
  }
  return `<svg viewBox="0 0 20 20" preserveAspectRatio="${stretch ? 'none' : 'xMidYMid meet'}" aria-label="done"${tilt}>${MARK_SHAPES[style] || MARK_SHAPES.x}</svg>`;
}
