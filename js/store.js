// All app data lives here: habits, marked days and settings.
// The UI changes `state` instantly, then the change is saved to Supabase in the background.
// A copy is cached in localStorage so the card shows immediately when the app opens.

import { getClient, DEMO } from './supabase.js?v=20261230002557';
import { today } from './dates.js?v=20261230002557';

export const DEFAULT_SETTINGS = {
  theme: 'classic',
  colors: { desk: '#a3765c', frame: '#1a1a1a', card: '#ffffff', ink: '#1a1a1a', grid: '#8c8c8c', accent: '#ff7a1a', tab: '#ffffff' },
  mark: 'x',
  pen: 2.2,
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
  nameCol: 0,              // width of the habit-name column in px (0 = automatic)
  nameWrap: 'cut',         // cut = one line ending in …, wrap = up to two lines
  tabShape: 'square',      // square | round | text
  headFont: 'Montserrat',
  inkMode: 'habit',        // habit = each habit its own colour, one = single colour
  ink: '#d6403a',
  weekStart: 1,
  studyTerm: null,         // which study-mode term is open
  layout: 'rows',
  nudge: true,             // banner when habits are still unmarked today
  appBadge: true,          // number on the installed app's icon          // rows = habits down the side, cols = habits across the top (dates go down)
};

/** The colour a habit is drawn in, depending on the ink setting. */
export const inkOf = h => state.settings.inkMode === 'one' ? state.settings.ink : h.color;

export const HABIT_COLORS = ['#d6403a', '#2f63d6', '#2f9a55', '#7b4bd6', '#e07a1f', '#1a9aa0', '#d6438f', '#222222'];

export const state = {
  user: null,
  habits: [],                 // [{id, name, color, kind, sort, archived, created_on, ...}]
  entries: new Map(),         // 'habitId|YYYY-MM-DD' -> { status: 1|2, amount }
  notes: new Map(),           // 'YYYY-MM-DD' -> note text
  settings: structuredClone(DEFAULT_SETTINGS),
  loadedYears: new Set(),
};

/* ---------- change notifications ---------- */
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => fn());

let statusFn = () => {};
export const onStatus = fn => { statusFn = fn; };

/* ---------- local cache ---------- */
const cacheKey = () => DEMO ? 'ht.demo' : `ht.cache.${state.user?.id}`;

function saveCache() {
  try {
    localStorage.setItem(cacheKey(), JSON.stringify({
      habits: state.habits,
      entries: [...state.entries],
      notes: [...state.notes],
      settings: state.settings,
      years: [...state.loadedYears],
    }));
  } catch { /* storage full or blocked: cloud copy is still fine */ }
}

function loadCache() {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
    if (!c) return false;
    state.habits = c.habits || [];
    state.entries = new Map(c.entries || []);
    state.notes = new Map(c.notes || []);
    state.settings = mergeSettings(c.settings);
    if (DEMO) state.loadedYears = new Set(c.years || []);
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

/* ---------- save queue: latest change per item wins, failed saves retry ---------- */
const pending = new Map(); // key -> async fn
const running = new Set();
let retryTimer = null;

const unsavedKey = () => cacheKey() + '.unsaved';
function rememberUnsaved() {
  try { localStorage.setItem(unsavedKey(), JSON.stringify([...new Set([...pending.keys(), ...running])].filter(k => !k.startsWith('x:')))); } catch {}
}

function queue(key, fn) {
  saveCache();
  if (DEMO) return;
  pending.set(key, fn);
  rememberUnsaved();
  statusFn('saving');
  pump(key);
}

async function pump(key) {
  if (running.has(key) || !pending.has(key)) return;
  const fn = pending.get(key);
  pending.delete(key);
  running.add(key);
  try {
    const { error } = await fn();
    if (error) throw error;
  } catch (e) {
    console.warn('Save failed, will retry', key, e);
    if (!pending.has(key)) pending.set(key, fn);
    statusFn('offline');
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { retryTimer = null; [...pending.keys()].forEach(pump); }, 5000);
  } finally {
    running.delete(key);
  }
  if (pending.has(key) && !retryTimer) pump(key);
  rememberUnsaved();
  if (!pending.size && !running.size) statusFn('saved');
}
addEventListener('online', () => [...pending.keys()].forEach(pump));

export const hasUnsaved = () => pending.size + running.size > 0;

/** Save something in the background with the same retry rules (used by Study mode). */
export const saveLater = (key, fn) => queue(key, fn);
export { emit as notifyChange };

/* ---------- loading ---------- */
/** Re-send changes that were made offline and never reached the cloud (the app was closed before it could save). */
function resendUnsaved() {
  let keys = [];
  try { keys = JSON.parse(localStorage.getItem(unsavedKey()) || '[]'); } catch {}
  for (const k of keys) {
    if (k === 'settings') { const data = structuredClone(state.settings); queue(k, async () => (await getClient()).from('settings').upsert({ data, updated_at: new Date().toISOString() })); }
    else if (k.startsWith('h:')) {
      const id = k.slice(2), h = state.habits.find(x => x.id === id);
      queue(k, async () => h ? (await getClient()).from('habits').upsert(habitRow(h)) : (await getClient()).from('habits').delete().eq('id', id));
    } else if (k.startsWith('e:')) {
      const [hid, day] = k.slice(2).split('|'), e = state.entries.get(`${hid}|${day}`);
      queue(k, async () => e
        ? (await getClient()).from('entries').upsert({ habit_id: hid, day, status: e.status, amount: e.amount ?? null, updated_at: new Date().toISOString() })
        : (await getClient()).from('entries').delete().eq('habit_id', hid).eq('day', day));
    } else if (k.startsWith('n:')) {
      const day = k.slice(2), note = state.notes.get(day);
      queue(k, async () => note ? (await getClient()).from('day_notes').upsert({ day, note }) : (await getClient()).from('day_notes').delete().eq('day', day));
    }
  }
  return keys.length;
}

/** Wait (up to ms) until everything queued has been saved. */
function whenSaved(ms) {
  return new Promise(res => {
    const t0 = Date.now(), tick = () => (!pending.size && !running.size) || Date.now() - t0 > ms ? res() : setTimeout(tick, 150);
    tick();
  });
}

export async function load(user) {
  state.user = user;
  state.loadedYears = new Set();
  if (loadCache()) emit();
  if (DEMO) { emit(); return; }

  // first push anything saved offline last time, so the cloud copy below includes it
  if (resendUnsaved()) await whenSaved(8000);
  if (pending.size || running.size) { statusFn('offline'); return; } // still offline: keep working from this device's copy

  const sb = await getClient();
  const [s, h] = await Promise.all([
    sb.from('settings').select('data').maybeSingle(),
    sb.from('habits').select('*').order('sort'),
  ]);
  if (s.error || h.error) { statusFn('offline'); return; }
  state.settings = mergeSettings(s.data?.data);
  state.habits = h.data;
  state.entries = new Map();
  state.notes = new Map();
  await ensureYear(new Date().getFullYear(), true);
  statusFn('saved');
  emit();
}

/** Fetch one year's marks (in pages of 1000 rows). */
export async function ensureYear(y, force = false) {
  if (DEMO || (!force && state.loadedYears.has(y))) return;
  const sb = await getClient();
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('entries')
      .select('habit_id,day,status,amount')
      .gte('day', `${y}-01-01`).lte('day', `${y}-12-31`)
      .order('day').range(from, from + 999);
    if (error) { statusFn('offline'); return; }
    rows.push(...data);
    if (data.length < 1000) break;
  }
  // replace that year's entries, but keep any change that hasn't finished saving
  for (const k of [...state.entries.keys()]) {
    if (k.slice(-10, -6) === String(y) && !pending.has('e:' + k) && !running.has('e:' + k)) state.entries.delete(k);
  }
  for (const r of rows) {
    const k = `${r.habit_id}|${r.day}`;
    if (!pending.has('e:' + k) && !running.has('e:' + k)) state.entries.set(k, { status: r.status, amount: r.amount });
  }
  // notes for the year
  const n = await sb.from('day_notes').select('day,note').gte('day', `${y}-01-01`).lte('day', `${y}-12-31`);
  if (!n.error) {
    for (const k of [...state.notes.keys()]) if (k.startsWith(y + '-') && !pending.has('n:' + k) && !running.has('n:' + k)) state.notes.delete(k);
    for (const r of n.data) if (!pending.has('n:' + r.day) && !running.has('n:' + r.day)) state.notes.set(r.day, r.note);
  }
  state.loadedYears.add(y);
  saveCache();
  emit();
}

/** Load every year from the oldest habit up to now (stats need the whole history for streaks). */
export async function ensureHistory() {
  const now = new Date().getFullYear();
  let first = now - 1; // always include last year, in case past days were filled in
  for (const h of state.habits) { const y = +String(h.created_on || '').slice(0, 4); if (y && y < first) first = y; }
  for (let y = now; y >= first; y--) await ensureYear(y);
}

/** Re-fetch everything (used when the app comes back to the foreground on another device). */
export async function refresh() {
  if (DEMO || !state.user || hasUnsaved()) return;
  const years = [...state.loadedYears];
  await load(state.user);
  for (const y of years) await ensureYear(y, true);
}

/* ---------- habits ---------- */
export const activeHabits = () => state.habits.filter(h => !h.archived).sort((a, b) => a.sort - b.sort);
export const allHabits = () => [...state.habits].sort((a, b) => a.sort - b.sort);

const habitRow = h => ({
  id: h.id, name: h.name, color: h.color, kind: h.kind, goal: h.goal ?? null, unit: h.unit ?? null,
  per_week: h.per_week, sort: h.sort, archived: h.archived, created_on: h.created_on,
});

export function addHabit(name) {
  const used = state.habits.map(h => h.color);
  const h = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 60),
    color: HABIT_COLORS.find(c => !used.includes(c)) || HABIT_COLORS[state.habits.length % HABIT_COLORS.length],
    kind: 'check', goal: null, unit: null, per_week: 0,
    sort: Math.max(0, ...state.habits.map(x => x.sort)) + 1,
    archived: false,
    created_on: today(),
  };
  state.habits.push(h);
  emit();
  queue('h:' + h.id, async () => (await getClient()).from('habits').upsert(habitRow(h)));
  return h;
}

export function updateHabit(id, patch) {
  const h = state.habits.find(x => x.id === id);
  if (!h) return;
  Object.assign(h, patch);
  emit();
  const row = habitRow(h);
  queue('h:' + id, async () => (await getClient()).from('habits').upsert(row));
}

export function moveHabit(id, dir) {
  const list = allHabits();
  const i = list.findIndex(h => h.id === id), j = i + dir;
  if (i < 0 || !list[j]) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((h, n) => { if (h.sort !== n) updateHabit(h.id, { sort: n }); });
}

export function deleteHabit(id) {
  state.habits = state.habits.filter(h => h.id !== id);
  for (const k of [...state.entries.keys()]) if (k.startsWith(id + '|')) state.entries.delete(k);
  for (const k of [...pending.keys()]) if (k.startsWith('e:' + id + '|')) pending.delete(k);
  emit();
  pending.delete('h:' + id);
  queue('h:' + id, async () => (await getClient()).from('habits').delete().eq('id', id)); // entries go with it
}

/* ---------- marks ---------- */
export const getEntry = (habitId, day) => state.entries.get(`${habitId}|${day}`);

/** status: 0 = clear, 1 = done, 2 = rest day */
export function setEntry(habitId, day, status) {
  const k = `${habitId}|${day}`;
  if (status) state.entries.set(k, { status, amount: null });
  else state.entries.delete(k);
  emit();
  queue('e:' + k, async () => {
    const sb = await getClient();
    return status
      ? sb.from('entries').upsert({ habit_id: habitId, day, status, amount: null, updated_at: new Date().toISOString() })
      : sb.from('entries').delete().eq('habit_id', habitId).eq('day', day);
  });
}

/** For count / time habits: amount 0 clears the day. */
export function setAmount(habitId, day, amount) {
  const k = `${habitId}|${day}`;
  amount = Math.max(0, Math.round(+amount * 100) / 100 || 0);
  if (amount) state.entries.set(k, { status: 1, amount });
  else state.entries.delete(k);
  emit();
  queue('e:' + k, async () => {
    const sb = await getClient();
    return amount
      ? sb.from('entries').upsert({ habit_id: habitId, day, status: 1, amount, updated_at: new Date().toISOString() })
      : sb.from('entries').delete().eq('habit_id', habitId).eq('day', day);
  });
}

/** Has this habit's goal been met on this day? (tick habits: marked; count/time: reached the goal) */
export function isDone(h, e) {
  if (!e || e.status !== 1) return false;
  // a plain tick made before the habit became a count/time habit still counts as done
  if ((h.kind === 'count' || h.kind === 'time') && e.amount != null) return e.amount >= (+h.goal || 1);
  return true;
}

/* ---------- notes on a day ---------- */
export const getNote = day => state.notes.get(day) || '';

export function setNote(day, text) {
  text = (text || '').trim().slice(0, 280);
  if (text) state.notes.set(day, text); else state.notes.delete(day);
  emit();
  queue('n:' + day, async () => {
    const sb = await getClient();
    return text
      ? sb.from('day_notes').upsert({ day, note: text })
      : sb.from('day_notes').delete().eq('day', day);
  });
}

/* ---------- settings ---------- */
let settingsTimer = null;
export function updateSettings(patch) {
  Object.assign(state.settings, patch);
  emit();
  saveCache();
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => {
    const data = structuredClone(state.settings);
    queue('settings', async () => (await getClient()).from('settings').upsert({ data, updated_at: new Date().toISOString() }));
  }, 500);
}

/** Can this day be changed right now? Future days never; with the lock on, only today and the 2 days before. */
export function canEdit(day) {
  const t = today();
  if (day > t) return false;
  if (!state.settings.lockPast) return true;
  const d0 = new Date(), cut = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - 2);
  const c = `${cut.getFullYear()}-${String(cut.getMonth() + 1).padStart(2, '0')}-${String(cut.getDate()).padStart(2, '0')}`;
  return day >= c;
}

export function clearLocal() {
  try { localStorage.removeItem(cacheKey()); } catch {}
  state.user = null; state.habits = []; state.entries = new Map(); state.notes = new Map();
  state.settings = structuredClone(DEFAULT_SETTINGS); state.loadedYears = new Set();
}
