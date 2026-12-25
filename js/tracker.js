// The tracker card: month tabs, the grid of days, marking boxes.
import { state, activeHabits, getEntry, setEntry, addHabit, canEdit, updateSettings, ensureYear } from './store.js?v=20261226003717';
import { MONTHS, WEEKDAY_LETTERS, dayStr, daysInMonth, today, pad } from './dates.js?v=20261226003717';
import { markSvg } from './marks.js?v=20261226003717';
import { toast, esc } from './ui.js?v=20261226003717';

const now = new Date();
const view = { y: now.getFullYear(), m: now.getMonth() };

let root, grid, scrolledFor = '';

const LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const UNLOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>';
const BOOK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M8 7h7"/></svg>';

export function mountTracker(el) {
  root = el;
  root.innerHTML = `
    <div class="card">
      <div class="band">
        <div class="ttl" id="ttl"></div>
        <div class="yr">
          <button class="icon-btn" id="yp" aria-label="Previous year">‹</button>
          <b id="yv"></b>
          <button class="icon-btn" id="yn" aria-label="Next year">›</button>
        </div>
        <button class="icon-btn lock" id="lock"></button>
        <div class="tabs" id="tabs" role="group" aria-label="Month"></div>
      </div>
      <div class="sheet scroll"><table class="g" id="grid"></table></div>
    </div>
    <p class="hint" id="hint"></p>
    <div class="month-sum" id="msum"></div>
    <div class="bottom-bar"><a class="study-btn" href="#study">${BOOK_ICON} Study mode</a></div>`;

  grid = root.querySelector('#grid');
  root.querySelector('#yp').onclick = () => go(view.y - 1, view.m);
  root.querySelector('#yn').onclick = () => go(view.y + 1, view.m);
  root.querySelector('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(view.y, +b.dataset.m); };
  root.querySelector('#lock').onclick = () => {
    updateSettings({ lockPast: !state.settings.lockPast });
    toast(state.settings.lockPast ? 'Locked: only today and the 2 days before can be changed' : 'Unlocked: you can change any past day');
  };

  // marking: click = done/clear, right-click or long-press = rest day
  let pressTimer = null, longPressed = false;
  grid.addEventListener('click', e => {
    if (longPressed) { longPressed = false; return; }
    if (e.target.closest('#addb')) return startAdd();
    const c = cellFrom(e);
    if (c) toggle(c, false);
  });
  grid.addEventListener('contextmenu', e => { const c = cellFrom(e); if (c) { e.preventDefault(); toggle(c, true); } });
  grid.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    const c = cellFrom(e, true);
    if (!c) return;
    pressTimer = setTimeout(() => { longPressed = true; toggle(c, true); navigator.vibrate?.(15); }, 550);
  });
  const cancel = () => clearTimeout(pressTimer);
  grid.addEventListener('pointerup', cancel);
  grid.addEventListener('pointercancel', cancel);
  grid.addEventListener('pointerleave', cancel);
  grid.addEventListener('scroll', cancel, true);
}

function go(y, m) {
  view.y = y; view.m = m;
  renderTracker();
  ensureYear(y);
}

/** Find which habit/day was tapped. Explains why when the day can't be changed. */
function cellFrom(e, quiet) {
  const td = e.target.closest('td.c');
  const tr = td?.closest('tr[data-h]');
  if (!tr) return null;
  const day = dayStr(view.y, view.m, +td.dataset.d);
  if (!canEdit(day)) {
    if (!quiet) toast(day > today() ? "That day hasn't happened yet" : 'This day is locked. Tap the lock on the card to unlock past days.');
    return null;
  }
  return { habit: tr.dataset.h, day };
}

function toggle({ habit, day }, rest) {
  const cur = getEntry(habit, day)?.status || 0;
  setEntry(habit, day, rest ? (cur === 2 ? 0 : 2) : (cur === 1 ? 0 : 1));
}

function startAdd() {
  const th = grid.querySelector('#addb').parentElement;
  th.innerHTML = '<input id="newh" maxlength="60" placeholder="New habit…" aria-label="New habit name" autocomplete="off">';
  const input = th.querySelector('input');
  input.focus();
  let done = false;
  const finish = save => {
    if (done) return; done = true;
    const v = input.value.trim();
    input.remove(); // must leave the page before re-rendering (see renderTracker's typing guard)
    if (save && v) addHabit(v); else renderTracker();
  };
  input.onkeydown = e => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); };
  input.onblur = () => finish(true);
}

/** Builds the table. Also used by Settings for the live preview. */
export function gridHTML({ y, m, habits, get, rows, live, days }) {
  const s = state.settings, n = days || daysInMonth(y, m), t = today();
  const cols = [];
  let h = `<colgroup><col class="cn">${'<col>'.repeat(n)}<col class="ct"></colgroup><thead><tr><th class="hn" scope="col">Habit</th>`;
  for (let d = 1; d <= n; d++) {
    const wd = new Date(y, m, d).getDay(), ds = dayStr(y, m, d);
    const c = { we: s.weekends && (wd === 0 || wd === 6), td: s.highlightToday && ds === t, ro: live && !canEdit(ds), fu: ds > t };
    cols[d] = c;
    h += `<th scope="col" class="${c.we ? 'we ' : ''}${c.td ? 'td' : ''}">${d}${s.weekdays ? `<i>${WEEKDAY_LETTERS[wd]}</i>` : ''}</th>`;
  }
  h += '<th class="tot" scope="col">Done</th></tr></thead><tbody>';

  for (const x of habits) {
    let count = 0, cells = '';
    for (let d = 1; d <= n; d++) {
      const st = get(x.id, d), c = cols[d];
      if (st === 1) count++;
      cells += `<td class="c${c.we ? ' we' : ''}${c.td ? ' td' : ''}${c.ro ? ' ro' : ''}${c.fu && live ? ' fu' : ''}" data-d="${d}">${st ? markSvg(st, x.id + d, s.mark, s.wobble) : ''}</td>`;
    }
    h += `<tr data-h="${esc(x.id)}" style="--hc:${esc(x.color)}"><th class="nm" scope="row"><span class="hname">${esc(x.name)}</span></th>${cells}<td class="tot">${count || ''}</td></tr>`;
  }

  const blanks = Math.max(live ? 1 : 0, rows - habits.length);
  for (let i = 0; i < blanks; i++) {
    let cells = '';
    for (let d = 1; d <= n; d++) { const c = cols[d]; cells += `<td class="c${c.we ? ' we' : ''}${c.td ? ' td' : ''}"></td>`; }
    h += `<tr class="blank"><th class="nm">${live && i === 0 ? '<button class="add" id="addb">+ Add a habit</button>' : ''}</th>${cells}<td class="tot"></td></tr>`;
  }
  return h + '</tbody>';
}

export function renderTracker() {
  if (!root || root.hidden) return;
  if (document.activeElement?.id === 'newh') return; // don't wipe a habit name being typed
  const { y, m } = view, s = state.settings, ym = `${y}-${pad(m + 1)}`;
  const habits = activeHabits();

  root.querySelector('#ttl').textContent = s.title || 'Habit tracker';
  root.querySelector('#yv').textContent = y;
  root.querySelector('#tabs').innerHTML = MONTHS.map((n, i) => `<button data-m="${i}" aria-pressed="${i === m}">${n}</button>`).join('');

  const lock = root.querySelector('#lock');
  lock.innerHTML = (s.lockPast ? LOCK_ICON : UNLOCK_ICON) + `<span>${s.lockPast ? 'Locked' : 'Unlocked'}</span>`;
  lock.setAttribute('aria-pressed', String(s.lockPast));
  lock.title = s.lockPast ? 'Only today and the 2 days before can be changed. Tap to unlock.' : 'Any past day can be changed. Tap to lock.';

  grid.innerHTML = gridHTML({ y, m, habits, rows: s.rows, live: true, get: (id, d) => getEntry(id, `${ym}-${pad(d)}`)?.status || 0 });

  // on small screens, bring today's column into view when a month is first shown
  if (scrolledFor !== ym) {
    scrolledFor = ym;
    const sheet = root.querySelector('.sheet'), th = grid.querySelector('thead th.td');
    sheet.scrollLeft = th && sheet.scrollWidth > sheet.clientWidth ? Math.max(0, th.offsetLeft - sheet.clientWidth * 0.6) : 0;
  }

  root.querySelector('#hint').textContent = habits.length
    ? 'Tap a box to mark it, tap again to clear. Right-click or long-press for a rest day: it won\'t break your streak.'
    : 'Tap "+ Add a habit" on the card to write your first habit.';

  // this month's totals under the card
  const n = daysInMonth(y, m), t = today(), curYm = t.slice(0, 7);
  const last = ym < curYm ? n : ym > curYm ? 0 : +t.slice(8);
  root.querySelector('#msum').innerHTML = habits.map(h => {
    let done = 0, rest = 0;
    for (let d = 1; d <= last; d++) {
      const st = getEntry(h.id, `${ym}-${pad(d)}`)?.status;
      if (st === 1) done++; else if (st === 2) rest++;
    }
    const possible = last - rest, pct = possible ? Math.round(done / possible * 100) : 0;
    return `<div class="ms" style="--hc:${esc(h.color)}"><b>${done}<small> / ${possible}</small></b><span>${esc(h.name)} · ${pct}% in ${MONTHS[m]}</span></div>`;
  }).join('');
}
