// Settings page. Phase 1: habits, the past-days lock, card basics and account.
// Themes, colours, lines, box shapes, marks and fonts arrive in Phase 2.
import { state, allHabits, addHabit, updateHabit, moveHabit, deleteHabit, updateSettings } from './store.js?v=20261226003810';
import { DEMO } from './supabase.js?v=20261226003810';
import { signOut } from './auth.js?v=20261226003810';
import { esc } from './ui.js?v=20261226003810';

let root, armedDelete = null;

export function mountSettings(el) {
  root = el;

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'add-habit') { const i = root.querySelector('#new-habit'); if (i.value.trim()) { addHabit(i.value); i.value = ''; } return; }
    if (b.id === 'signout') { signOut(); return; }
    const row = b.closest('.he'); if (!row) return;
    const id = row.dataset.id, h = state.habits.find(x => x.id === id); if (!h) return;
    if (b.dataset.act === 'up') moveHabit(id, -1);
    if (b.dataset.act === 'down') moveHabit(id, 1);
    if (b.dataset.act === 'archive') updateHabit(id, { archived: !h.archived });
    if (b.dataset.act === 'delete') {
      if (armedDelete !== id) { armedDelete = id; renderSettings(); return; }
      armedDelete = null; deleteHabit(id);
    }
  });

  root.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'lock') return updateSettings({ lockPast: t.checked });
    if (t.id === 'rows') return updateSettings({ rows: +t.value });
    if (t.id === 'title') return updateSettings({ title: t.value.trim() || 'Habit tracker' });
    const row = t.closest('.he'); if (!row) return;
    const id = row.dataset.id, h = state.habits.find(x => x.id === id); if (!h) return;
    if (t.dataset.f === 'name') { const v = t.value.trim(); if (v) updateHabit(id, { name: v.slice(0, 60) }); else t.value = h.name; }
    if (t.dataset.f === 'color') updateHabit(id, { color: t.value });
  });

  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'new-habit') root.querySelector('#add-habit').click(); });
}

export function renderSettings() {
  if (!root || root.hidden) return;
  // don't rebuild while the person is typing in a text box here
  const a = document.activeElement;
  if (a && root.contains(a) && a.matches('input[type=text]')) return;

  const s = state.settings, list = allHabits();
  root.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <div class="panels">
      <div class="pan wide">
        <h2>Habits</h2>
        <p class="sub">Habits carry over to every month automatically. Archived habits leave the card but keep their history.</p>
        <div class="hl">${list.map((h, i) => `
          <div class="he${h.archived ? ' arch' : ''}" data-id="${esc(h.id)}" style="--hc:${esc(h.color)}">
            <input type="color" data-f="color" value="${esc(h.color)}" aria-label="Colour for ${esc(h.name)}">
            <input type="text" data-f="name" value="${esc(h.name)}" maxlength="60" aria-label="Habit name">
            <div class="acts">
              <button class="btn sm" data-act="up" ${i ? '' : 'disabled'} aria-label="Move up">↑</button>
              <button class="btn sm" data-act="down" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
              <button class="btn sm" data-act="archive">${h.archived ? 'Restore' : 'Archive'}</button>
              <button class="btn sm danger${armedDelete === h.id ? ' sure' : ''}" data-act="delete">${armedDelete === h.id ? 'Tap again: delete with all its history' : 'Delete'}</button>
            </div>
          </div>`).join('') || '<p class="sub">No habits yet.</p>'}
        </div>
        <div class="row" style="margin-top:10px">
          <input type="text" id="new-habit" maxlength="60" placeholder="New habit name" aria-label="New habit name" style="flex:1">
          <button class="btn primary" id="add-habit">Add habit</button>
        </div>
      </div>

      <div class="pan">
        <h2>Past days</h2>
        <p class="sub">Stops you from quietly changing old days. Future days can never be marked.</p>
        <label class="row"><input type="checkbox" id="lock" ${s.lockPast ? 'checked' : ''}> Lock past days (only today and the 2 days before can be changed)</label>
      </div>

      <div class="pan">
        <h2>Card</h2>
        <p class="sub">More looks (themes, colours, lines, box shapes, marks, fonts) are coming next.</p>
        <label class="row">Title <input type="text" id="title" maxlength="30" value="${esc(s.title)}" style="flex:1"></label>
        <label class="row">Rows on the card <input type="number" id="rows" min="3" max="15" value="${s.rows}" style="width:80px;min-height:44px;border-radius:10px;border:1px solid var(--grid);padding:0 10px;background:transparent;color:var(--ink)"></label>
      </div>

      <div class="pan">
        <h2>Account</h2>
        ${DEMO
          ? '<p class="sub">Demo mode: data is saved in this browser only, because the app isn\'t connected to Supabase yet.</p>'
          : `<p class="sub">Signed in as <b>${esc(state.user?.email)}</b>. You stay signed in on this device until you sign out.</p>
             <button class="btn" id="signout">Sign out</button>`}
      </div>
    </div>`;
}
