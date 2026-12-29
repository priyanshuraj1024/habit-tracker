// Starts the app: checks sign-in, loads data, switches between pages.
import { DEMO, getClient } from './supabase.js?v=20261230001659';
import { state, load, onChange, onStatus, refresh, clearLocal, hasUnsaved } from './store.js?v=20261230001659';
import { applyTheme } from './theme.js?v=20261230001659';
import { showAuth, hideAuth } from './auth.js?v=20261230001659';
import { mountTracker, renderTracker, jumpToToday } from './tracker.js?v=20261230001659';
import { mountSettings, renderSettings } from './settings.js?v=20261230001659';
import { mountStudy, renderStudy, resetStudy } from './study.js?v=20261230001659';
import { mountStats, renderStats, openStatsFor } from './stats.js?v=20261230001659';

const $ = s => document.querySelector(s);
const VIEWS = ['tracker', 'stats', 'settings', 'study'];
let view = 'tracker', started = false;

/* ---------- save status pill ---------- */
onStatus(s => {
  const el = $('#sync');
  el.textContent = { saving: 'Saving…', saved: '✓ Saved', offline: 'Offline: will save when back online' }[s] || s;
  el.classList.toggle('bad', s === 'offline');
});

/* ---------- pages ---------- */
function route() {
  const h = location.hash.slice(1);
  view = VIEWS.includes(h) ? h : 'tracker';
  for (const v of VIEWS) $('#view-' + v).hidden = v !== view;
  document.querySelectorAll('nav.views a').forEach(a => a.toggleAttribute('aria-current', a.dataset.view === view));
  render();
  scrollTo(0, 0);
}

function render() {
  applyTheme();
  if (view === 'tracker') renderTracker();
  if (view === 'settings') renderSettings();
  if (view === 'stats') renderStats();
  if (view === 'study') renderStudy();
}

async function openApp(user) {
  hideAuth();
  $('#app').hidden = false;
  if (!started) {
    started = true;
    mountTracker($('#view-tracker'));
    mountSettings($('#view-settings'));
    mountStats($('#view-stats'));
    mountStudy($('#view-study'));
    // tap a habit's name on the card to see its stats
    $('#view-tracker').addEventListener('click', e => {
      const n = e.target.closest('.hname'), id = n?.closest('[data-h]')?.dataset.h;
      if (id) { openStatsFor(id); location.hash = 'stats'; }
    });
    onChange(render);
    addEventListener('hashchange', route);
    // coming back to the app (e.g. after using it on your phone) pulls the latest data
    // coming back to the app: jump to today, then pull the latest from the cloud
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (view === 'tracker' && Date.now() - hiddenAt > 60000) jumpToToday(); // away for over a minute
      refresh();
    });
    addEventListener('beforeunload', e => { if (hasUnsaved()) e.preventDefault(); });
  }
  route();
  await load(user);
  if (DEMO) $('#sync').textContent = 'Demo: saved in this browser';
}

function closeApp() {
  clearLocal();
  resetStudy();
  $('#app').hidden = true;
  showAuth('signin');
}

/* ---------- install as an app + offline support ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Chrome / Brave / Edge offer their own install prompt; keep it for the button in Settings
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.installPrompt = e; document.dispatchEvent(new Event('installable')); });
addEventListener('appinstalled', () => { window.installPrompt = null; document.dispatchEvent(new Event('installable')); });
// back online: send anything waiting and pull the latest
addEventListener('online', () => setTimeout(refresh, 1500));

/* ---------- start ---------- */
(async function start() {
  if (DEMO) return openApp({ id: 'demo', email: 'demo' });

  const sb = await getClient();
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { $('#app').hidden = true; return showAuth('newpass'); }
    if (event === 'SIGNED_OUT') return closeApp();
    if (event === 'USER_UPDATED' && session?.user && !$('#auth').hidden) { state.user = null; return setTimeout(() => openApp(session.user), 0); }
    if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
      if (state.user?.id === session.user.id) return; // already open (e.g. token refresh)
      // let Supabase finish its own work before we query (avoids a known deadlock)
      setTimeout(() => openApp(session.user), 0);
    }
    if (event === 'INITIAL_SESSION' && !session) showAuth('signin');
  });
})();
