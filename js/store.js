// All app data lives here: habits, marked days and settings.
// The UI changes `state` instantly; outbox.js then delivers the change to Supabase.
// A copy is kept in localStorage so the card shows immediately when the app opens.

import { clientFor, stillSignedIn, DEMO } from './supabase.js?v=20261230235327';
import { today, addDays } from './dates.js?v=20261230235327';
import { readable, valid } from './color.js?v=20261230235327';
import { openOutbox, enqueue, discard, flush, waiting, isProtected, nowMark, setOnline } from './outbox.js?v=20261230235327';

export const DEFAULT_SETTINGS = {
  theme: 'classic',
  colors: { desk: '#a3765c', frame: '#1a1a1a', card: '#ffffff', ink: '#1a1a1a', grid: '#8c8c8c', accent: '#ff7a1a', tab: '#ffffff' },
  mark: 'x',
  pen: 2.2,
  habitMarks: {},          // habit id -> its own filling, when it has one
  patSize: 1,              // size of the repeating patterns
  wash: false,             // light tint behind the filling
  wobble: true,
  nameFont: 'Caveat',
  nameSize: 22,
  nameCase: 'upper',
  title: 'Habit tracker',
  weekdays: true,
  weekends: true,
  highlightToday: true,
  rows: 8,
  lockPast: true,   // when on, only today and the 2 days before it can be changed
  // Phase 2: look & feel
  bgStyle: 'solid',        // solid | gradient | dots | grid
  lineWidth: 1,            // grid line thickness in px
  lineStyle: 'solid',      // solid | dashed | dotted
  boxShape: 'square',      // square | rounded | circle
  boxGap: 3,               // space between boxes (rounded/circle only)
  rowHeight: 34,
  cardRadius: 18,
  cardShadow: true,        // (old setting, replaced by `shadow`)
  cardBorder: false,       // (old setting, replaced by `outline`)
  // card frame
  cardWidth: 'full',       // full | medium | narrow
  cardPad: 'comfy',        // compact | comfy | spacious
  shadow: 'soft',          // none | soft | strong | hard
  outline: 'off',          // off | thin | thick
  outlineColor: 'frame',   // frame | ink | accent
  tilt: 0,                 // -1 | 0 | 1  (a slight angle, like a card on a desk)
  deco: 'none',            // none | pin | tape | magnet
  paper: 'plain',          // plain | lined | dots | grid
  paperAlpha: 100,         // 70-100: below 100 the card turns see-through like frosted glass
  // card header
  headerStyle: 'solid',    // solid | gradient | stripes | light
  titleAlign: 'left',      // left | center
  titleSize: 17,
  titleSpacing: 'normal',  // tight | normal | wide
  titleCase: 'upper',      // upper | none
  motto: '',               // optional line under the title
  showDone: true,          // the Done column
  months: 'tabs',          // how the header shows months: tabs, letters, bar, arrows, menu, big, plain, hidden, wheel, side, bottom, corner
  showHeader: true,        // the title strip (can be hidden when the month is in the grid's corner)
  nameCol: 0,              // width of the habit-name column in px (0 = automatic)
  nameWrap: 'cut',         // cut = one line ending in …, wrap = up to two lines
  tabShape: 'square',      // square | round | text
  headFont: 'Montserrat',
  inkMode: 'habit',        // habit = each habit its own colour, one = single colour
  ink: '#d6403a',
  weekStart: 1,
  studyTerm: null,         // which study-mode term is open
  layout: 'rows',          // rows = habits down the side, cols = habits across the top (dates go down)
  nudge: true,             // the Today strip above the card
  appBadge: true,          // number on the installed app's icon
};

/** The colour a habit is drawn in: your choice, nudged lighter or darker only if it would be hard to read on the card. */
export const inkOf = h => readable(state.settings.inkMode === 'one' ? state.settings.ink : h.color, valid(state.settings.colors.card));

export const HABIT_COLORS = ['#d6403a', '#2f63d6', '#2f9a55', '#7b4bd6', '#e07a1f', '#1a9aa0', '#d6438f', '#8a6d3b'];

export const state = {
  user: null,
  ready: false,               // false until there is something real to show (saved copy or cloud)
  habits: [],                 // [{id, name, color, kind, sort, archived, created_on, ...}]
  entries: new Map(),         // 'habitId|YYYY-MM-DD' -> { status: 1|2, amount }
  notes: new Map(),           // 'YYYY-MM-DD' -> note text
  settings: structuredClone(DEFAULT_SETTINGS),
  loadedYears: new Set(),     // years fetched from the cloud since the app opened
};

/* ---------- change notifications ---------- */
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
let muted = 0, missed = false;
const emit = () => { if (muted) missed = true; else listeners.forEach(fn => fn()); };
/** Several changes, one redraw. */
function together(fn) { muted++; try { fn(); } finally { if (!--muted && missed) { missed = false; emit(); } } }

/* ---------- copy on this device ---------- */
const cacheKey = () => DEMO ? 'ht.demo' : `ht.cache.${state.user?.id}`;
let cacheTimer = null;
function writeCache() {
  clearTimeout(cacheTimer); cacheTimer = null;
  if (!state.user) return;
  try {
    localStorage.setItem(cacheKey(), JSON.stringify({ habits: state.habits, entries: [...state.entries], notes: [...state.notes], settings: state.settings }));
  } catch { /* storage full or blocked: the outbox and the cloud copy still have everything */ }
}
const saveCache = () => { cacheTimer ||= setTimeout(writeCache, 200); };
addEventListener('pagehide', () => { if (cacheTimer) writeCache(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && cacheTimer) writeCache(); });

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
    if (!c) return false;
    state.habits = c.habits || [];
    state.entries = new Map(c.entries || []);
    state.notes = new Map(c.notes || []);
    state.settings = mergeSettings(c.settings);
    return true;
  } catch { return false; }
}

export function mergeSettings(s) {
  const d = structuredClone(DEFAULT_SETTINGS);
  // carry over the old on/off shadow and outline choices
  if (s && s.shadow === undefined && s.cardShadow === false) s = { ...s, shadow: 'none' };
  if (s && s.outline === undefined && s.cardBorder === true) s = { ...s, outline: 'thin' };
  return { ...d, ...(s || {}), colors: { ...d.colors, ...((s && s.colors) || {}) } };
}

/* ---------- opening ---------- */
/** Show what this device already has, straight away. The cloud is checked afterwards by sync(). */
export function openLocal(user) {
  state.user = user; state.ready = false; state.loadedYears = new Set();
  state.habits = []; state.entries = new Map(); state.notes = new Map(); state.settings = structuredClone(DEFAULT_SETTINGS);
  settingsLog = [];
  openOutbox(user.id);
  if (readCache() || DEMO) state.ready = true;
  upgradeOldUnsaved();
  waiting().forEach(applyWaiting); // changes that never reached the cloud win over the saved copy
  emit();
}

function applyWaiting({ key, t, a, row, patch }) {
  if (t === 'settings') state.settings = mergeSettings({ ...state.settings, ...patch });
  if (t === 'habits') {
    const id = key.slice(2);
    state.habits = state.habits.filter(h => h.id !== id);
    if (a === 'up') state.habits.push({ ...row });
  }
  if (t === 'entries') a === 'up' ? state.entries.set(key.slice(2), { status: row.status, amount: row.amount }) : state.entries.delete(key.slice(2));
  if (t === 'day_notes') a === 'up' ? state.notes.set(row.day, row.note) : state.notes.delete(key.slice(2));
}

/** Older versions stored only the names of unsaved items. Re-send the ones we still have; never delete on a guess. */
function upgradeOldUnsaved() {
  const k = cacheKey() + '.unsaved';
  let keys = [];
  try { keys = JSON.parse(localStorage.getItem(k) || '[]'); localStorage.removeItem(k); } catch {}
  if (DEMO || !state.ready) return;
  for (const key of keys) {
    const id = key.slice(2);
    if (key === 'settings') saveSettings(state.settings, 0);
    if (key.startsWith('h:')) { const h = state.habits.find(x => x.id === id); if (h) saveHabit(h); }
    if (key.startsWith('e:') && state.entries.has(id)) saveEntry(id);
    if (key.startsWith('n:') && state.notes.has(id)) saveNote(id);
  }
}

/* ---------- checking the cloud ---------- */
const yearOf = d => +d.slice(0, 4);
let syncing = null, syncingFor = null, again = false;

async function fetchYear(sb, y) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('entries').select('habit_id,day,status,amount')
      .gte('day', `${y}-01-01`).lte('day', `${y}-12-31`).order('day').order('habit_id').range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const n = await sb.from('day_notes').select('day,note').gte('day', `${y}-01-01`).lte('day', `${y}-12-31`);
  if (n.error) throw n.error;
  return { y, rows, notes: n.data };
}

/** Replace one year with the cloud's version, except items changed here since the fetch began. */
function applyYear({ y, rows, notes }, mark) {
  for (const k of [...state.entries.keys()]) if (yearOf(k.slice(-10)) === y && !isProtected('e:' + k, mark)) state.entries.delete(k);
  for (const r of rows) { const k = `${r.habit_id}|${r.day}`; if (!isProtected('e:' + k, mark)) state.entries.set(k, { status: r.status, amount: r.amount }); }
  for (const k of [...state.notes.keys()]) if (yearOf(k) === y && !isProtected('n:' + k, mark)) state.notes.delete(k);
  for (const r of notes) if (!isProtected('n:' + r.day, mark)) state.notes.set(r.day, r.note);
  state.loadedYears.add(y);
}

/** Send what's waiting, then bring in the latest from the cloud. The screen only changes once, at the end. */
export function sync() {
  if (DEMO || !state.user) return Promise.resolve(false);
  if (syncing && syncingFor !== state.user.id) return syncing.then(sync); // someone else just signed in here
  if (syncing) { again = true; return syncing; } // the running check may have read older data, so look once more after it
  syncingFor = state.user.id;
  return syncing = (async () => {
    const who = syncingFor;
    try {
      await flush();
      const sb = await clientFor(who), mark = nowMark();
      const years = new Set([yearOf(today()), yearOf(addDays(today(), -10)), ...state.loadedYears]);
      const [s, h, ...ys] = await Promise.all([
        sb.from('settings').select('data').maybeSingle(),
        sb.from('habits').select('*').order('sort'),
        ...[...years].map(y => fetchYear(sb, y)),
      ]);
      if (s.error || h.error) throw s.error || h.error;
      if (state.user?.id !== who || !stillSignedIn(who)) return false; // signed out meanwhile
      if (s.data) state.settings = mergeSettings({ ...s.data.data, ...recentSettings(mark) });
      const mine = new Map(state.habits.map(x => [x.id, x])), theirs = new Map(h.data.map(x => [x.id, x]));
      state.habits = [...new Set([...theirs.keys(), ...mine.keys()])]
        .map(id => isProtected('h:' + id, mark) ? mine.get(id) : theirs.get(id)).filter(Boolean);
      ys.forEach(y => applyYear(y, mark));
      const known = new Set(state.habits.map(x => x.id));
      for (const k of [...state.entries.keys()]) if (!known.has(k.slice(0, -11))) state.entries.delete(k);
      state.ready = true;
      setOnline(true); saveCache(); emit();
      return true;
    } catch (e) {
      console.warn('Could not reach the cloud', e?.message || e);
      if (state.user?.id === who) setOnline(false);
      return false;
    } finally { syncing = null; if (again) { again = false; setTimeout(sync, 0); } }
  })();
}

const loadingYears = new Map();
/** Fetch a year that isn't loaded yet (browsing back, or full-history stats). */
export function ensureYear(y) {
  if (DEMO || !state.user || state.loadedYears.has(y)) return Promise.resolve();
  if (!loadingYears.has(y)) loadingYears.set(y, (async () => {
    try {
      const who = state.user.id, sb = await clientFor(who), mark = nowMark(), data = await fetchYear(sb, y);
      if (state.user?.id === who && stillSignedIn(who)) { applyYear(data, mark); saveCache(); emit(); }
    } catch { /* offline: the copy on this device stays on screen */ } finally { loadingYears.delete(y); }
  })());
  return loadingYears.get(y);
}
/** Every year since the first habit (streaks need the whole history). */
export async function ensureHistory() {
  const now = yearOf(today());
  let first = now - 1; // past days can be filled in before a habit was created
  for (const h of state.habits) first = Math.min(first, yearOf(h.created_on || today()) || now);
  await Promise.all(Array.from({ length: now - first + 1 }, (_, i) => ensureYear(first + i)));
}

/* ---------- habits ---------- */
export const activeHabits = () => state.habits.filter(h => !h.archived).sort((a, b) => a.sort - b.sort);
export const allHabits = () => [...state.habits].sort((a, b) => a.sort - b.sort);
export const habitById = id => state.habits.find(h => h.id === id);

const saveHabit = h => enqueue('h:' + h.id, { t: 'habits', a: 'up', row: {
  id: h.id, name: h.name, color: h.color, kind: h.kind || 'check', goal: h.goal ?? null, unit: h.unit ?? null,
  per_week: h.per_week || 0, sort: h.sort, archived: !!h.archived, created_on: h.created_on,
} });

export function addHabit(name, more = {}) {
  const used = state.habits.map(h => h.color);
  const h = {
    id: crypto.randomUUID(), name: name.trim().slice(0, 60),
    color: HABIT_COLORS.find(c => !used.includes(c)) || HABIT_COLORS[state.habits.length % HABIT_COLORS.length],
    kind: 'check', goal: null, unit: null, per_week: 0,
    sort: Math.max(0, ...state.habits.map(x => x.sort)) + 1, archived: false, created_on: today(), ...more,
  };
  state.habits.push(h); saveHabit(h); saveCache(); emit();
  return h;
}
export function updateHabit(id, patch) {
  const h = habitById(id); if (!h) return;
  Object.assign(h, patch); saveHabit(h); saveCache(); emit();
}
export function moveHabit(id, dir) {
  const list = allHabits(), i = list.findIndex(h => h.id === id), j = i + dir;
  if (i < 0 || !list[j]) return;
  [list[i], list[j]] = [list[j], list[i]];
  together(() => list.forEach((h, n) => { if (h.sort !== n) updateHabit(h.id, { sort: n }); }));
}
export function deleteHabit(id) {
  state.habits = state.habits.filter(h => h.id !== id);
  for (const k of [...state.entries.keys()]) if (k.startsWith(id + '|')) state.entries.delete(k);
  discard(k => k.startsWith('e:' + id + '|'));
  enqueue('h:' + id, { t: 'habits', a: 'del', eq: { id } }); // its marks go with it
  saveCache(); emit();
}

/* ---------- marks ---------- */
export const getEntry = (habitId, day) => state.entries.get(`${habitId}|${day}`);

function saveEntry(k) {
  const habit_id = k.slice(0, -11), day = k.slice(-10), e = state.entries.get(k);
  enqueue('e:' + k, e
    ? { t: 'entries', a: 'up', row: { habit_id, day, status: e.status, amount: e.amount ?? null, updated_at: new Date().toISOString() } }
    : { t: 'entries', a: 'del', eq: { habit_id, day } });
}
/** Put a day back exactly as it was (used by Undo). */
export function putEntry(habitId, day, e) {
  const k = `${habitId}|${day}`;
  if (e) state.entries.set(k, { status: e.status, amount: e.amount ?? null }); else state.entries.delete(k);
  saveEntry(k); saveCache(); emit();
}
/** status: 0 = clear, 1 = done, 2 = rest day */
export const setEntry = (habitId, day, status) => putEntry(habitId, day, status ? { status, amount: null } : null);
/** For count / time habits: amount 0 clears the day. */
export function setAmount(habitId, day, amount) {
  amount = Math.min(100000, Math.max(0, Math.round(+amount * 100) / 100 || 0));
  putEntry(habitId, day, amount ? { status: 1, amount } : null);
}

export const isAmount = h => h.kind === 'count' || h.kind === 'time';
/** Has this habit's goal been met on this day? (tick habits: marked; count/time: reached the goal) */
export function isDone(h, e) {
  if (!e || e.status !== 1) return false;
  // a plain tick made before the habit became a count/time habit still counts as done
  if (isAmount(h) && e.amount != null) return e.amount >= (+h.goal || 1);
  return true;
}

/** First day of every habit: when it was created or its first mark, whichever is earlier. */
export function habitStarts() {
  const t = today(), first = new Map(state.habits.map(h => [h.id, h.created_on || t]));
  for (const k of state.entries.keys()) { const id = k.slice(0, -11), d = k.slice(-10); if (first.has(id) && d < first.get(id)) first.set(id, d); }
  return first;
}

/* ---------- notes on a day ---------- */
export const getNote = day => state.notes.get(day) || '';
function saveNote(day) {
  const note = state.notes.get(day);
  enqueue('n:' + day, note ? { t: 'day_notes', a: 'up', row: { day, note } } : { t: 'day_notes', a: 'del', eq: { day } });
}
export function setNote(day, text) {
  text = (text || '').trim().slice(0, 280);
  if (text === getNote(day)) return;
  if (text) state.notes.set(day, text); else state.notes.delete(day);
  saveNote(day); saveCache(); emit();
}

/* ---------- settings ---------- */
// Only the changed settings are sent, so changes from your phone and your Mac add up instead of undoing each other.
let settingsLog = [];
function saveSettings(patch, delay) {
  patch = structuredClone(patch);
  enqueue('settings', { t: 'settings', a: 'patch', patch }, delay);
  settingsLog = [...settingsLog.slice(-80), { at: nowMark(), patch }];
}
/** Settings changed here that the cloud's copy (fetched since `mark`) may not include yet. */
const recentSettings = mark => Object.assign({}, ...settingsLog.filter(x => x.at > mark).map(x => x.patch), waiting(['settings'])[0]?.patch);

export function updateSettings(patch) {
  Object.assign(state.settings, patch);
  saveSettings(patch, 600); saveCache(); emit();
}

/** Can this day be changed right now? Future days never; with the lock on, only today and the 2 days before. */
export function canEdit(day) {
  const t = today();
  return day <= t && (!state.settings.lockPast || day >= addDays(t, -2));
}

/** Leave the account on this device. forget = also remove the copy kept here. */
export function closeStore(forget) {
  if (cacheTimer) writeCache();
  if (forget) { try { localStorage.removeItem(cacheKey()); } catch {} }
  state.user = null; state.ready = false; state.habits = []; state.entries = new Map(); state.notes = new Map();
  state.settings = structuredClone(DEFAULT_SETTINGS); state.loadedYears = new Set();
}
