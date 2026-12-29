// Starts the app: shows the saved card at once, checks sign-in, keeps everything up to date, switches pages.
import { DEMO, getClient, storedUser } from './supabase.js?v=20261230020053';
import { state, openLocal, sync, onChange, closeStore } from './store.js?v=20261230020053';
import { setOutboxHandlers, flush, waitingCount } from './outbox.js?v=20261230020053';
import { applyTheme } from './theme.js?v=20261230020053';
import { showAuth, hideAuth, linkProblem } from './auth.js?v=20261230020053';
import { mountTracker, renderTracker, jumpToToday, resetScroll } from './tracker.js?v=20261230020053';
import { mountSettings, renderSettings } from './settings.js?v=20261230020053';
import { mountStudy, renderStudy, resetStudy, syncStudy } from './study.js?v=20261230020053';
import { mountStats, renderStats, openStatsFor } from './stats.js?v=20261230020053';
import { toast, closePopover, popoverOpen } from './ui.js?v=20261230020053';
import { today, toDate } from './dates.js?v=20261230020053';

const $ = s => document.querySelector(s);
const VIEWS = ['tracker', 'stats', 'study', 'settings'];
const TITLES = { stats: 'Stats', study: 'Study', settings: 'Settings' };
let view = 'tracker', started = false, offlineSaid = false;

/* ---------- save status ---------- */
const LABEL = { saving: 'Saving', saved: 'Saved', offline: 'Offline' };
const HELP = { saving: 'Sending your changes to the cloud', saved: 'Everything is saved to your account', offline: 'Changes are kept on this device and saved when you are back online' };
setOutboxHandlers({
  status(s) {
    const el = $('#sync');
    if (DEMO) s = 'saved';
    el.dataset.s = s; el.title = DEMO ? 'Demo: saved in this browser only' : HELP[s];
    el.querySelector('span').textContent = DEMO ? 'Demo' : LABEL[s];
    if (s === 'offline' && !offlineSaid && waitingCount()) { offlineSaid = true; toast("You're offline. Your changes are safe here and will save when you're back."); }
    if (s === 'saved') offlineSaid = false;
  },
  rejected() { toast("One change couldn't be saved, so the last saved version is shown."); setTimeout(syncAll, 300); },
});

/* ---------- pages ---------- */
function route() {
  const h = location.hash.slice(1);
  view = VIEWS.includes(h) ? h : 'tracker';
  closePopover();
  for (const v of VIEWS) $('#view-' + v).hidden = v !== view;
  document.documentElement.dataset.view = view;
  document.querySelectorAll('nav.views a').forEach(a => a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = view === 'tracker' ? 'Habit tracker' : `${TITLES[view]} · Habit tracker`;
  scrollTo(0, 0);
  if (view === 'tracker') resetScroll();
  render();
}

function render() {
  applyTheme();
  $('#bar-title').textContent = TITLES[view] || toDate(today()).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' });
  $('#wait').hidden = state.ready;
  $('main').hidden = !state.ready;
  if (!state.ready) return;
  ({ tracker: renderTracker, stats: renderStats, study: renderStudy, settings: renderSettings })[view]();
}

let failedFirst = false, checked = 0;
async function syncAll() {
  checked = Date.now();
  const ok = await sync();
  if (!state.user) return;
  failedFirst = !ok && !state.ready && !DEMO;
  $('#wait').classList.toggle('failed', failedFirst);
  if (ok) syncStudy();
}

function openApp(user) {
  hideAuth();
  $('#app').hidden = false;
  if (!started) {
    started = true;
    mountTracker($('#view-tracker'));
    mountStats($('#view-stats'));
    mountStudy($('#view-study'));
    mountSettings($('#view-settings'));
    $('#wait button').onclick = () => { $('#wait').classList.remove('failed'); syncAll(); };
    // tap a habit's name on the card to see its stats
    $('#view-tracker').addEventListener('click', e => {
      const id = (e.target.closest('.hname') || e.target.closest('.mline'))?.closest('[data-h]')?.dataset.h;
      if (id) { openStatsFor(id); location.hash = 'stats'; }
    });
    onChange(render);
    addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', onVisible);
    addEventListener('online', () => setTimeout(syncAll, 800));
    setInterval(newDay, 20000);
    // left open side by side with the phone: look for its changes when you come back to the window, and now and then
    addEventListener('focus', () => { if (Date.now() - checked > 60000) syncAll(); });
    setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - checked > 600000) syncAll(); }, 60000);
  }
  openLocal(user);
  route();
  syncAll();
}

/* ---------- coming back, new days, new versions ---------- */
let hiddenAt = 0, day = today();
function newDay() {
  if (day === today()) return;
  day = today();
  if (view === 'tracker') jumpToToday(); else render();
}
const busy = () => popoverOpen() || !!document.activeElement?.matches('input:not([type=checkbox]):not([type=range]), textarea, select');

async function onVisible() {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  const away = Date.now() - hiddenAt;
  day = today();
  if (view === 'tracker' && away > 60000 && !busy()) jumpToToday();
  syncAll();
  if (away > 60000 && await newVersion() && !busy()) location.reload(); // instant: the card opens from this device's copy
}

/** Has a newer version been published since this page was opened? */
async function newVersion() {
  try {
    const mine = import.meta.url.split('v=')[1];
    const html = await (await fetch('./index.html', { cache: 'no-store' })).text();
    const theirs = html.match(/app\.js\?v=(\w+)/)?.[1];
    return !!(mine && theirs && mine !== theirs);
  } catch { return false; }
}

/* ---------- leaving ---------- */
let leaving = false;
/** Sign out on purpose. Returns false if there are unsaved changes and `force` isn't set. */
async function leave(force) {
  if (waitingCount() && !force) { await Promise.race([flush(true), new Promise(r => setTimeout(r, 6000))]); if (waitingCount()) return false; }
  leaving = true;
  const sb = await getClient();
  await sb.auth.signOut({ scope: 'local' });
  return true;
}
document.addEventListener('ask-leave', async e => e.detail.done(await leave(e.detail.force))); // from Settings

function closeApp() {
  const kept = waitingCount();
  closePopover();
  closeStore(leaving && !kept); // an expired sign-in keeps this device's copy
  resetStudy();
  $('#app').hidden = true;
  applyTheme();
  showAuth('signin', leaving ? '' : kept ? 'Please sign in again. Your unsaved changes are still here and will be saved.' : 'Please sign in again to continue.');
  leaving = false;
}

/* ---------- install as an app + offline support ---------- */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Chrome / Brave / Edge offer their own install prompt; keep it for the button in Settings
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.installPrompt = e; document.dispatchEvent(new Event('installable')); });
addEventListener('appinstalled', () => { window.installPrompt = null; document.dispatchEvent(new Event('installable')); });

/* ---------- start ---------- */
(async function start() {
  if (DEMO) return openApp({ id: 'demo', email: 'demo' });

  const params = new URLSearchParams(location.hash.slice(1));
  const problem = linkProblem(params);                       // an expired email link, for example
  let recovering = params.get('type') === 'recovery';        // coming back from "reset password"
  if (problem) history.replaceState(null, '', location.pathname);

  const saved = storedUser();
  if (saved && !recovering) openApp(saved);                  // no waiting: show the card now
  else applyTheme();

  let sb;
  try { sb = await getClient(); } catch { if (!saved) showAuth('signin', "Can't reach the internet. Check your connection and reload."); return; }
  sb.auth.onAuthStateChange((event, session) => {
    // step out of Supabase's own callback before doing anything (it holds a lock)
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { recovering = true; $('#app').hidden = true; return showAuth('newpass'); }
      if (event === 'SIGNED_OUT') return closeApp();
      if (event === 'USER_UPDATED' && recovering && session) { recovering = false; toast('Password changed'); return openApp(session.user); }
      if (event === 'TOKEN_REFRESHED') return flush();
      if (session?.user && !recovering) {
        if (state.user?.id === session.user.id) { state.user.email = session.user.email; return flush(); }
        return openApp(session.user);
      }
      // no session: really signed out, or just offline with a sign-in that couldn't be renewed yet?
      if (event === 'INITIAL_SESSION' && !session && !recovering && !storedUser()) { if (state.user) closeApp(); else if ($('#auth').hidden) showAuth('signin', problem); }
    }, 0);
  });
})();
