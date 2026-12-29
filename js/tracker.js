// The tracker page: the Today strip, the card with its month tabs and grid of days, notes, printing.
import { state, activeHabits, habitById, getEntry, setEntry, putEntry, setAmount, isDone, isAmount, habitStarts, getNote, setNote, addHabit, canEdit, ensureYear, inkOf } from './store.js?v=20261230011014';
import { MONTHS, MONTHS_LONG, WEEKDAY_LETTERS, dayStr, daysInMonth, today, pad, toDate, addDays } from './dates.js?v=20261230011014';
import { markSvg } from './marks.js?v=20261230011014';
import { toast, esc, icon, popover, closePopover, focusField, isPhone } from './ui.js?v=20261230011014';

const now = new Date();
const view = { y: now.getFullYear(), m: now.getMonth() };
let root, grid, box, scrolledFor = '', justMarked = '', focusKey = '';

const NOTE_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 4.5h11v7.5l-3.5 3.5H4.5z" fill="currentColor" stroke="none"/><path d="M7 8h6M7 11h3.5" stroke="var(--cardsolid)" stroke-width="1.3" fill="none"/></svg>';
const LOCKED = 'This day is locked. You can unlock past days in Settings.';
const NOT_YET = "That day hasn't happened yet";

/* ---------- words for count / time habits ---------- */
/** Full text: '1h 30m', '45 min', '8 glasses' */
export function fmtAmount(h, v) {
  v = +v || 0;
  if (h.kind === 'time') {
    const hr = Math.floor(v / 60), mn = Math.round(v % 60);
    return hr ? `${hr}h${mn ? ` ${mn}m` : ''}` : `${mn} min`;
  }
  return `${v}${h.unit ? ' ' + h.unit : ''}`;
}
/** Short text that fits in a box: '1.5h', '45m', '3', '9.5k' */
function shortAmount(h, v) {
  if (h.kind === 'time') return v >= 60 ? `${Math.round(v / 6) / 10}h` : `${Math.round(v)}m`;
  return v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10);
}
/** Small label beside the habit name: '8 glasses', '2h', '4×/wk' */
function habitTag(h) {
  const t = [];
  if (h.kind === 'count' && h.goal) t.push(`${h.goal}${h.unit ? ' ' + h.unit : ''}`);
  if (h.kind === 'time' && h.goal) t.push(fmtAmount(h, h.goal).replace(' min', 'm'));
  if (+h.per_week) t.push(`${h.per_week}×/wk`);
  return t.length ? `<small class="tag">${esc(t.join(' · '))}</small>` : '';
}
/** '29 Dec' with its weekday */
export const prettyDay = day => toDate(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/* ---------- weeks ---------- */
/** First day (YYYY-MM-DD) of the week that contains `day`. */
export const weekStartOf = day => addDays(day, -((toDate(day).getDay() - state.settings.weekStart + 7) % 7));
/** How many days this habit's goal was met in the week starting `ws`. */
export function doneInWeek(h, ws) {
  let c = 0;
  for (let i = 0; i < 7; i++) if (isDone(h, getEntry(h.id, addDays(ws, i)))) c++;
  return c;
}

/* ---------- set-up ---------- */
export function mountTracker(el) {
  root = el;
  root.innerHTML = `
    <section class="today" id="today" aria-label="Today" hidden></section>
    <div class="card-wrap"><span class="deco" aria-hidden="true"></span>
      <div class="card">
        <div class="band">
          <div class="ttl-wrap"><h1 class="ttl" id="ttl"></h1><div class="motto" id="motto"></div></div>
          <div class="yr">
            <button class="band-btn" id="now" hidden>Today</button>
            <button class="band-btn sq" id="yp" aria-label="Previous year">${icon('left')}</button>
            <b id="yv" aria-live="polite"></b>
            <button class="band-btn sq" id="yn" aria-label="Next year">${icon('right')}</button>
          </div>
          <div class="tabs" id="tabs" role="group" aria-label="Month"></div>
        </div>
        <div class="sheet"><div class="gscroll" id="gbox"><table class="g" id="grid" role="grid" aria-label="Habit card"></table></div></div>
      </div>
    </div>
    <section class="pan month-sum" id="msum" aria-label="This month"></section>
    <div class="foot">
      <a class="deskbtn only-wide" href="#study">${icon('book')} Study mode</a>
      <button class="deskbtn" id="print-btn">${icon('print')} Print card</button>
    </div>
    <details class="tips" id="tips"><summary>How to use the card</summary><ul>
      <li><b>Tap a box</b> to mark the day. Tap again to clear it.</li>
      <li><b>Press and hold</b> (or right-click) for a rest day. It won't break your streak.</li>
      <li><b>Count and time habits</b> ask how much, and count as done once you reach the goal.</li>
      <li><b>Tap a habit's name</b> for its stats, or the <b>Notes</b> row to write about a day.</li>
    </ul></details>`;

  const $ = s => root.querySelector(s);
  grid = $('#grid'); box = $('#gbox');
  $('#yp').onclick = () => go(view.y - 1, view.m);
  $('#yn').onclick = () => go(view.y + 1, view.m);
  $('#now').onclick = jumpToToday;
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(view.y, +b.dataset.m); };
  $('#print-btn').onclick = e => openPrint(e.currentTarget);
  $('#today').onclick = onTodayClick;

  // click = done / clear (or open the amount box); right-click or press-and-hold = rest day
  let timer = null, held = false, touchAt = 0, from = null;
  grid.addEventListener('click', e => {
    if (held) { held = false; return; }
    if (e.target.closest('#addb')) return openAdd(e.target.closest('#addb'));
    const td = e.target.closest('td[data-day]');
    if (td) act(td);
  });
  grid.addEventListener('contextmenu', e => {
    const td = e.target.closest('td.c[data-day]'); if (!td) return;
    e.preventDefault();
    if (Date.now() - touchAt > 1500) rest(td); // on touch screens the hold timer below has already done it
  });
  grid.addEventListener('pointerdown', e => {
    held = false; clearTimeout(timer);
    if (e.pointerType === 'mouse') return;
    touchAt = Date.now(); from = [e.clientX, e.clientY];
    const td = e.target.closest('td.c[data-day]');
    if (td) timer = setTimeout(() => { held = true; touchAt = Date.now(); rest(td); navigator.vibrate?.(12); setTimeout(() => { held = false; }, 700); }, 480);
  });
  grid.addEventListener('pointermove', e => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 9) clearTimeout(timer); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) grid.addEventListener(ev, () => clearTimeout(timer));
  box.addEventListener('scroll', () => clearTimeout(timer), { passive: true });

  // keyboard: arrows move between boxes, Enter / Space marks, R = rest day
  grid.addEventListener('keydown', e => {
    const td = e.target.closest('td[data-day]'); if (!td) return;
    const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (move) {
      e.preventDefault();
      const tr = td.parentElement, next = move[0] ? grid.tBodies[0].rows[tr.sectionRowIndex + move[0]]?.cells[td.cellIndex] : tr.cells[td.cellIndex + move[1]];
      if (next?.dataset.day) { td.tabIndex = -1; next.tabIndex = 0; next.focus(); next.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(td); }
    if (e.key.toLowerCase() === 'r' && td.classList.contains('c') && !e.metaKey && !e.ctrlKey) rest(td);
  });

  new ResizeObserver(() => { if (!root.hidden && grid.rows.length) fit(grid, box); }).observe(box);
  document.fonts?.addEventListener?.('loadingdone', () => { if (!root.hidden && grid.rows.length) fit(grid, box); }); // names take their real width once the font is in
}

/* ---------- moving around ---------- */
/** Which days the grid shows: the month, plus the last few days of the month before when a new month has just begun. */
function daysShown(y, m, live, n = daysInMonth(y, m)) {
  const t = today(), list = [];
  const add = (ds, lead) => { const d = toDate(ds); list.push({ ds, d: d.getDate(), wd: d.getDay(), lead }); };
  if (live && t.slice(0, 7) === `${y}-${pad(m + 1)}`) for (let k = 4 - +t.slice(8); k > 0; k--) add(addDays(dayStr(y, m, 1), -k), true);
  for (let d = 1; d <= n; d++) add(dayStr(y, m, d), false);
  return list;
}

/** Start the view at the last 3 days, then today, then the days coming up. */
function scrollToToday() {
  box.scrollTo(0, 0);
  const start = addDays(today(), -3), t = today();
  if (t.slice(0, 7) !== `${view.y}-${pad(view.m + 1)}`) return;
  const cell = grid.querySelector(`[data-head="${start}"]`) || grid.querySelector('[data-head]');
  if (!cell) return;
  const pin = grid.querySelector('.pin'); // the pinned corner: names (or dates and habit names) stay on top of the scrolling days
  if (state.settings.layout === 'cols') box.scrollTop = cell.offsetTop - pin.offsetHeight;
  else box.scrollLeft = cell.offsetLeft - pin.offsetWidth;
}
export const resetScroll = () => { scrolledFor = ''; };

/** Show the current month at today (when the app comes back to the front, or a new day begins). */
export function jumpToToday() {
  const n = new Date();
  view.y = n.getFullYear(); view.m = n.getMonth();
  resetScroll(); renderTracker();
}
function go(y, m) {
  view.y = y; view.m = m;
  closePopover(); renderTracker(); ensureYear(y);
}

/**
 * Size the day columns so whole days fit between the names and the total.
 * When a month doesn't fit, names and totals are pinned ("slim") and at least 6 days show:
 * the last three, today and what's next.
 */
export function fit(table, holder) {
  const s = state.settings, W = holder.clientWidth, cols = table.querySelectorAll('col.d').length;
  if (!cols) { table.classList.remove('slim'); table.style.width = ''; return; }
  if (!W) return;
  const own = +s.nameCol >= 80 ? +s.nameCol : 0, fixed = table.dataset.name ? +table.dataset.name : 0;
  const total = table.querySelector('col.ct') && (s.showDone !== false || fixed) ? 1 : 0;
  let name = own || Math.min(240, Math.max(150, W * .18)), done = total * 46, day = (W - name - done) / cols;
  const slim = day < 23, cs = getComputedStyle(table), gap = cs.borderCollapse === 'separate' ? parseFloat(cs.borderSpacing) || 0 : 0;
  if (slim) {
    name = fixed || Math.round(Math.min(own || W * .37, W * .46)); done = total * 38;
    const room = W - name - done - 2 * gap, n = Math.max(6, Math.floor(room / 30)); // a whole number of days fits exactly
    day = Math.max(20, room / n - gap);
  }
  table.classList.toggle('slim', slim);
  table.style.setProperty('--namew', name + 'px'); table.style.setProperty('--donew', done + 'px'); table.style.setProperty('--dayw', day + 'px');
  table.style.width = slim ? `${name + done + day * cols + gap * (cols + 3)}px` : '100%';
  // a name that is only a little too long is written smaller instead of being cut off
  const names = [...table.querySelectorAll('tbody .nm .hname')];
  names.forEach(n => { n.style.fontSize = ''; });
  const need = names.map(n => { const k = n.clientWidth && n.scrollWidth > n.clientWidth ? (n.clientWidth - 1) / n.scrollWidth : 0; return k >= .74 ? k : 0; });
  names.forEach((n, i) => { if (need[i]) n.style.fontSize = `calc(var(--ns) * ${((slim ? .84 : 1) * need[i]).toFixed(3)})`; });
}

/* ---------- marking ---------- */
const hold = (h, day) => { justMarked = `${h}|${day}`; focusKey = grid.contains(document.activeElement) ? justMarked : ''; };
function blocked(day) {
  if (canEdit(day)) return false;
  toast(day > today() ? NOT_YET : LOCKED);
  return true;
}
function act(td) {
  const { day } = td.dataset;
  if (td.classList.contains('note')) return openNote(td, day);
  const h = habitById(td.dataset.h);
  if (!h || blocked(day)) return;
  if (isAmount(h)) return openAmount(td, h, day);
  hold(h.id, day);
  setEntry(h.id, day, getEntry(h.id, day)?.status === 1 ? 0 : 1);
}
function rest(td) {
  const { h, day } = td.dataset;
  if (blocked(day)) return;
  const on = getEntry(h, day)?.status !== 2;
  hold(h, day); setEntry(h, day, on ? 2 : 0);
  toast(on ? 'Rest day. Your streak is safe.' : 'Rest day removed');
}
const backTo = td => { const { h = '', day } = td.dataset, was = document.activeElement === td; return () => { if (was) grid.querySelector(`td[data-day="${day}"]${h ? `[data-h="${h}"]` : '.note'}`)?.focus(); }; };

/** Little box for count / time habits: how many glasses, how many minutes. */
function openAmount(anchor, h, day) {
  const e = getEntry(h.id, day), time = h.kind === 'time';
  const goal = +h.goal || (time ? 30 : 1), step = time ? 5 : 1;
  const quick = time ? [15, 30, 60] : goal >= 1000 ? [500, 1000, 5000] : [1, 2, 5];
  const pop = popover(anchor, `
    <div class="pop-h"><b style="color:${esc(inkOf(h))}">${esc(h.name)}</b><span>${prettyDay(day)}</span></div>
    <div class="amt">
      <button class="btn" data-d="-${step}" aria-label="Less">−</button>
      <label><input type="number" id="amt" inputmode="decimal" min="0" step="any" value="${e?.status === 1 ? e.amount ?? goal : ''}" placeholder="0" aria-label="Amount"><span>${esc(time ? 'min' : h.unit || '')}</span></label>
      <button class="btn" data-d="${step}" aria-label="More">+</button>
    </div>
    <div class="meter"><i></i></div><p class="msg" id="amt-info" aria-live="polite"></p>
    <div class="pop-q">${quick.map(q => `<button class="btn sm" data-d="${q}">+${time ? (q >= 60 ? q / 60 + 'h' : q + 'm') : shortAmount(h, q)}</button>`).join('')}<button class="btn sm" data-goal>${icon('check')} Goal</button></div>
    <div class="pop-f"><button class="btn sm quiet" data-rest>${e?.status === 2 ? 'Not a rest day' : 'Rest day'}</button>${e ? '<button class="btn sm quiet" data-clear>Clear</button>' : ''}<button class="btn primary" data-save>Save</button></div>`,
  { label: h.name, back: anchor.dataset.day ? backTo(anchor) : null });
  const input = pop.el.querySelector('#amt'), info = pop.el.querySelector('#amt-info'), bar = pop.el.querySelector('.meter i');
  const show = () => {
    const v = +input.value || 0;
    info.textContent = v >= goal ? `Goal reached: ${fmtAmount(h, v)}` : `${time ? fmtAmount(h, v) : v} of ${fmtAmount(h, goal)}`;
    bar.style.width = Math.min(100, v / goal * 100) + '%'; bar.style.background = inkOf(h);
  };
  const save = v => { hold(h.id, day); setAmount(h.id, day, v); pop.close(); };
  show(); focusField(input);
  input.addEventListener('input', show);
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') save(input.value); });
  pop.el.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.d) { input.value = Math.max(0, Math.round(((+input.value || 0) + +b.dataset.d) * 100) / 100); show(); }
    if ('goal' in b.dataset) { input.value = goal; show(); }
    if ('save' in b.dataset) save(input.value);
    if ('clear' in b.dataset) save(0);
    if ('rest' in b.dataset) { hold(h.id, day); setEntry(h.id, day, e?.status === 2 ? 0 : 2); pop.close(); }
  });
}

/** Note for a whole day: "skipped, exam tomorrow". Locked days can still be read. */
function openNote(td, day) {
  const text = getNote(day);
  if (day > today()) return toast(NOT_YET);
  if (!canEdit(day) && !text) return toast(LOCKED);
  const locked = !canEdit(day);
  const pop = popover(td, `
    <div class="pop-h"><b>Note</b><span>${prettyDay(day)}</span></div>
    ${locked ? `<p class="note-read">${esc(text)}</p><p class="msg">${LOCKED}</p>`
      : `<textarea id="note-text" maxlength="280" rows="3" placeholder="e.g. skipped, exam tomorrow" aria-label="Note">${esc(text)}</textarea>
    <div class="pop-f">${text ? '<button class="btn sm quiet danger" data-del>Delete</button>' : ''}<button class="btn primary" data-save>Save</button></div>`}`, { label: 'Note', back: backTo(td) });
  if (locked) return;
  const ta = pop.el.querySelector('textarea');
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  const save = v => { setNote(day, v); pop.close(); };
  ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) save(ta.value); });
  pop.el.addEventListener('click', ev => { if (ev.target.closest('[data-save]')) save(ta.value); if (ev.target.closest('[data-del]')) save(''); });
}

/** New habit: name, type, goal, how often. */
export function openAdd(anchor) {
  let kind = 'check';
  const pop = popover(anchor, `
    <div class="pop-h"><b>New habit</b></div>
    <form class="addform">
      <input type="text" id="nh-name" maxlength="60" placeholder="e.g. Read 10 pages" aria-label="Habit name" autocomplete="off" enterkeyhint="done">
      <div class="seg" role="group" aria-label="Type">${[['check', 'Tick'], ['count', 'Count'], ['time', 'Time']].map(([v, l]) => `<button type="button" data-kind="${v}" aria-pressed="${v === kind}">${l}</button>`).join('')}</div>
      <p class="msg" id="nh-help"></p>
      <div class="two-in" id="nh-goal" hidden><label>Goal a day <input type="number" id="nh-n" inputmode="numeric" min="1"></label><label id="nh-unit">Unit <input type="text" id="nh-u" maxlength="20" placeholder="glasses"></label></div>
      <label class="line">How often <select id="nh-w"><option value="0">Every day</option>${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}× a week</option>`).join('')}</select></label>
      <div class="pop-f"><button type="button" class="btn sm quiet" data-x>Cancel</button><button class="btn primary">Add habit</button></div>
    </form>`, { label: 'New habit' });
  const $ = s => pop.el.querySelector(s);
  const show = () => {
    pop.el.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === kind));
    $('#nh-help').textContent = { check: 'Done or not done, like "Meditate".', count: 'You enter a number, like "8 glasses".', time: 'You enter minutes, like "Study 2 hours".' }[kind];
    $('#nh-goal').hidden = kind === 'check'; $('#nh-unit').hidden = kind !== 'count';
    $('#nh-goal label').firstChild.textContent = kind === 'time' ? 'Goal in minutes ' : 'Goal a day ';
    $('#nh-n').value = kind === 'time' ? 60 : 8;
  };
  show(); $('#nh-name').focus();
  pop.el.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.kind) { kind = b.dataset.kind; show(); } if (b && 'x' in b.dataset) pop.close(); });
  $('form').onsubmit = e => {
    e.preventDefault();
    const name = $('#nh-name').value.trim();
    if (!name) return $('#nh-name').focus();
    const goal = Math.max(1, Math.round(+$('#nh-n').value || 1));
    const more = { kind, per_week: +$('#nh-w').value, goal: kind === 'check' ? null : goal, unit: kind === 'count' ? $('#nh-u').value.trim() || null : kind === 'time' ? 'min' : null };
    pop.close(); addHabit(name, more); toast(`Added "${name}"`);
  };
}

/** Print this month's card: with your marks, or blank to fill in by hand. */
let blankTimer = null;
function openPrint(btn) {
  const pop = popover(btn, `
    <div class="pop-h"><b>Print card</b><span>${MONTHS_LONG[view.m]} ${view.y}</span></div>
    <button class="btn" data-p="marks">With my marks</button>
    <button class="btn" data-p="blank">Blank, to fill in by hand</button>
    <p class="msg">Prints on one landscape page. You can also save it as a PDF from the print window.</p>`, { label: 'Print card', back: () => btn.focus() });
  pop.el.addEventListener('click', e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    pop.close();
    document.body.classList.toggle('print-blank', b.dataset.p === 'blank');
    const rows = Math.max(1, [...grid.tBodies[0].rows].filter(r => !r.matches('.notes')).length);
    document.documentElement.style.setProperty('--print-rowh', Math.max(18, Math.min(56, Math.floor(530 / rows))) + 'px'); // fill the page, never spill onto a second one
    setTimeout(print, 60); // (phones print a moment later, so the blank choice stays on for a while)
    clearTimeout(blankTimer); blankTimer = setTimeout(() => document.body.classList.remove('print-blank'), 60000);
  });
}

/* ---------- the Today strip ---------- */
/** Habits not dealt with yet today (weekly ones only while this week's goal isn't met). */
export function unmarkedToday() {
  const t = today(), ws = weekStartOf(t);
  return activeHabits().filter(h => {
    const e = getEntry(h.id, t);
    if (e && (e.status === 2 || isDone(h, e))) return false;
    return !+h.per_week || doneInWeek(h, ws) < +h.per_week;
  });
}
const dismissed = () => { try { return localStorage.getItem('ht.nudge') === today(); } catch { return false; } };

function renderToday() {
  const el = root.querySelector('#today'), all = activeHabits(), left = unmarkedToday();
  // the number on the installed app's icon
  try { if (state.settings.appBadge && left.length) navigator.setAppBadge?.(left.length)?.catch?.(() => {}); else navigator.clearAppBadge?.()?.catch?.(() => {}); } catch {}
  if (!state.settings.nudge || !all.length || dismissed()) { el.hidden = true; return; }
  const n = all.length - left.length, strip = el.querySelector('.chips')?.scrollLeft || 0;
  el.innerHTML = `
    <div class="today-h"><b>${left.length ? 'Today' : 'All done today'}</b><span>${left.length ? `${n} of ${all.length} done` : `${n} of ${n}`}</span>
      <div class="meter" role="progressbar" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="${all.length}" aria-label="Done today"><i style="width:${n / all.length * 100}%"></i></div>
      <button class="x" data-hide aria-label="Hide for today">${icon('close')}</button></div>
    ${left.length ? `<div class="chips">${left.map(h => {
      const e = getEntry(h.id, today());
      return `<button class="chip" data-h="${esc(h.id)}" style="--hc:${esc(inkOf(h))}" aria-label="Mark ${esc(h.name)} done today"><i></i><span>${esc(h.name)}</span>${isAmount(h) ? `<small>${e?.amount ? shortAmount(h, e.amount) + ' / ' : ''}${shortAmount(h, +h.goal || 1)}</small>` : ''}</button>`;
    }).join('')}</div>` : ''}`;
  el.hidden = false;
  const chips = el.querySelector('.chips'); if (chips) chips.scrollLeft = strip;
}
function onTodayClick(e) {
  if (e.target.closest('[data-hide]')) { try { localStorage.setItem('ht.nudge', today()); } catch {} root.querySelector('#today').hidden = true; return; }
  const chip = e.target.closest('.chip'); if (!chip) return;
  const h = habitById(chip.dataset.h), day = today(); if (!h) return;
  if (isAmount(h)) return openAmount(chip, h, day);
  const before = getEntry(h.id, day);
  justMarked = `${h.id}|${day}`;
  setEntry(h.id, day, 1);
  toast(`${h.name}: done`, 'Undo', () => putEntry(h.id, day, before));
}

/* ---------- drawing the grid ---------- */
const STATE = { 1: 'done', 2: 'rest day' };
/** One habit/day box. */
function cell(x, c, live, get, cls = '') {
  const s = state.settings, e = live ? getEntry(x.id, c.ds) : get(x.id, c.d) ? { status: get(x.id, c.d) } : null;
  const done = live ? isDone(x, e) : e?.status === 1, part = e?.status === 1 && !done;
  const inner = e?.status === 2 ? markSvg(2) : done ? markSvg(1, x.id + c.d, s.mark, s.wobble) : part ? `<span class="part">${esc(shortAmount(x, e.amount))}</span>` : '';
  if (!live) return { done, html: `<td class="c${c.cls}">${inner}</td>` };
  const key = `${x.id}|${c.ds}`, words = `${x.name}, ${c.d} ${MONTHS[+c.ds.slice(5, 7) - 1]}: ${done || e?.status === 2 ? STATE[e.status] : part ? 'partly done' : 'not marked'}${e?.amount != null ? `, ${fmtAmount(x, e.amount)}` : ''}`;
  return { done, html: `<td class="c${c.cls}${cls}${key === justMarked && e ? ' pop-in' : ''}" role="gridcell" tabindex="-1" data-h="${esc(x.id)}" data-day="${c.ds}" aria-label="${esc(words)}"${e?.amount != null ? ` title="${esc(fmtAmount(x, e.amount))}"` : ''}>${inner}</td>` };
}
const noteCell = c => { const n = getNote(c.ds); return `<td class="note${c.cls}" role="gridcell" tabindex="-1" data-day="${c.ds}" aria-label="Note, ${c.d} ${MONTHS[+c.ds.slice(5, 7) - 1]}: ${n ? esc(n) : 'none'}"${n ? ` title="${esc(n)}"` : ''}>${n ? NOTE_ICON : ''}</td>`; };

/** Classes for each day: weekend, today, read-only, future, last month. */
function withClasses(list, live) {
  const s = state.settings, t = today();
  return list.map(c => ({ ...c, cls: `${s.weekends && (c.wd === 0 || c.wd === 6) ? ' we' : ''}${s.highlightToday && c.ds === t ? ' td' : ''}${live && c.ds > t ? ' fu' : live && !canEdit(c.ds) ? ' ro' : ''}${c.lead ? ' lead' : ''}` }));
}
const sub = c => c.lead ? `<i>${MONTHS[+c.ds.slice(5, 7) - 1]}</i>` : state.settings.weekdays ? `<i>${WEEKDAY_LETTERS[c.wd]}</i>` : '';

/** Builds the table in the chosen layout. Settings uses it too, for the live preview (live = false). */
export function gridHTML(o) {
  const days = withClasses(daysShown(o.y, o.m, o.live, o.days), o.live);
  return state.settings.layout === 'cols' ? colsHTML(o, days) : rowsHTML(o, days);
}

/** Habits down the side, dates across the top (like the printed card). */
function rowsHTML({ habits, get, rows, live }, days) {
  const line = (name, cells, end = '', attr = '') => `<tr${attr}><th class="nm pin" scope="row">${name}</th>${cells}<td class="tot">${end}</td></tr>`;
  let h = `<colgroup><col class="cn">${days.map(c => `<col class="d${c.lead ? ' lead' : ''}">`).join('')}<col class="ct"></colgroup><thead><tr><th class="hn pin" scope="col">Habit</th>${days.map(c => `<th scope="col" class="day${c.cls}" data-head="${c.ds}">${c.d}${sub(c)}</th>`).join('')}<th class="tot" scope="col">Done</th></tr></thead><tbody>`;
  for (const x of habits) {
    let count = 0;
    const cells = days.map(c => { const r = cell(x, c, live, get); if (r.done && !c.lead) count++; return r.html; }).join('');
    h += line(`<div class="nmx">${live ? `<button class="hname" title="${esc(x.name)}: see stats">${esc(x.name)}</button>` : `<span class="hname">${esc(x.name)}</span>`}${live ? habitTag(x) : ''}</div>`, cells, count || '', ` data-h="${esc(x.id)}" style="--hc:${esc(inkOf(x))}"`);
  }
  if (live) h += line('<span class="nlabel">Notes</span>', days.map(noteCell).join(''), '', ' class="notes"');
  const blank = days.map(c => `<td class="b${c.cls}"></td>`).join('');
  for (let i = 0, n = Math.max(live ? 1 : 0, rows - habits.length - (live ? 1 : 0)); i < n; i++) h += line(live && !i ? `<button class="add" id="addb">${icon('plus')} Add a habit</button>` : '', blank, '', ' class="blank"');
  return h + '</tbody>';
}

/** Habits across the top, dates going down. */
function colsHTML({ habits, get, live }, days) {
  const n = habits.map(() => 0);
  let h = `<colgroup><col class="cd">${habits.map(() => '<col>').join('')}${live ? '<col class="cnote"><col class="cadd">' : ''}</colgroup><thead><tr><th class="hn pin" scope="col">Date</th>${habits.map(x =>
    `<th class="hh" scope="col" data-h="${esc(x.id)}" style="--hc:${esc(inkOf(x))}">${live ? `<button class="hname" title="${esc(x.name)}: see stats">${esc(x.name)}</button>${habitTag(x)}` : `<span class="hname">${esc(x.name)}</span>`}</th>`).join('')}${live ? `<th class="hh" scope="col"><span class="nlabel">Notes</span></th><th class="hh"><button class="add" id="addb" aria-label="Add a habit">${icon('plus')}</button></th>` : ''}</tr></thead><tbody>`;
  for (const c of days) h += `<tr class="${c.cls.trim()}"><th class="dt${c.cls}" scope="row" data-head="${c.ds}"><b>${c.d}</b>${sub(c)}</th>${habits.map((x, i) => {
    const r = cell(x, c, live, get); if (r.done && !c.lead) n[i]++;
    return r.html.replace('<td', `<td style="--hc:${esc(inkOf(x))}"`);
  }).join('')}${live ? noteCell(c) + `<td class="b${c.cls}"></td>` : ''}</tr>`;
  return h + `</tbody><tfoot><tr><th class="tot" scope="row">Done</th>${habits.map((x, i) => `<td class="tot" style="--hc:${esc(inkOf(x))}">${n[i] || ''}</td>`).join('')}${live ? '<td class="tot"></td><td class="tot"></td>' : ''}</tr></tfoot>`;
}

export function renderTracker() {
  if (!root || root.hidden) return;
  const { y, m } = view, s = state.settings, ym = `${y}-${pad(m + 1)}`, t = today(), $ = q => root.querySelector(q);
  const habits = activeHabits(), here = ym === t.slice(0, 7);

  renderToday();
  $('#ttl').textContent = s.title || 'Habit tracker';
  $('#motto').textContent = s.motto || '';
  $('#yv').textContent = y;
  $('#now').hidden = here;
  $('#tabs').innerHTML = MONTHS.map((n, i) => `<button data-m="${i}" aria-pressed="${i === m}" aria-label="${MONTHS_LONG[i]}">${n}</button>`).join('');

  const had = grid.contains(document.activeElement) ? document.activeElement.dataset : null;
  if (had?.day) focusKey ||= `${had.h || ''}|${had.day}`;
  grid.innerHTML = gridHTML({ y, m, habits, rows: s.rows, live: true });
  fit(grid, box);
  if (scrolledFor !== ym) { scrolledFor = ym; scrollToToday(); }

  // one box is reachable with Tab; arrow keys do the rest
  const [fh, fd] = focusKey.split('|');
  const spot = (fd && grid.querySelector(`td[data-day="${fd}"]${fh ? `[data-h="${fh}"]` : '.note'}`)) || grid.querySelector(`td.c[data-day="${t}"]`) || grid.querySelector('td.c[data-day]');
  if (spot) { spot.tabIndex = 0; if (fd) spot.focus({ preventScroll: true }); }
  focusKey = ''; justMarked = '';

  renderMonth(habits, y, m, ym, t);
  $('#tips').hidden = !habits.length;
}

/** The month so far, one line per habit. Counts from the day a habit began, and today only once it's marked. */
function renderMonth(habits, y, m, ym, t) {
  const el = root.querySelector('#msum'), here = ym === t.slice(0, 7), starts = habitStarts();
  if (!habits.length && here) { // the very first visit
    el.hidden = false; el.classList.add('empty');
    el.innerHTML = `<h2>Start with one small habit</h2><p class="sub">Something you can do in ten minutes. Mark it each day and watch the row fill up.</p><button class="btn primary" id="first">${icon('plus')} Add your first habit</button>`;
    el.querySelector('#first').onclick = e => openAdd(e.currentTarget);
    return;
  }
  el.classList.remove('empty');
  el.hidden = !habits.length || ym > t.slice(0, 7);
  if (el.hidden) return;
  const last = here ? t : `${ym}-${daysInMonth(y, m)}`;
  const lines = habits.map(h => {
    const pw = +h.per_week, start = starts.get(h.id);
    let done = 0, of = 0, word = 'days';
    if (pw && here) { done = doneInWeek(h, weekStartOf(t)); of = pw; word = 'this week'; }
    else if (pw) {
      word = 'weeks';
      for (let ws = weekStartOf(`${ym}-01`); ws <= last; ws = addDays(ws, 7)) {
        if (addDays(ws, 3).slice(0, 7) !== ym || addDays(ws, 6) < start) continue; // a week belongs to the month its middle falls in
        const hit = doneInWeek(h, ws) >= pw;
        if (!hit && ws < start) continue;
        of++; if (hit) done++;
      }
    } else for (let d = start > `${ym}-01` ? start : `${ym}-01`; d <= last; d = addDays(d, 1)) {
      const e = getEntry(h.id, d);
      if (isDone(h, e)) { done++; of++; } else if (e?.status !== 2 && d !== t) of++;
    }
    const pct = of ? Math.min(100, Math.round(done / of * 100)) : 0;
    return `<a class="mline" href="#stats" data-h="${esc(h.id)}" style="--hc:${esc(inkOf(h))}"><span class="hname">${esc(h.name)}</span><span class="meter"><i style="width:${pct}%"></i></span><b>${of ? `${done}<small> / ${of} ${of === 1 && word !== 'this week' ? word.slice(0, -1) : word}</small>` : '<small>starts today</small>'}</b></a>`;
  });
  el.innerHTML = `<h2>${MONTHS_LONG[m]}${here ? ' so far' : ` ${y}`}</h2><div class="mlines">${lines.join('')}</div>`;
}
