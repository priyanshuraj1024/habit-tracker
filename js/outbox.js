// The outbox: every change waits here until the cloud confirms it.
//
// - Each waiting change is stored in full in localStorage, so closing the app, losing
//   signal or being signed out never loses it, and it is never "guessed" later.
// - One change per item: a newer change to the same item replaces the older one.
// - Parents go first (a habit before its marks), and similar changes travel together.
import { clientFor, stillSignedIn, DEMO } from './supabase.js?v=20261230010446';

const LEVEL = { settings: 0, habits: 0, study_terms: 0, study_subjects: 1, entries: 2, day_notes: 2, study_log: 2 };
const TIMEOUT = 15000;

let uid = null;                 // whose changes these are
const box = new Map();          // key -> { id, t: table, a: 'up' | 'del' | 'patch', row | eq | patch, at }
const touched = new Map();      // key -> when it last changed here (protects it from older cloud data)
let clock = 0, flushing = null, timer = null, backoff = 2000, online = true;
let onStatus = () => {}, onRejected = () => {};

export const setOutboxHandlers = h => { onStatus = h.status; onRejected = h.rejected; };

/* ---------- storage (shared safely between open tabs) ---------- */
const slot = () => `ht.outbox.${uid}`;
const read = () => { try { return JSON.parse(localStorage.getItem(slot()) || '{}'); } catch { return {}; } };
const write = o => { try { Object.keys(o).length ? localStorage.setItem(slot(), JSON.stringify(o)) : localStorage.removeItem(slot()); } catch {} };

/** Open this person's outbox and pick up anything left from last time. */
export function openOutbox(userId) {
  uid = userId; box.clear(); touched.clear(); clearTimeout(timer); backoff = 2000;
  if (DEMO) return;
  for (const [k, op] of Object.entries(read())) box.set(k, { ...op, at: 0 });
}

/** Changes still waiting, optionally only some tables. */
export const waiting = tables => [...box.entries()].filter(([, op]) => !tables || tables.includes(op.t)).map(([key, op]) => ({ key, ...op }));
export const waitingCount = () => box.size;

/** True if the item changed here and must not be overwritten by data fetched since `mark`. */
export const isProtected = (key, mark) => box.has(key) || (touched.get(key) || 0) > mark;
export const nowMark = () => clock;

/** Add a change. delay = wait a little in case more changes to the same item follow (sliders). */
export function enqueue(key, op, delay = 0) {
  touched.set(key, ++clock);
  if (DEMO) return;
  if (op.a === 'patch') op = { ...op, patch: { ...box.get(key)?.patch, ...op.patch } }; // add to what's already waiting
  op = { ...op, id: `${Date.now()}-${clock}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now() + delay };
  box.set(key, op);
  const o = read(); o[key] = op; write(o);
  report();
  schedule(delay);
}
/** Forget waiting changes (their parent was deleted). */
export function discard(test) {
  const o = read();
  for (const k of [...box.keys()]) if (test(k)) { box.delete(k); delete o[k]; }
  write(o);
}

function report() { onStatus(!online || !navigator.onLine ? 'offline' : box.size ? 'saving' : 'saved'); }
function schedule(ms) { clearTimeout(timer); timer = setTimeout(flush, Math.max(0, ms)); }

function settle(key, op) {
  if (box.get(key)?.id === op.id) box.delete(key);
  const o = read();
  if (o[key]?.id === op.id) { delete o[key]; write(o); }
}

const withTimeout = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), TIMEOUT))]);

/** ok = saved, later = try again (no signal, server busy), never = the server will not accept it */
async function send(sb, table, action, payload) {
  try {
    const q = sb.from(table);
    if (action === 'patch') { // settings: change only these keys, so two devices never undo each other
      const cur = await withTimeout(q.select('data').maybeSingle());
      if (cur.error) return !cur.status || cur.status === 401 || cur.status >= 429 ? 'later' : 'never';
      payload = { data: { ...cur.data?.data, ...payload }, updated_at: new Date().toISOString() };
      action = 'up';
    }
    const r = action === 'up' ? await withTimeout(sb.from(table).upsert(payload)) : await withTimeout(sb.from(table).delete().match(payload));
    if (!r.error) return stillSignedIn(uid) ? 'ok' : 'later'; // without a sign-in a delete "works" but removes nothing
    const s = r.status || 0;
    if (s === 0 || s === 401 || s === 408 || s === 429 || s >= 500) { if (s === 0) online = false; return 'later'; }
    console.warn('Not accepted', table, r.error);
    return 'never';
  } catch { online = false; return 'later'; }
}

/** Send everything that is waiting. Safe to call any time. Resolves true when the outbox is empty. */
export function flush(all = false) {
  if (DEMO) return Promise.resolve(true);
  return flushing ||= run(all === true).finally(() => { flushing = null; report(); if (box.size) schedule(nextDelay()); });
}
function nextDelay() {
  const soon = Math.min(...[...box.values()].map(o => o.at)) - Date.now();
  return soon > 0 ? soon : backoff;
}

async function run(all) {
  if (!navigator.onLine) { online = false; return false; }
  if (!box.size) return true;
  const who = uid;
  for (;;) {
    let sb;
    try { sb = await clientFor(who); } catch { return false; } // signed out or no signal: keep everything for later
    if (uid !== who) return false;
    const ready = [...box.entries()].filter(([, o]) => all || o.at <= Date.now());
    if (!ready.length) return !box.size;
    const lvl = Math.min(...ready.map(([, o]) => LEVEL[o.t] ?? 2));
    const now = ready.filter(([, o]) => (LEVEL[o.t] ?? 2) === lvl);
    const table = now[0][1].t, ups = now.filter(([, o]) => o.t === table && o.a === 'up').slice(0, 200);
    let failed = false;

    if (ups.length) {
      let res = await send(sb, table, 'up', ups.map(([, o]) => o.row));
      if (res === 'never' && ups.length > 1) {           // one bad item: send them one by one to find it
        for (const [k, o] of ups) {
          const one = await send(sb, table, 'up', o.row);
          if (one === 'later') { failed = true; break; }
          settle(k, o); if (one === 'never') onRejected(k);
        }
      } else if (res === 'later') failed = true;
      else for (const [k, o] of ups) { settle(k, o); if (res === 'never') onRejected(k); }
    } else if (now[0][1].a === 'patch') {
      const [k, o] = now[0], res = await send(sb, table, 'patch', o.patch);
      if (res === 'later') failed = true; else { settle(k, o); if (res === 'never') onRejected(k); }
    } else {
      const dels = now.filter(([, o]) => o.t === table && o.a === 'del').slice(0, 6);
      const rs = await Promise.all(dels.map(([, o]) => send(sb, table, 'del', o.eq)));
      dels.forEach(([k, o], i) => { if (rs[i] === 'later') failed = true; else { settle(k, o); if (rs[i] === 'never') onRejected(k); } });
    }
    if (failed) { backoff = Math.min(60000, backoff * 1.7); return false; }
    online = true; backoff = 2000;
  }
}

export function setOnline(v) { online = v; if (v) backoff = 2000; report(); }
addEventListener('online', () => { setOnline(true); flush(); });
addEventListener('offline', () => setOnline(false));
// leaving the app: don't wait for slider pauses, send now
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && box.size) flush(true); });
