// Study mode: terms (semesters) → subjects → exams, modules and a study-time log.
// Lives on its own page so the main habit tracker stays clean.
import { getClient, DEMO } from './supabase.js?v=20261230002557';
import { state, saveLater, updateSettings, canEdit, HABIT_COLORS } from './store.js?v=20261230002557';
import { MONTHS, MONTHS_LONG, WEEKDAY_LETTERS, dayStr, daysInMonth, today, addDays, toDate, pad } from './dates.js?v=20261230002557';
import { esc, toast, popover } from './ui.js?v=20261230002557';
import { weekStartOf } from './tracker.js?v=20261230002557';

/* ======================= data ======================= */
const S = { terms: [], subjects: [], log: new Map(), loadedFor: null, missingTables: false };
const LS = () => DEMO ? 'ht.study.demo' : `ht.study.${state.user?.id}`;
const now = new Date();
const view = { y: now.getFullYear(), m: now.getMonth() };
let root;

// VIT pattern by default; every exam can be renamed, re-dated or removed
const DEFAULT_EXAMS = [['Quiz 1', null], ['Quiz 2', null], ['CAT-1', 50], ['CAT-2', 50], ['FAT', 100]];
const uid = () => crypto.randomUUID();

function cache() {
  try { localStorage.setItem(LS(), JSON.stringify({ terms: S.terms, subjects: S.subjects, log: [...S.log] })); } catch {}
}
function fromCache() {
  try {
    const c = JSON.parse(localStorage.getItem(LS()) || 'null');
    if (c) { S.terms = c.terms || []; S.subjects = c.subjects || []; S.log = new Map(c.log || []); }
  } catch {}
}

async function loadStudy() {
  S.loadedFor = state.user?.id;
  fromCache();
  if (DEMO) return render();
  render();
  const sb = await getClient();
  const [t, s] = await Promise.all([sb.from('study_terms').select('*').order('sort'), sb.from('study_subjects').select('*').order('sort')]);
  if (t.error || s.error) {
    // tables not created yet → show the one-time setup note
    if (/does not exist|schema cache|not find/i.test((t.error || s.error).message)) S.missingTables = true;
    return render();
  }
  S.missingTables = false;
  S.terms = t.data; S.subjects = s.data.map(x => ({ ...x, data: x.data || {} }));
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('study_log').select('subject_id,day,minutes').order('day').range(from, from + 999);
    if (error) break;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  S.log = new Map(rows.map(r => [`${r.subject_id}|${r.day}`, r.minutes]));
  cache();
  render();
}

const save = (key, fn) => { cache(); if (!DEMO) saveLater(key, async () => fn(await getClient())); };

const currentTerm = () => {
  const live = S.terms.filter(t => !t.archived);
  return S.terms.find(t => t.id === state.settings.studyTerm) || live[0] || S.terms[0] || null;
};
const termSubjects = term => S.subjects.filter(s => s.term_id === term?.id).sort((a, b) => a.sort - b.sort);

function addTerm(name) {
  const t = { id: uid(), name: name.slice(0, 60), sort: S.terms.length, archived: false };
  S.terms.push(t);
  save('t:' + t.id, sb => sb.from('study_terms').upsert(t));
  updateSettings({ studyTerm: t.id });
  render();
}
function updateTerm(id, patch) {
  const t = S.terms.find(x => x.id === id); if (!t) return;
  Object.assign(t, patch);
  const row = { id: t.id, name: t.name, sort: t.sort, archived: t.archived };
  save('t:' + id, sb => sb.from('study_terms').upsert(row));
  render();
}
function deleteTerm(id) {
  const subs = S.subjects.filter(s => s.term_id === id).map(s => s.id);
  S.terms = S.terms.filter(t => t.id !== id);
  S.subjects = S.subjects.filter(s => s.term_id !== id);
  for (const k of [...S.log.keys()]) if (subs.includes(k.split('|')[0])) S.log.delete(k);
  save('t:' + id, sb => sb.from('study_terms').delete().eq('id', id));
  if (state.settings.studyTerm === id) updateSettings({ studyTerm: null });
  render();
}

const subjectRow = s => ({ id: s.id, term_id: s.term_id, name: s.name, code: s.code || null, color: s.color, credits: s.credits ?? null, sort: s.sort, data: s.data });
function addSubject(term, name) {
  const used = S.subjects.filter(s => s.term_id === term.id).map(s => s.color);
  const s = {
    id: uid(), term_id: term.id, name: name.slice(0, 80), code: null, credits: null,
    color: HABIT_COLORS.find(c => !used.includes(c)) || HABIT_COLORS[used.length % HABIT_COLORS.length],
    sort: Math.max(0, ...S.subjects.map(x => x.sort)) + 1,
    data: { exams: DEFAULT_EXAMS.map(([n, max]) => ({ id: uid(), name: n, date: null, max, score: null })), modules: [] },
  };
  S.subjects.push(s);
  save('s:' + s.id, sb => sb.from('study_subjects').upsert(subjectRow(s)));
  render();
}
function updateSubject(id, patch, redraw = true) {
  const s = S.subjects.find(x => x.id === id); if (!s) return;
  Object.assign(s, patch);
  const row = subjectRow(s);
  save('s:' + id, sb => sb.from('study_subjects').upsert(row));
  if (redraw) render();
}
const updateData = (id, fn, redraw = true) => {
  const s = S.subjects.find(x => x.id === id); if (!s) return;
  const data = structuredClone(s.data || {}); data.exams ||= []; data.modules ||= [];
  fn(data);
  updateSubject(id, { data }, redraw);
};
function deleteSubject(id) {
  S.subjects = S.subjects.filter(s => s.id !== id);
  for (const k of [...S.log.keys()]) if (k.startsWith(id + '|')) S.log.delete(k);
  save('s:' + id, sb => sb.from('study_subjects').delete().eq('id', id));
  render();
}
function moveSubject(term, id, dir) {
  const list = termSubjects(term), i = list.findIndex(s => s.id === id), j = i + dir;
  if (!list[j]) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((s, n) => { if (s.sort !== n) updateSubject(s.id, { sort: n }, false); });
  render();
}
function setMinutes(subjectId, day, minutes) {
  const k = `${subjectId}|${day}`;
  minutes = Math.max(0, Math.min(1440, Math.round(+minutes || 0)));
  if (minutes) S.log.set(k, minutes); else S.log.delete(k);
  save('l:' + k, sb => minutes
    ? sb.from('study_log').upsert({ subject_id: subjectId, day, minutes })
    : sb.from('study_log').delete().eq('subject_id', subjectId).eq('day', day));
  render();
}

/* ======================= helpers ======================= */
const hm = m => { m = Math.round(m || 0); const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? ' ' + r + 'm' : ''}` : `${r}m`; };
const short = m => m >= 60 ? `${Math.round(m / 6) / 10}h` : `${m}m`;
const prettyDay = d => toDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const daysUntil = d => Math.round((toDate(d) - toDate(today())) / 864e5);
const minutesIn = (sid, from, to) => { let t = 0; for (const [k, v] of S.log) { const [id, d] = k.split('|'); if (id === sid && d >= from && d <= to) t += v; } return t; };

/* ======================= page ======================= */
export function mountStudy(el) {
  root = el;
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'new-term') root.querySelector('#add-term')?.click();
    if (e.target.id === 'new-subject') root.querySelector('#add-subject')?.click();
    if (e.target.dataset.newmod) e.target.closest('.subj').querySelector('[data-act=add-module]')?.click();
  });
}

export function renderStudy() {
  if (!root || root.hidden) return;
  if (S.loadedFor !== state.user?.id) return loadStudy();
  render();
}

let armed = null; // two-tap delete

function render() {
  if (!root || root.hidden) return;
  const a = document.activeElement;
  if (a && root.contains(a) && a.matches('input[type=text], input[type=number], input[type=date], textarea')) return; // don't wipe typing

  const term = currentTerm(), subs = termSubjects(term), t = today();
  const back = '<a class="btn" href="#tracker" style="display:inline-flex;align-items:center;text-decoration:none;background:var(--card);color:var(--ink)">← Back to tracker</a>';

  if (S.missingTables) {
    root.innerHTML = `<h1 class="page-title">Study mode</h1><div class="pan"><h2>One-time setup needed</h2>
      <p class="sub">Study mode needs 3 new tables in your database. In Supabase, open <b>SQL Editor → New query</b>, paste the file
      <a href="https://github.com/priyanshuraj1024/habit-tracker/blob/main/supabase/002_study_mode.sql" target="_blank" rel="noopener">supabase/002_study_mode.sql</a>, click <b>Run</b>, then reload this page.</p>${back}</div>`;
    return;
  }

  if (!term) {
    root.innerHTML = `<h1 class="page-title">Study mode</h1>
      <div class="pan"><h2>Start your first term</h2><p class="sub">A term holds this semester's subjects, exam dates, modules and study time. Next semester you start a new term and this one stays as history.</p>
      <div class="row"><input type="text" id="new-term" maxlength="60" placeholder="e.g. Winter Semester 2026-27" style="flex:1"><button class="btn primary" id="add-term">Create term</button></div></div>
      <div class="bottom-bar">${back}</div>`;
    return;
  }

  // ---------- coming up: exams across all subjects ----------
  const upcoming = [];
  for (const s of subs) for (const e of s.data?.exams || []) if (e.date && e.date >= t) upcoming.push({ s, e, left: daysUntil(e.date) });
  upcoming.sort((a, b) => a.e.date.localeCompare(b.e.date));
  const next = upcoming[0];
  const leftText = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;

  // ---------- week totals ----------
  const ws = weekStartOf(t), we = addDays(ws, 6);
  const weekTotal = subs.reduce((a, s) => a + minutesIn(s.id, ws, we), 0);

  // ---------- study log grid ----------
  const { y, m } = view, n = daysInMonth(y, m);
  let grid = `<colgroup><col class="cn">${'<col>'.repeat(n)}<col class="ct"></colgroup><thead><tr><th class="hn">Subject</th>`;
  for (let d = 1; d <= n; d++) { const ds = dayStr(y, m, d), wd = new Date(y, m, d).getDay(); grid += `<th class="${ds === t ? 'td' : ''}${wd === 0 || wd === 6 ? ' we' : ''}">${d}<i>${WEEKDAY_LETTERS[wd]}</i></th>`; }
  grid += '<th class="tot">Total</th></tr></thead><tbody>';
  for (const s of subs) {
    let tot = 0, cells = '';
    for (let d = 1; d <= n; d++) {
      const ds = dayStr(y, m, d), v = S.log.get(`${s.id}|${ds}`) || 0, wd = new Date(y, m, d).getDay();
      tot += v;
      cells += `<td class="c${ds === t ? ' td' : ''}${wd === 0 || wd === 6 ? ' we' : ''}${ds > t ? ' fu' : !canEdit(ds) ? ' ro' : ''}" data-s="${esc(s.id)}" data-d="${d}"${v ? ` title="${hm(v)}"` : ''}>${v ? `<span class="part">${short(v)}</span>` : ''}</td>`;
    }
    grid += `<tr style="--hc:${esc(s.color)}"><th class="nm"><span class="hname sname">${esc(s.code || s.name)}</span></th>${cells}<td class="tot">${tot ? short(tot) : ''}</td></tr>`;
  }
  grid += '</tbody>';

  const termOpts = S.terms.map(x => `<option value="${esc(x.id)}" ${x.id === term.id ? 'selected' : ''}>${esc(x.name)}${x.archived ? ' (archived)' : ''}</option>`).join('');

  root.innerHTML = `
    <div class="study-top">
      <h1 class="page-title">Study mode</h1>
      <div class="row">
        <select id="term-pick" aria-label="Term">${termOpts}<option value="__new">+ New term…</option></select>
        <input type="text" id="term-name" value="${esc(term.name)}" maxlength="60" aria-label="Term name">
        <button class="btn sm" data-act="archive-term">${term.archived ? 'Restore term' : 'Archive term'}</button>
        <button class="btn sm danger${armed === 'term' ? ' sure' : ''}" data-act="delete-term">${armed === 'term' ? 'Tap again: delete term and everything in it' : 'Delete term'}</button>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi">${next ? `<b>${next.left}<small> ${next.left === 1 ? 'day' : 'days'}</small></b><span>to ${esc(next.e.name)} · ${esc(next.s.code || next.s.name)}</span>` : '<b>–</b><span>no upcoming exam dates yet</span>'}</div>
      <div class="kpi"><b>${hm(weekTotal)}</b><span>studied this week</span></div>
      <div class="kpi"><b>${subs.length}</b><span>subjects this term</span></div>
      <div class="kpi"><b>${(() => { let d = 0, a = 0; subs.forEach(s => (s.data?.modules || []).forEach(md => { a++; if (md.done) d++; })); return a ? Math.round(d / a * 100) + '%' : '–'; })()}</b><span>of modules covered</span></div>
    </div>

    <div class="pan"><h2>Coming up</h2>
      ${upcoming.length ? `<div class="exams-up">${upcoming.slice(0, 8).map(u => `<div class="eu${u.left <= 3 ? ' soon' : ''}" style="--hc:${esc(u.s.color)}"><b>${u.left}</b><span class="d">${u.left === 1 ? 'day' : 'days'}</span><span class="w"><strong>${esc(u.e.name)}</strong> · ${esc(u.s.code || u.s.name)}<br><small>${prettyDay(u.e.date)} · ${leftText(u.left)}</small></span></div>`).join('')}</div>`
        : '<p class="sub">Add exam dates in each subject below and the countdown shows up here.</p>'}
    </div>

    <div class="card">
      <div class="band"><div class="ttl">Study log</div>
        <div class="yr"><button class="icon-btn" data-act="prev-month" aria-label="Previous month">‹</button><b>${MONTHS[m]} ${y}</b><button class="icon-btn" data-act="next-month" aria-label="Next month">›</button></div></div>
      <div class="sheet">${subs.length ? `<div class="gscroll"><table class="g study-g">${grid}</table></div>` : '<p class="sub">Add subjects below to start logging study time.</p>'}</div>
    </div>
    <p class="hint">Tap a box to log how long you studied that subject that day.</p>

    <h2 class="sec-title">Subjects</h2>
    <div class="subjects">${subs.map((s, i) => subjectCard(s, i, subs.length, ws, we)).join('')}</div>
    <div class="pan" style="margin-top:14px"><div class="row"><input type="text" id="new-subject" maxlength="80" placeholder="Add a subject, e.g. Database Systems" style="flex:1"><button class="btn primary" id="add-subject">Add subject</button></div>
      <p class="msg">New subjects start with Quiz 1, Quiz 2, CAT-1 (50), CAT-2 (50) and FAT (100). Rename, re-date or remove any of them.</p></div>

    <div class="bottom-bar">${back}</div>`;
}

function subjectCard(s, i, count, ws, we) {
  const d = s.data || {}, exams = d.exams || [], mods = d.modules || [];
  const doneMods = mods.filter(x => x.done).length, t = today();
  const scored = exams.filter(e => e.score != null && e.max);
  return `
  <div class="subj pan" data-id="${esc(s.id)}" style="--hc:${esc(s.color)}">
    <div class="subj-h">
      <input type="color" data-f="color" value="${esc(s.color)}" aria-label="Subject colour">
      <input type="text" data-f="name" class="subj-name" value="${esc(s.name)}" maxlength="80" aria-label="Subject name">
    </div>
    <div class="row subj-meta">
      <label>Code <input type="text" data-f="code" value="${esc(s.code || '')}" maxlength="20" placeholder="BCSE302L" style="width:120px"></label>
      <label>Credits <input type="number" data-f="credits" value="${s.credits ?? ''}" min="0" max="10" step="0.5" style="width:70px"></label>
    </div>
    <p class="msg">${hm(minutesIn(s.id, ws, we))} this week · ${hm(minutesIn(s.id, '0000', '9999'))} this term${scored.length ? ` · scored ${scored.reduce((a, e) => a + +e.score, 0)} / ${scored.reduce((a, e) => a + +e.max, 0)} so far` : ''}</p>

    <h3>Exams</h3>
    <div class="exams">${exams.map(e => `
      <div class="ex" data-ex="${esc(e.id)}">
        <input type="text" data-e="name" value="${esc(e.name)}" maxlength="30" aria-label="Exam name">
        <input type="date" data-e="date" value="${esc(e.date || '')}" aria-label="${esc(e.name)} date">
        <span class="sc"><input type="number" data-e="score" value="${e.score ?? ''}" min="0" step="0.5" placeholder="–" aria-label="Score"> / <input type="number" data-e="max" value="${e.max ?? ''}" min="0" step="1" placeholder="max" aria-label="Out of"></span>
        <span class="when">${e.date ? (e.date >= t ? (daysUntil(e.date) === 0 ? 'Today' : daysUntil(e.date) === 1 ? 'Tomorrow' : `in ${daysUntil(e.date)} days`) : 'Done') : 'No date yet'}</span>
        <button class="btn sm" data-act="del-exam" aria-label="Remove ${esc(e.name)}">×</button>
      </div>`).join('')}
    </div>
    <button class="btn sm" data-act="add-exam">+ Exam</button>

    <h3>Modules <span class="mprog">${mods.length ? `${doneMods} of ${mods.length} covered` : ''}</span></h3>
    ${mods.length ? `<div class="bp"><i style="width:${Math.round(doneMods / mods.length * 100)}%"></i></div>` : ''}
    <div class="mods">${mods.map(md => `
      <div class="md" data-md="${esc(md.id)}"><input type="checkbox" data-m="done" ${md.done ? 'checked' : ''} aria-label="Covered"><input type="text" data-m="name" value="${esc(md.name)}" maxlength="80" aria-label="Module name"><button class="btn sm" data-act="del-module" aria-label="Remove module">×</button></div>`).join('')}
    </div>
    <div class="row"><input type="text" data-newmod="1" maxlength="80" placeholder="Add a module or topic" style="flex:1"><button class="btn sm" data-act="add-module">Add</button>
      ${mods.length ? '' : '<button class="btn sm" data-act="add-7">Add Modules 1–7</button>'}</div>

    <div class="row subj-acts">
      <button class="btn sm" data-act="up" ${i ? '' : 'disabled'} aria-label="Move up">↑</button>
      <button class="btn sm" data-act="down" ${i < count - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
      <button class="btn sm danger${armed === s.id ? ' sure' : ''}" data-act="del-subject">${armed === s.id ? 'Tap again: delete subject and its study log' : 'Delete subject'}</button>
    </div>
  </div>`;
}

/* ======================= events ======================= */
function onClick(e) {
  const term = currentTerm();
  const cell = e.target.closest('td.c[data-s]');
  if (cell) return openMinutes(cell);
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'add-term') { const v = root.querySelector('#new-term').value.trim(); if (v) addTerm(v); return; }
  if (b.id === 'add-subject') { const i = root.querySelector('#new-subject'); const v = i.value.trim(); if (v && term) { i.value = ''; i.blur(); addSubject(term, v); } return; }
  const act = b.dataset.act; if (!act) return;
  if (act === 'prev-month') { view.m--; if (view.m < 0) { view.m = 11; view.y--; } return render(); }
  if (act === 'next-month') { view.m++; if (view.m > 11) { view.m = 0; view.y++; } return render(); }
  if (act === 'archive-term') return updateTerm(term.id, { archived: !term.archived });
  if (act === 'delete-term') { if (armed !== 'term') { armed = 'term'; return render(); } armed = null; return deleteTerm(term.id); }
  const card = b.closest('.subj'); if (!card) return;
  const id = card.dataset.id;
  if (act === 'up') return moveSubject(term, id, -1);
  if (act === 'down') return moveSubject(term, id, 1);
  if (act === 'del-subject') { if (armed !== id) { armed = id; return render(); } armed = null; return deleteSubject(id); }
  if (act === 'add-exam') return updateData(id, d => d.exams.push({ id: uid(), name: 'Exam', date: null, max: null, score: null }));
  if (act === 'del-exam') { const ex = b.closest('.ex').dataset.ex; return updateData(id, d => { d.exams = d.exams.filter(x => x.id !== ex); }); }
  if (act === 'add-module') {
    const inp = card.querySelector('[data-newmod]'), v = inp.value.trim(); if (!v) return;
    inp.value = ''; inp.blur();
    return updateData(id, d => d.modules.push({ id: uid(), name: v.slice(0, 80), done: false }));
  }
  if (act === 'add-7') return updateData(id, d => { for (let k = 1; k <= 7; k++) d.modules.push({ id: uid(), name: `Module ${k}`, done: false }); });
  if (act === 'del-module') { const md = b.closest('.md').dataset.md; return updateData(id, d => { d.modules = d.modules.filter(x => x.id !== md); }); }
}

function onChange(e) {
  const t = e.target;
  if (t.id === 'term-pick') {
    if (t.value === '__new') { const name = `Term ${S.terms.length + 1}`; addTerm(name); toast('New term created: rename it at the top'); return; }
    updateSettings({ studyTerm: t.value }); return render();
  }
  if (t.id === 'term-name') { const v = t.value.trim(); if (v) updateTerm(currentTerm().id, { name: v }); return; }
  const card = t.closest('.subj'); if (!card) return;
  const id = card.dataset.id, s = S.subjects.find(x => x.id === id); if (!s) return;
  if (t.dataset.f === 'name') { const v = t.value.trim(); if (v) updateSubject(id, { name: v }, false); else t.value = s.name; return; }
  if (t.dataset.f === 'code') return updateSubject(id, { code: t.value.trim() || null }, false);
  if (t.dataset.f === 'credits') return updateSubject(id, { credits: t.value === '' ? null : +t.value }, false);
  if (t.dataset.f === 'color') return updateSubject(id, { color: t.value });
  const ex = t.closest('.ex');
  if (ex && t.dataset.e) {
    const k = t.dataset.e;
    let v = t.value;
    if (k === 'score' || k === 'max') v = v === '' ? null : +v;
    if (k === 'date') v = v || null;
    if (k === 'name') v = v.trim() || 'Exam';
    return updateData(id, d => { const x = d.exams.find(z => z.id === ex.dataset.ex); if (x) x[k] = v; }, k === 'date');
  }
  const md = t.closest('.md');
  if (md && t.dataset.m === 'done') return updateData(id, d => { const x = d.modules.find(z => z.id === md.dataset.md); if (x) x.done = t.checked; });
  if (md && t.dataset.m === 'name') { const v = t.value.trim(); if (v) updateData(id, d => { const x = d.modules.find(z => z.id === md.dataset.md); if (x) x.name = v.slice(0, 80); }, false); }
}

function openMinutes(td) {
  const s = S.subjects.find(x => x.id === td.dataset.s); if (!s) return;
  const day = dayStr(view.y, view.m, +td.dataset.d);
  if (day > today()) return toast("That day hasn't happened yet");
  if (!canEdit(day)) return toast('This day is locked. You can unlock past days in Settings.');
  const cur = S.log.get(`${s.id}|${day}`) || 0;
  const pop = popover(td, `
    <div class="pop-h"><b style="color:${esc(s.color)}">${esc(s.code || s.name)}</b><span>${prettyDay(day)}</span></div>
    <div class="amt"><button class="btn sm" data-d="-15" aria-label="Less">−</button><input type="number" id="amt" inputmode="numeric" min="0" step="5" value="${cur || ''}" placeholder="0" aria-label="Minutes"><span>min</span><button class="btn sm" data-d="15" aria-label="More">+</button></div>
    <p class="msg" id="amt-info"></p>
    <div class="pop-q">${[15, 30, 60, 120].map(q => `<button class="btn sm" data-d="${q}">+${q >= 60 ? q / 60 + 'h' : q + 'm'}</button>`).join('')}</div>
    <div class="pop-f"><button class="btn sm" data-clear>Clear</button><button class="btn sm primary" data-save>Save</button></div>`);
  const input = pop.el.querySelector('#amt'), info = pop.el.querySelector('#amt-info');
  const show = () => { info.textContent = hm(+input.value || 0); };
  show(); input.focus(); input.select();
  input.addEventListener('input', show);
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { pop.close(); setMinutes(s.id, day, input.value); } });
  pop.el.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.d) { input.value = Math.max(0, (+input.value || 0) + +b.dataset.d); show(); }
    if ('save' in b.dataset) { pop.close(); setMinutes(s.id, day, input.value); }
    if ('clear' in b.dataset) { pop.close(); setMinutes(s.id, day, 0); }
  });
}

/** Called on sign-out so the next account starts clean. */
export function resetStudy() { S.terms = []; S.subjects = []; S.log = new Map(); S.loadedFor = null; }
