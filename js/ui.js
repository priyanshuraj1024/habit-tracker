// Small shared UI helpers: toast message, text escaping, popover / bottom sheet, icons.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PATHS = {
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M8 7h7"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>', right: '<path d="M9.5 6l6 6-6 6"/>', down: '<path d="M6 9.5l6 6 6-6"/>',
  up: '<path d="M6 14.5l6-6 6 6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="2.6"/>',
};
export const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;

/** Redraw part of the page without it jumping: Safari scrolls up for a moment when the content is swapped. */
export function steady(fn) {
  const main = document.querySelector('main'), y = scrollY;
  main.style.minHeight = main.offsetHeight + 'px';
  fn();
  main.style.minHeight = '';
  if (Math.abs(scrollY - y) > 1) scrollTo(0, y);
}

/* ---------- toast, with an optional action such as Undo ---------- */
let toastTimer = null;
export function toast(text, label, fn) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(text)}</span>${label ? `<button>${esc(label)}</button>` : ''}`;
  if (label) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  t.hidden = false;
  t.classList.remove('in'); void t.offsetWidth; t.classList.add('in');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, label ? 5000 : 3200);
}

/** Two-tap buttons ("Delete" → "Tap again…"): forget the first tap after a few seconds. */
let armTimer = null;
export function disarmLater(fn) { clearTimeout(armTimer); armTimer = setTimeout(fn, 4500); }

/* ---------- popover: a box beside the thing you tapped; on phones, a sheet from the bottom ---------- */
let current = null;
export const popoverOpen = () => !!current;
export const isPhone = () => matchMedia('(max-width: 700px)').matches;

export function closePopover() {
  if (!current) return;
  const c = current; current = null;
  c.el.remove(); c.scrim.remove();
  document.removeEventListener('keydown', c.key, true);
  removeEventListener('resize', c.resize);
  visualViewport?.removeEventListener('resize', c.lift);
  c.back?.();
}

/** Opens `html` beside `anchor`. back = where focus goes afterwards. Returns { el, close }. */
export function popover(anchor, html, { label = '', back } = {}) {
  closePopover();
  const scrim = document.createElement('div'), el = document.createElement('div');
  scrim.className = 'scrim';
  el.className = 'pop';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label); el.tabIndex = -1;
  el.innerHTML = html;
  document.body.append(scrim, el);

  const sheet = isPhone(), width = innerWidth;
  if (!sheet) {
    // below the anchor, or above if there's no room; always inside the window
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, pad = 8;
    let top = r.bottom + 6;
    if (top + h > innerHeight - pad) top = Math.max(pad, r.top - h - 6);
    el.style.left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2), innerWidth - w - pad) + 'px';
    el.style.top = top + 'px';
  }
  // keep the sheet above the on-screen keyboard
  const lift = () => { if (sheet && visualViewport) el.style.setProperty('--kb', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px'); };
  const c = {
    el, scrim, lift, back,
    resize: () => { if (innerWidth !== width) closePopover(); }, // rotated or resized, not the keyboard opening
    key: e => {
      if (e.key === 'Escape') { e.preventDefault(); return closePopover(); }
      if (e.key !== 'Tab') return;
      const f = [...el.querySelectorAll('button, input, select, textarea')].filter(x => !x.disabled && x.offsetParent);
      const first = f[0], last = f.at(-1), a = document.activeElement;
      if (!el.contains(a) || (e.shiftKey ? a === first || a === el : a === last)) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
    },
  };
  scrim.addEventListener('click', closePopover);
  document.addEventListener('keydown', c.key, true);
  addEventListener('resize', c.resize);
  visualViewport?.addEventListener('resize', lift);
  current = c;
  el.focus({ preventScroll: true });
  return { el, close: closePopover };
}
/** Put the cursor in a box straight away on a computer; on touch screens, don't throw the keyboard up. */
export const focusField = i => { if (matchMedia('(hover: hover)').matches) { i.focus(); i.select?.(); } };
