// Small shared UI helpers: toast message, text escaping, popover box.

let toastTimer = null;
export function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- popover: a small box that opens next to a tapped cell ---------- */
let current = null;

export function closePopover() {
  if (!current) return;
  const c = current; current = null;
  c.el.remove();
  document.removeEventListener('pointerdown', c.outside, true);
  document.removeEventListener('keydown', c.key, true);
  removeEventListener('resize', c.close);
  c.anchor?.focus?.({ preventScroll: true });
}

/** Opens `html` in a box beside `anchor`. Returns { el, close }. */
export function popover(anchor, html) {
  closePopover();
  const el = document.createElement('div');
  el.className = 'pop';
  el.setAttribute('role', 'dialog');
  el.innerHTML = html;
  document.body.append(el);

  // place below the anchor, or above if there's no room; keep inside the screen
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, pad = 8;
  let left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2), innerWidth - w - pad);
  let top = r.bottom + 6;
  if (top + h > innerHeight - pad) top = Math.max(pad, r.top - h - 6);
  el.style.left = left + 'px';
  el.style.top = top + 'px';

  const c = {
    el, anchor,
    close: closePopover,
    outside: e => { if (!el.contains(e.target)) closePopover(); },
    key: e => { if (e.key === 'Escape') { e.preventDefault(); closePopover(); } },
  };
  // wait a tick so the tap that opened it doesn't close it
  setTimeout(() => document.addEventListener('pointerdown', c.outside, true), 0);
  document.addEventListener('keydown', c.key, true);
  addEventListener('resize', c.close);
  current = c;
  return { el, close: closePopover };
}
