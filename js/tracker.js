// The tracker card: month tabs, the grid of days, marking boxes, notes.
import { state, activeHabits, getEntry, setEntry, setAmount, isDone, getNote, setNote, addHabit, canEdit, ensureYear, inkOf } from './store.js?v=20261230002557';
import { MONTHS, WEEKDAY_LETTERS, dayStr, daysInMonth, today, pad, toDate, addDays } from './dates.js?v=20261230002557';
import { markSvg } from './marks.js?v=20261230002557';
import { toast, esc, popover, closePopover } from './ui.js?v=20261230002557';

const now = new Date();
const view = { y: now.getFullYear(), m: now.getMonth() };

let root, grid, scrolledFor = '';

const BOOK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M8 7h7"/></svg>';
const PRINT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg>';
const NOTE_ICON = '<svg viewBox="0 0 20 20" aria-label="has a note"><path d="M5 4h10v9l-3 3H5z" fill="currentColor" stroke="none" opacity=".85"/><path d="M12 16v-3h3" stroke="var(--card)" stroke-width="1.4" fill="none"/></svg>';

/* ---------- formatting for count / time habits ---------- */
/** Full text: '1h 30m', '45 min', '8 glasses' */
export function fmtAmount(h, v) {
  v = +v || 0;
  if (h.kind === 'time') {
    const hr = Math.floor(v / 60), mn = Math.round(v % 60);
    return hr ? `${hr}h${mn ? ' ' + mn + 'm' : ''}` : `${mn} min`;
  }
  return `${v}${h.unit ? ' ' + h.unit : ''}`;
}
/** Short text that fits in a box: '1.5h', '45m', '3' */
function shortAmount(h, v) {
  if (h.kind === 'time') return v >= 60 ? `${Math.round(v / 6) / 10}h` : `${Math.round(v)}m`;
  return String(Math.round(v * 10) / 10);
}
/** Small label beside the habit name: '8 glasses', '2h', '4×/wk' */
function habitTags(h) {
  const t = [];
  if (h.kind === 'count' && h.goal) t.push(`${h.goal}${h.unit ? ' ' + h.unit : ''}`);
  if (h.kind === 'time' && h.goal) t.push(fmtAmount(h, h.goal).replace(' min', 'm'));
  if (+h.per_week) t.push(`${h.per_week}×/wk`);
  return t.length ? `<small class="tag">${esc(t.join(' · '))}</small>` : '';
}

/** First day (YYYY-MM-DD) of the week that contains `day`. */
export function weekStartOf(day) {
  const d = toDate(day), back = (d.getDay() - state.settings.weekStart + 7) % 7;
  return addDays(day, -back);
}
/** How many days this habit's goal was met in the week starting `ws`. */
export function doneInWeek(h, ws) {
  let c = 0;
  for (let i = 0; i < 7; i++) if (isDone(h, getEntry(h.id, addDays(ws, i)))) c++;
  return c;
}

export function mountTracker(el) {
  root = el;
  root.innerHTML = `
    <div class="nudge" id="nudge" hidden></div>
    <div class="card-wrap"><span class="deco" aria-hidden="true"></span>
    <div class="card">
      <div class="band">
        <div class="ttl-wrap"><div class="ttl" id="ttl"></div><div class="motto" id="motto"></div></div>
        <div class="yr">
          <button class="icon-btn" id="yp" aria-label="Previous year">‹</button>
          <b id="yv"></b>
          <button class="icon-btn" id="yn" aria-label="Next year">›</button>
        </div>
        <div class="tabs" id="tabs" role="group" aria-label="Month"></div>
      </div>
      <div class="sheet"><div class="gscroll"><table class="g" id="grid"></table></div></div>
    </div></div>
    <p class="hint" id="hint"></p>
    <div class="month-sum" id="msum"></div>
    <div class="bottom-bar"><a class="study-btn" href="#study">${BOOK_ICON} Study mode</a><button class="study-btn" id="print-btn">${PRINT_ICON} Print card</button></div>`;

  grid = root.querySelector('#grid');
  root.querySelector('#yp').onclick = () => go(view.y - 1, view.m);
  root.querySelector('#yn').onclick = () => go(view.y + 1, view.m);
  root.querySelector('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(view.y, +b.dataset.m); };
  root.querySelector('#print-btn').onclick = e => openPrint(e.currentTarget);
  root.querySelector('#nudge').onclick = e => {
    if (e.target.closest('[data-dismiss]')) { try { localStorage.setItem('ht.nudge', today()); } catch {} renderNudge(); }
  };

  // marking: click = done/clear (or open the amount box), right-click or long-press = rest day
  let pressTimer = null, longPressed = false;
  grid.addEventListener('click', e => {
    if (longPressed) { longPressed = false; return; }
    if (e.target.closest('#addb')) return startAdd();
    const nc = e.target.closest('td.note');
    if (nc) return openNote(nc);
    const c = cellFrom(e);
    if (!c) return;
    const h = state.habits.find(x => x.id === c.habit);
    if (h && (h.kind === 'count' || h.kind === 'time')) openAmount(c, h, e.target.closest('td'));
    else toggle(c, false);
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

/** Scroll the grid so the first days you see are the last 3 days, then today and the days coming up. */
function scrollToToday() {
  const t = today(), ym = `${view.y}-${pad(view.m + 1)}`, sheet = root.querySelector('.gscroll');
  if (t.slice(0, 7) !== ym) { sheet.scrollLeft = 0; return; }
  const first = Math.max(1, +t.slice(8) - 3);
  if (state.settings.layout === 'cols') {
    // dates go down: scroll the page so the row 3 days back sits near the top (only if the card is taller than the screen)
    const row = grid.querySelectorAll('tbody tr')[first - 1];
    const card = root.querySelector('.card');
    if (row && card.offsetHeight > innerHeight) scrollTo({ top: Math.max(0, row.getBoundingClientRect().top + scrollY - 140) });
    return;
  }
  if (sheet.scrollWidth <= sheet.clientWidth) return; // whole month fits: nothing to do
  const heads = grid.querySelectorAll('thead th'), th = heads[first], name = heads[0];
  if (!th) return;
  // the name column is pinned on phones, so leave room for it
  const pinned = getComputedStyle(name).position === 'sticky' ? name.offsetWidth : 0;
  sheet.scrollLeft = Math.max(0, th.offsetLeft - pinned - (pinned ? 0 : 8));
}

/** Show the current month at today (used when the app opens or comes back to the front). */
export function jumpToToday() {
  if (!root) return;
  const n = new Date();
  view.y = n.getFullYear(); view.m = n.getMonth();
  scrolledFor = '';
  renderTracker();
}

function go(y, m) {
  view.y = y; view.m = m;
  closePopover();
  renderTracker();
  ensureYear(y);
}

/** Find which habit/day was tapped. Explains why when the day can't be changed. */
function cellFrom(e, quiet) {
  const td = e.target.closest('td.c');
  const hid = td?.dataset.h || td?.closest('tr[data-h]')?.dataset.h;
  if (!hid) return null;
  const day = dayStr(view.y, view.m, +td.dataset.d);
  if (!canEdit(day)) {
    if (!quiet) toast(day > today() ? "That day hasn't happened yet" : 'This day is locked. You can unlock past days in Settings.');
    return null;
  }
  return { habit: hid, day };
}

function toggle({ habit, day }, rest) {
  const cur = getEntry(habit, day)?.status || 0;
  setEntry(habit, day, rest ? (cur === 2 ? 0 : 2) : (cur === 1 ? 0 : 1));
}

const prettyDay = day => toDate(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** Little box for count / time habits: how many glasses, how many minutes. */
function openAmount({ habit, day }, h, td) {
  const e = getEntry(habit, day), time = h.kind === 'time';
  const goal = +h.goal || (time ? 30 : 1), step = time ? 5 : 1;
  const quick = time ? [15, 30, 60] : [1, 2, 5];
  const unit = time ? 'min' : (h.unit || '');
  const pop = popover(td, `
    <div class="pop-h"><b style="color:${esc(inkOf(h))}">${esc(h.name)}</b><span>${prettyDay(day)}</span></div>
    <div class="amt">
      <button class="btn sm" data-d="-${step}" aria-label="Less">−</button>
      <input type="number" id="amt" inputmode="decimal" min="0" step="${step}" value="${e?.status === 1 ? (e.amount || 0) : ''}" placeholder="0" aria-label="Amount">
      <span>${esc(unit)}</span>
      <button class="btn sm" data-d="${step}" aria-label="More">+</button>
    </div>
    <p class="msg" id="amt-info"></p>
    <div class="pop-q">${quick.map(q => `<button class="btn sm" data-d="${q}">+${time && q >= 60 ? q / 60 + 'h' : q + (time ? 'm' : '')}</button>`).join('')}<button class="btn sm" data-goal>Goal: ${esc(fmtAmount(h, goal))}</button></div>
    <div class="pop-f">
      <button class="btn sm" data-rest>${e?.status === 2 ? 'Not a rest day' : 'Rest day'}</button>
      <button class="btn sm" data-clear>Clear</button>
      <button class="btn sm primary" data-save>Save</button>
    </div>`);
  const input = pop.el.querySelector('#amt'), info = pop.el.querySelector('#amt-info');
  const show = () => {
    const v = +input.value || 0;
    info.textContent = v >= goal ? `Goal reached ✓ (${fmtAmount(h, v)})` : `${time ? fmtAmount(h, v) : v} of ${fmtAmount(h, goal)}`;
  };
  show();
  input.focus(); input.select();
  input.addEventListener('input', show);
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { setAmount(habit, day, input.value); pop.close(); } });
  pop.el.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.d) { input.value = Math.max(0, (+input.value || 0) + +b.dataset.d); show(); }
    if ('goal' in b.dataset) { input.value = goal; show(); }
    if ('save' in b.dataset) { setAmount(habit, day, input.value); pop.close(); }
    if ('clear' in b.dataset) { setAmount(habit, day, 0); pop.close(); }
    if ('rest' in b.dataset) { setEntry(habit, day, e?.status === 2 ? 0 : 2); pop.close(); }
  });
}

/** Note for a whole day: "skipped, exam tomorrow". */
function openNote(td) {
  const day = dayStr(view.y, view.m, +td.dataset.d);
  if (day > today()) return toast("That day hasn't happened yet");
  if (!canEdit(day)) return toast('This day is locked. You can unlock past days in Settings.');
  const pop = popover(td, `
    <div class="pop-h"><b>Note</b><span>${prettyDay(day)}</span></div>
    <textarea id="note-text" maxlength="280" rows="3" placeholder="e.g. skipped, exam tomorrow">${esc(getNote(day))}</textarea>
    <div class="pop-f">
      ${getNote(day) ? '<button class="btn sm danger" data-del>Delete</button>' : ''}
      <button class="btn sm primary" data-save>Save</button>
    </div>`);
  const ta = pop.el.querySelector('textarea');
  ta.focus();
  ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { setNote(day, ta.value); pop.close(); } });
  pop.el.addEventListener('click', ev => {
    if (ev.target.closest('[data-save]')) { setNote(day, ta.value); pop.close(); }
    if (ev.target.closest('[data-del]')) { setNote(day, ''); pop.close(); }
  });
}

/** Print this month's card: with your marks, or blank to fill in by hand. */
function openPrint(btn) {
  const pop = popover(btn, `
    <div class="pop-h"><b>Print card</b><span>${MONTHS[view.m]} ${view.y}</span></div>
    <button class="btn" data-p="marks">This month with my marks</button>
    <button class="btn" data-p="blank">Blank card to fill in by hand</button>
    <p class="msg">Prints in landscape. In the print window you can also choose "Save as PDF".</p>`);
  pop.el.addEventListener('click', e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    pop.close();
    document.body.classList.toggle('print-blank', b.dataset.p === 'blank');
    setTimeout(() => { print(); document.body.classList.remove('print-blank'); }, 50);
  });
}

/** Habits not marked yet today (daily ones, and weekly ones still short of this week's goal). */
export function unmarkedToday() {
  const t = today();
  return activeHabits().filter(h => {
    if (getEntry(h.id, t)) return false;
    if (+h.per_week) return doneInWeek(h, weekStartOf(t)) < +h.per_week;
    return true;
  });
}

function renderNudge() {
  const el = root.querySelector('#nudge'), left = unmarkedToday();
  let dismissed = '';
  try { dismissed = localStorage.getItem('ht.nudge'); } catch {}
  // number on the installed app's icon
  try { if (state.settings.appBadge && left.length) navigator.setAppBadge?.(left.length); else navigator.clearAppBadge?.(); } catch {}
  if (!state.settings.nudge || !left.length || dismissed === today() || !activeHabits().length) { el.hidden = true; return; }
  const names = left.slice(0, 4).map(h => `<b style="color:${esc(inkOf(h))}">${esc(h.name)}</b>`).join(', ') + (left.length > 4 ? ` and ${left.length - 4} more` : '');
  el.innerHTML = `<span>${left.length === 1 ? '1 habit' : left.length + ' habits'} still to mark today: ${names}</span><button class="icon-btn" data-dismiss aria-label="Hide for today">×</button>`;
  el.hidden = false;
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

/** What goes inside one habit/day box. Returns { html, done, title }. */
function cellContent(x, d, ds, live, get) {
  const s = state.settings, amounts = x.kind === 'count' || x.kind === 'time';
  const e = live ? getEntry(x.id, ds) : (() => { const st = get(x.id, d); return st ? { status: st, amount: null } : null; })();
  const done = live ? isDone(x, e) : e?.status === 1;
  let html = '';
  if (e?.status === 2) html = markSvg(2);
  else if (done) html = markSvg(1, x.id + d, s.mark, s.wobble);
  else if (amounts && e?.status === 1 && e.amount != null) html = `<span class="part">${esc(shortAmount(x, e.amount))}</span>`;
  const title = amounts && e?.status === 1 && e.amount != null ? ` title="${esc(fmtAmount(x, e.amount))}"` : '';
  return { html, done, title };
}

/** Builds the table in the chosen layout. Also used by Settings for the live preview (live = false). */
export function gridHTML(o) {
  return state.settings.layout === 'cols' ? gridColsHTML(o) : gridRowsHTML(o);
}

/** Habits across the top, dates going down. */
function gridColsHTML({ y, m, habits, get, live, days }) {
  const s = state.settings, n = days || daysInMonth(y, m), t = today();
  const addCol = live && habits.length < 12;
  let h = `<colgroup><col class="cd">${habits.map(() => '<col>').join('')}${live ? '<col class="cnote">' : ''}${addCol ? '<col class="cadd">' : ''}</colgroup>`;
  h += `<thead><tr><th class="hn" scope="col">Date</th>${habits.map(x =>
    `<th class="hh" scope="col" data-h="${esc(x.id)}" style="--hc:${esc(inkOf(x))}"><span class="hname">${esc(x.name)}</span>${live ? habitTags(x) : ''}</th>`).join('')}${live ? '<th class="hh nlabel" scope="col">Notes</th>' : ''}${addCol ? '<th class="hh"><button class="add" id="addb">+ Add</button></th>' : ''}</tr></thead><tbody>`;
  const counts = habits.map(() => 0);
  for (let d = 1; d <= n; d++) {
    const wd = new Date(y, m, d).getDay(), ds = dayStr(y, m, d);
    const we = s.weekends && (wd === 0 || wd === 6), td = s.highlightToday && ds === t, ro = live && !canEdit(ds), fu = ds > t;
    const cls = `${we ? ' we' : ''}${td ? ' td' : ''}`;
    h += `<tr class="${cls.trim()}"><th class="dt${cls}" scope="row">${d}${s.weekdays ? ` <i>${WEEKDAY_LETTERS[wd]}</i>` : ''}</th>`;
    habits.forEach((x, i) => {
      const c = cellContent(x, d, ds, live, get);
      if (c.done) counts[i]++;
      h += `<td class="c${cls}${ro ? ' ro' : ''}${fu && live ? ' fu' : ''}" data-h="${esc(x.id)}" data-d="${d}" style="--hc:${esc(inkOf(x))}"${c.title}>${c.html}</td>`;
    });
    if (live) { const note = getNote(ds); h += `<td class="note${cls}${fu ? ' fu' : ''}" data-d="${d}"${note ? ` title="${esc(note)}"` : ''}>${note ? NOTE_ICON : ''}</td>`; }
    if (addCol) h += `<td class="c${cls}"></td>`;
    h += '</tr>';
  }
  h += `</tbody><tfoot><tr><th class="tot" scope="row">Done</th>${habits.map((x, i) => `<td class="tot" style="--hc:${esc(inkOf(x))}">${counts[i] || ''}</td>`).join('')}${live ? '<td class="tot"></td>' : ''}${addCol ? '<td class="tot"></td>' : ''}</tr></tfoot>`;
  return h;
}

/** Habits down the side, dates across the top (like the printed card). */
function gridRowsHTML({ y, m, habits, get, rows, live, days }) {
  const s = state.settings, n = days || daysInMonth(y, m), t = today();
  const cols = [];
  let h = `<colgroup><col class="cn">${'<col>'.repeat(n)}<col class="ct"></colgroup><thead><tr><th class="hn" scope="col">Habit</th>`;
  for (let d = 1; d <= n; d++) {
    const wd = new Date(y, m, d).getDay(), ds = dayStr(y, m, d);
    const c = { ds, we: s.weekends && (wd === 0 || wd === 6), td: s.highlightToday && ds === t, ro: live && !canEdit(ds), fu: ds > t };
    cols[d] = c;
    h += `<th scope="col" class="${c.we ? 'we ' : ''}${c.td ? 'td' : ''}">${d}${s.weekdays ? `<i>${WEEKDAY_LETTERS[wd]}</i>` : ''}</th>`;
  }
  h += '<th class="tot" scope="col">Done</th></tr></thead><tbody>';

  for (const x of habits) {
    let count = 0, cells = '';
    for (let d = 1; d <= n; d++) {
      const c = cols[d], cc = cellContent(x, d, c.ds, live, get);
      if (cc.done) count++;
      cells += `<td class="c${c.we ? ' we' : ''}${c.td ? ' td' : ''}${c.ro ? ' ro' : ''}${c.fu && live ? ' fu' : ''}" data-d="${d}"${cc.title}>${cc.html}</td>`;
    }
    h += `<tr data-h="${esc(x.id)}" style="--hc:${esc(inkOf(x))}"><th class="nm" scope="row"><span class="hname">${esc(x.name)}</span>${live ? habitTags(x) : ''}</th>${cells}<td class="tot">${count || ''}</td></tr>`;
  }

  // notes row: one note per day for the whole card
  if (live) {
    let cells = '';
    for (let d = 1; d <= n; d++) {
      const c = cols[d], note = getNote(c.ds);
      cells += `<td class="note${c.we ? ' we' : ''}${c.td ? ' td' : ''}${c.fu ? ' fu' : ''}" data-d="${d}"${note ? ` title="${esc(note)}"` : ''}>${note ? NOTE_ICON : ''}</td>`;
    }
    h += `<tr class="notes"><th class="nm" scope="row"><span class="nlabel">Notes</span></th>${cells}<td class="tot"></td></tr>`;
  }

  const blanks = Math.max(live ? 1 : 0, rows - habits.length - (live ? 1 : 0));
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

  renderNudge();
  root.querySelector('#ttl').textContent = s.title || 'Habit tracker';
  root.querySelector('#motto').textContent = s.motto || '';
  root.querySelector('#yv').textContent = y;
  root.querySelector('#tabs').innerHTML = MONTHS.map((n, i) => `<button data-m="${i}" aria-pressed="${i === m}">${n}</button>`).join('');

  grid.innerHTML = gridHTML({ y, m, habits, rows: s.rows, live: true });

  // when a month is first shown, start the view a few days before today
  if (scrolledFor !== ym) { scrolledFor = ym; scrollToToday(); }

  root.querySelector('#hint').textContent = habits.length
    ? 'Tap a box to mark it, tap again to clear. Count and time habits open a box to enter the amount. Right-click or long-press for a rest day: it won\'t break your streak. Tap the Notes row to write about a day.'
    : 'Tap "+ Add a habit" on the card to write your first habit. Set a habit\'s type (tick, count or time) and weekly goal in Settings.';

  // this month's totals under the card
  const n = daysInMonth(y, m), t = today(), curYm = t.slice(0, 7);
  const last = ym < curYm ? n : ym > curYm ? 0 : +t.slice(8);
  root.querySelector('#msum').innerHTML = habits.map(h => {
    let done = 0, rest = 0;
    for (let d = 1; d <= last; d++) {
      const e = getEntry(h.id, `${ym}-${pad(d)}`);
      if (isDone(h, e)) done++; else if (e?.status === 2) rest++;
    }
    const pw = +h.per_week;
    let line;
    if (pw) {
      // weekly goal: this week's progress (current month) or weeks hit (past months)
      if (ym === curYm) {
        const got = doneInWeek(h, weekStartOf(t));
        line = `<b>${got}<small> / ${pw}</small></b><span>${esc(h.name)} · this week${got >= pw ? ' ✓' : ''}</span>`;
      } else {
        let hit = 0, total = 0;
        for (let ws = weekStartOf(`${ym}-01`); ws <= `${ym}-${pad(last || 1)}`; ws = addDays(ws, 7)) {
          if (addDays(ws, 6) > t || last === 0) break;
          if (ws.slice(0, 7) !== ym && addDays(ws, 6).slice(0, 7) !== ym) continue;
          total++; if (doneInWeek(h, ws) >= pw) hit++;
        }
        line = `<b>${hit}<small> / ${total}</small></b><span>${esc(h.name)} · weeks with ${pw}×</span>`;
      }
    } else {
      const possible = last - rest, pct = possible ? Math.round(done / possible * 100) : 0;
      line = `<b>${done}<small> / ${possible}</small></b><span>${esc(h.name)} · ${pct}% in ${MONTHS[m]}</span>`;
    }
    return `<div class="ms" style="--hc:${esc(inkOf(h))}">${line}</div>`;
  }).join('');
}
