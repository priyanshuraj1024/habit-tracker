// Study mode: terms (semesters) → subjects → exams, modules and a study-time log.
// Lives on its own page so the main habit tracker stays clean.
import { clientFor, stillSignedIn, DEMO } from './supabase.js?v=20261230235327';
import { state, updateSettings, canEdit, HABIT_COLORS } from './store.js?v=20261230235327';
import { enqueue, discard, waiting, isProtected, nowMark } from './outbox.js?v=20261230235327';
import { readable, valid } from './color.js?v=20261230235327';
import { MONTHS, WEEKDAY_LETTERS, dayStr, daysInMonth, today, addDays, toDate } from './dates.js?v=20261230235327';
import { esc, icon, toast, popover, focusField, disarmLater, steady } from './ui.js?v=20261230235327';
import { weekStartOf, prettyDay, fit } from './tracker.js?v=20261230235327';

/* ======================= data ======================= */
const S = { terms: [], subjects: [], log: new Map(), loadedFor: null, missingTables: false, fresh: false };
const LS = () => DEMO ? 'ht.study.demo' : `ht.study.${state.user?.id}`;
const now = new Date();
const view = { y: now.getFullYear(), m: now.getMonth() };
let root, armed = '', openSubject = null, editTerm = false, scrolled = '';

// VIT pattern by default; every exam can be renamed, re-dated or removed
const DEFAULT_EXAMS = [['Quiz 1', null], ['Quiz 2', null], ['CAT-1', 50], ['CAT-2', 50], ['FAT', 100]];
const uid = () => crypto.randomUUID();
const ink = s => readable(s.color, valid(state.settings.colors.card));

function cache() { try { localStorage.setItem(LS(), JSON.stringify({ terms: S.terms, subjects: S.subjects, log: [...S.log] })); } catch {} }

/** This device's copy, plus anything still waiting to be saved. */
function openLocal() {
  S.loadedFor = state.user?.id; S.fresh = false;
  try {
    const c = JSON.parse(localStorage.getItem(LS()) || 'null');
    S.terms = c?.terms || []; S.subjects = c?.subjects || []; S.log = new Map(c?.log || []); S.fresh = !!c || DEMO;
  } catch {}
  for (const { key, t, a, row } of waiting(['study_terms', 'study_subjects', 'study_log'])) {
    const id = key.slice(2), put = list => [...list.filter(x => x.id !== id), ...(a === 'up' ? [row] : [])];
    if (t === 'study_terms') S.terms = put(S.terms);
    if (t === 'study_subjects') S.subjects = put(S.subjects);
    if (t === 'study_log') a === 'up' ? S.log.set(id, row.minutes) : S.log.delete(id);
  }
}

/** Bring in the latest from the cloud (after each sync, once Study has been opened). */
let loading = null;
export function syncStudy() {
  if (DEMO || !S.loadedFor || S.loadedFor !== state.user?.id) return Promise.resolve();
  return loading ||= (async () => {
    try {
      const who = S.loadedFor, sb = await clientFor(who), mark = nowMark();
      const [t, s] = await Promise.all([sb.from('study_terms').select('*').order('sort'), sb.from('study_subjects').select('*').order('sort')]);
      const err = t.error || s.error;
      if (S.loadedFor !== who) return;
      if (err) { S.missingTables = /does not exist|schema cache|not find/i.test(err.message); return; }
      const log = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('study_log').select('subject_id,day,minutes').order('day').order('subject_id').range(from, from + 999);
        if (error) return;
        log.push(...data);
        if (data.length < 1000) break;
      }
      if (state.user?.id !== who || !stillSignedIn(who)) return;
      const join = (mine, theirs, p) => { const m = new Map(mine.map(x => [x.id, x])), c = new Map(theirs.map(x => [x.id, x])); return [...new Set([...c.keys(), ...m.keys()])].map(id => isProtected(p + id, mark) ? m.get(id) : c.get(id)).filter(Boolean); };
      S.missingTables = false; S.fresh = true;
      S.terms = join(S.terms, t.data, 't:');
      S.subjects = join(S.subjects, s.data.map(x => ({ ...x, data: x.data || {} })), 's:');
      const next = new Map(log.map(r => [`${r.subject_id}|${r.day}`, r.minutes]));
      for (const k of new Set([...S.log.keys(), ...next.keys()])) if (isProtected('l:' + k, mark)) S.log.has(k) ? next.set(k, S.log.get(k)) : next.delete(k);
      S.log = next; cache();
    } catch { /* offline: this device's copy stays */ } finally { loading = null; render(); }
  })();
}
const save = (key, op) => { enqueue(key, op); cache(); };

const currentTerm = () => S.terms.find(t => t.id === state.settings.studyTerm) || S.terms.filter(t => !t.archived).at(-1) || S.terms[0] || null;
const termSubjects = term => S.subjects.filter(s => s.term_id === term?.id).sort((a, b) => a.sort - b.sort);

function saveTerm(t) { save('t:' + t.id, { t: 'study_terms', a: 'up', row: { id: t.id, name: t.name, sort: t.sort, archived: !!t.archived } }); }
function addTerm(name) {
  const t = { id: uid(), name: name.slice(0, 60), sort: Math.max(-1, ...S.terms.map(x => x.sort)) + 1, archived: false };
  S.terms.push(t); saveTerm(t); updateSettings({ studyTerm: t.id }); render();
}
function updateTerm(id, patch) { const t = S.terms.find(x => x.id === id); if (!t) return; Object.assign(t, patch); saveTerm(t); render(); }
function forget(ids) { // drop these subjects' study time, and any waiting changes for them
  for (const k of [...S.log.keys()]) if (ids.includes(k.slice(0, -11))) S.log.delete(k);
  discard(k => ids.some(id => k === 's:' + id || k.startsWith('l:' + id + '|')));
}
function deleteTerm(id) {
  forget(S.subjects.filter(s => s.term_id === id).map(s => s.id));
  S.terms = S.terms.filter(t => t.id !== id); S.subjects = S.subjects.filter(s => s.term_id !== id);
  save('t:' + id, { t: 'study_terms', a: 'del', eq: { id } });
  editTerm = false; updateSettings({ studyTerm: null }); render();
}

function saveSubject(s) { save('s:' + s.id, { t: 'study_subjects', a: 'up', row: { id: s.id, term_id: s.term_id, name: s.name, code: s.code || null, color: s.color, credits: s.credits ?? null, sort: s.sort, data: structuredClone(s.data) } }); }
function addSubject(term, name) {
  const used = termSubjects(term).map(s => s.color);
  const s = {
    id: uid(), term_id: term.id, name: name.slice(0, 80), code: null, credits: null,
    color: HABIT_COLORS.find(c => !used.includes(c)) || HABIT_COLORS[used.length % HABIT_COLORS.length],
    sort: Math.max(0, ...S.subjects.map(x => x.sort)) + 1,
    data: { exams: DEFAULT_EXAMS.map(([n, max]) => ({ id: uid(), name: n, date: null, max, score: null })), modules: [] },
  };
  S.subjects.push(s); saveSubject(s); render();
}
function updateSubject(id, patch, redraw = true) { const s = S.subjects.find(x => x.id === id); if (!s) return; Object.assign(s, patch); saveSubject(s); if (redraw) render(); }
function updateData(id, fn, redraw = true) {
  const s = S.subjects.find(x => x.id === id); if (!s) return;
  const data = structuredClone(s.data || {}); data.exams ||= []; data.modules ||= [];
  fn(data); updateSubject(id, { data }, redraw);
}
function deleteSubject(id) {
  forget([id]); S.subjects = S.subjects.filter(s => s.id !== id);
  save('s:' + id, { t: 'study_subjects', a: 'del', eq: { id } }); render();
}
function moveSubject(term, id, dir) {
  const list = termSubjects(term), i = list.findIndex(s => s.id === id), j = i + dir;
  if (!list[j]) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((s, n) => { if (s.sort !== n) updateSubject(s.id, { sort: n }, false); });
  render();
}
function setMinutes(subject_id, day, minutes) {
  const k = `${subject_id}|${day}`;
  minutes = Math.max(0, Math.min(1440, Math.round(+minutes || 0)));
  if (minutes) S.log.set(k, minutes); else S.log.delete(k);
  save('l:' + k, minutes ? { t: 'study_log', a: 'up', row: { subject_id, day, minutes } } : { t: 'study_log', a: 'del', eq: { subject_id, day } });
  render();
}

/* ======================= helpers ======================= */
const hm = m => { m = Math.round(m || 0); const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r}m`; };
const short = m => m >= 60 ? `${Math.round(m / 6) / 10}h` : `${m}m`;
const daysUntil = d => Math.round((toDate(d) - toDate(today())) / 864e5);
const when = d => { const n = daysUntil(d); return n < 0 ? 'Done' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`; };
const minutesIn = (sid, from, to) => { let t = 0; for (const [k, v] of S.log) { const d = k.slice(-10); if (k.slice(0, -11) === sid && d >= from && d <= to) t += v; } return t; };
const nextExam = s => (s.data?.exams || []).filter(e => e.date && e.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0];

/* ======================= page ======================= */
export function mountStudy(el) {
  root = el;
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('focusout', () => setTimeout(() => { if (!root.contains(document.activeElement)) render(); }, 350));
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const go = { 'new-term': '#add-term', 'new-subject': '#add-subject' }[e.target.id];
    if (go) root.querySelector(go)?.click();
    if (e.target.dataset.newmod) e.target.closest('.subj').querySelector('[data-act=add-module]')?.click();
  });
  new ResizeObserver(() => { const g = root.querySelector('.study-g'); if (g && !root.hidden) fit(g, g.parentElement); }).observe(root);
}
export function renderStudy() {
  if (!root || root.hidden) return;
  if (S.loadedFor !== state.user?.id) { openLocal(); syncStudy(); }
  render();
}
function confirmTap(key) {
  if (armed === key) { armed = ''; return true; }
  armed = key; render(true); disarmLater(() => { armed = ''; render(); });
  return false;
}

function render(force) { if (root && !root.hidden) steady(() => draw(force)); }
function draw(force) {
  const a = document.activeElement;
  if (!force && a && root.contains(a) && a.matches('input:not([type=checkbox]), select')) return; // don't wipe typing
  const term = currentTerm(), subs = termSubjects(term), t = today();
  const head = '<h1 class="page-title">Study mode</h1>', back = `<div class="foot"><a class="deskbtn" href="#tracker">${icon('left')} Back to the card</a></div>`;

  if (S.missingTables) {
    root.innerHTML = `${head}<div class="pan empty"><h2>One-time setup needed</h2><p class="sub">Study mode's tables aren't in the database yet. Run the file <b>supabase/002_study_mode.sql</b> from the project in the Supabase SQL editor, then reload this page.</p></div>${back}`;
    return;
  }
  if (!term) {
    root.innerHTML = head + (S.fresh ? `<div class="pan empty"><h2>Start your first term</h2><p class="sub">A term holds one semester: its subjects, exam dates, modules and study time. Next semester you start a new one and this stays as history.</p>
      <div class="addline"><input type="text" id="new-term" maxlength="60" placeholder="Winter Semester 2026-27" aria-label="Term name"><button class="btn primary" id="add-term">Create term</button></div></div>` : '<div class="pan empty"><p class="sub">Loading your subjects…</p></div>') + back;
    return;
  }

  const upcoming = subs.flatMap(s => (s.data?.exams || []).filter(e => e.date && e.date >= t).map(e => ({ s, e, left: daysUntil(e.date) }))).sort((x, y) => x.left - y.left);
  const next = upcoming[0], ws = weekStartOf(t), we = addDays(ws, 6), week = subs.reduce((n, s) => n + minutesIn(s.id, ws, we), 0);
  const mods = subs.flatMap(s => s.data?.modules || []), covered = mods.filter(x => x.done).length;

  // the study log grid
  const { y, m } = view, n = daysInMonth(y, m), days = Array.from({ length: n }, (_, i) => { const ds = dayStr(y, m, i + 1), wd = new Date(y, m, i + 1).getDay(); return { d: i + 1, ds, wd, cls: `${wd % 6 ? '' : ' we'}${ds === t ? ' td' : ''}${ds > t ? ' fu' : canEdit(ds) ? '' : ' ro'}` }; });
  const grid = `<table class="g study-g" data-name="92"><colgroup><col class="cn">${'<col class="d">'.repeat(n)}<col class="ct"></colgroup><thead><tr><th class="hn pin">Subject</th>${days.map(c => `<th class="day${c.cls}" data-head="${c.ds}">${c.d}<i>${WEEKDAY_LETTERS[c.wd]}</i></th>`).join('')}<th class="tot">Total</th></tr></thead><tbody>${subs.map(s => {
    let sum = 0;
    const cells = days.map(c => { const v = S.log.get(`${s.id}|${c.ds}`) || 0; sum += v; return `<td class="c${c.cls}" data-s="${esc(s.id)}" data-day="${c.ds}" tabindex="${c.ds === t ? 0 : -1}" role="button" aria-label="${esc(s.name)}, ${c.d} ${MONTHS[m]}: ${v ? hm(v) : 'nothing logged'}">${v ? `<span class="part">${short(v)}</span>` : ''}</td>`; }).join('');
    return `<tr style="--hc:${esc(ink(s))}"><th class="nm pin"><div class="nmx"><span class="sname" title="${esc(s.name)}">${esc(s.code || s.name)}</span></div></th>${cells}<td class="tot">${sum ? short(sum) : ''}</td></tr>`;
  }).join('')}</tbody></table>`;

  const keep = root.querySelector('.gscroll')?.scrollLeft || 0;
  root.innerHTML = `
    <div class="study-top">${head}
      <div class="termbar"><label class="pick"><span class="sr">Term</span><select id="term-pick">${S.terms.map(x => `<option value="${esc(x.id)}" ${x.id === term.id ? 'selected' : ''}>${esc(x.name)}${x.archived ? ' (archived)' : ''}</option>`).join('')}<option value="__new">+ New term…</option></select></label>
      <button class="deskbtn sm" data-act="edit-term" aria-expanded="${editTerm}">${editTerm ? 'Close' : 'Edit term'}</button></div>
    </div>
    ${editTerm ? `<div class="pan"><label class="field">Term name <input type="text" id="term-name" value="${esc(term.name)}" maxlength="60"></label><div class="acts"><button class="btn sm" data-act="archive-term">${term.archived ? 'Restore term' : 'Archive term'}</button><button class="btn sm danger${armed === 'term' ? ' sure' : ''}" data-act="delete-term">${armed === 'term' ? 'Tap again to delete the term and everything in it' : 'Delete term'}</button></div></div>` : ''}

    <div class="kpis">
      <div class="kpi">${next ? `<b>${next.left ? `${next.left}<small> day${next.left === 1 ? '' : 's'}</small>` : 'Today'}</b><span>${esc(next.e.name)}, ${esc(next.s.code || next.s.name)}</span>` : '<b>–</b><span>no exam dates yet</span>'}</div>
      <div class="kpi"><b>${hm(week)}</b><span>studied this week</span></div>
      <div class="kpi"><b>${mods.length ? Math.round(covered / mods.length * 100) + '%' : '–'}</b><span>${mods.length ? `${covered} of ${mods.length} modules covered` : 'no modules yet'}</span></div>
      <div class="kpi"><b>${subs.length}</b><span>subject${subs.length === 1 ? '' : 's'}</span></div>
    </div>

    ${upcoming.length ? `<div class="pan"><h2>Coming up</h2><div class="exams-up">${upcoming.slice(0, 8).map(u => `<div class="eu${u.left <= 3 ? ' soon' : ''}" style="--hc:${esc(ink(u.s))}"><b>${u.left}<small>${u.left === 1 ? 'day' : 'days'}</small></b><span><strong>${esc(u.e.name)}</strong>${esc(u.s.code || u.s.name)}<small>${prettyDay(u.e.date)}</small></span></div>`).join('')}</div></div>` : ''}

    ${subs.length ? `<div class="card study-card"><div class="band"><div class="ttl-wrap"><div class="ttl">Study log</div></div>
      <div class="yr"><button class="band-btn sq" data-act="prev-month" aria-label="Previous month">${icon('left')}</button><b>${MONTHS[m]} ${y}</b><button class="band-btn sq" data-act="next-month" aria-label="Next month">${icon('right')}</button></div></div>
      <div class="sheet"><div class="gscroll">${grid}</div></div></div><p class="under">Tap a box to log how long you studied that day.</p>` : ''}

    <h2 class="sec-title">Subjects</h2>
    ${subs.length ? `<div class="subjects">${subs.map((s, i) => subjectCard(s, i, subs.length, ws, we)).join('')}</div>` : ''}
    <div class="pan"><div class="addline"><input type="text" id="new-subject" maxlength="80" placeholder="Add a subject, e.g. Database Systems" aria-label="New subject"><button class="btn primary" id="add-subject">Add</button></div>
      <p class="msg">New subjects start with Quiz 1, Quiz 2, CAT-1, CAT-2 and FAT. Change or remove any of them.</p></div>
    ${back}`;

  const g = root.querySelector('.study-g');
  if (g) {
    const box = g.parentElement, ym = `${y}-${m}`;
    fit(g, box);
    if (scrolled !== ym) { scrolled = ym; const c = g.querySelector(`[data-head="${addDays(t, -3)}"]`) || (t.startsWith(dayStr(y, m, 1).slice(0, 7)) ? g.querySelector('[data-head]') : null); box.scrollLeft = c ? c.offsetLeft - g.querySelector('.pin').offsetWidth : 0; } else box.scrollLeft = keep;
  }
}

function subjectCard(s, i, count, ws, we) {
  const d = s.data || {}, exams = d.exams || [], mods = d.modules || [], done = mods.filter(x => x.done).length, open = openSubject === s.id, nx = nextExam(s);
  const scored = exams.filter(e => e.score != null && +e.max), sum = k => Math.round(scored.reduce((a, e) => a + +e[k], 0) * 10) / 10;
  const facts = [nx ? `${esc(nx.name)} ${when(nx.date).toLowerCase()}` : '', minutesIn(s.id, ws, we) ? `${hm(minutesIn(s.id, ws, we))} this week` : '', scored.length ? `${sum('score')} / ${sum('max')} marks` : ''].filter(Boolean).join(' · ') || esc(s.code || 'Tap to add exams and modules');
  return `<div class="subj pan${open ? ' open' : ''}" data-id="${esc(s.id)}" style="--hc:${esc(ink(s))}">
    <button class="subj-h" data-act="open" aria-expanded="${open}"><span><b>${esc(s.name)}</b><small>${facts}</small></span>${icon(open ? 'up' : 'down')}</button>
    ${mods.length ? `<div class="meter" title="${done} of ${mods.length} modules covered"><i style="width:${done / mods.length * 100}%"></i></div>` : ''}
    ${open ? `
    <div class="two-in"><label class="grow">Name <input type="text" data-f="name" value="${esc(s.name)}" maxlength="80"></label><label>Colour <input type="color" data-f="color" value="${esc(s.color)}"></label></div>
    <div class="two-in"><label>Code <input type="text" data-f="code" value="${esc(s.code || '')}" maxlength="20" placeholder="BCSE302L"></label><label>Credits <input type="number" data-f="credits" value="${s.credits ?? ''}" min="0" max="10" step="0.5" inputmode="decimal"></label></div>
    <h3>Exams</h3>
    <div class="exams">${exams.map(e => `<div class="ex" data-ex="${esc(e.id)}">
        <input type="text" data-e="name" value="${esc(e.name)}" maxlength="30" aria-label="Exam name"><button class="btn sm quiet" data-act="del-exam" aria-label="Remove ${esc(e.name)}">${icon('close')}</button>
        <input type="date" data-e="date" value="${esc(e.date || '')}" aria-label="${esc(e.name)} date"><span class="when">${e.date ? when(e.date) : 'No date'}</span>
        <span class="sc"><input type="number" data-e="score" value="${e.score ?? ''}" min="0" step="0.5" inputmode="decimal" placeholder="Marks" aria-label="${esc(e.name)} marks">of<input type="number" data-e="max" value="${e.max ?? ''}" min="0" inputmode="numeric" placeholder="max" aria-label="${esc(e.name)} out of"></span></div>`).join('')}</div>
    <button class="btn sm" data-act="add-exam">${icon('plus')} Exam</button>
    <h3>Modules${mods.length ? `<span>${done} of ${mods.length} covered</span>` : ''}</h3>
    <div class="mods">${mods.map(md => `<div class="md" data-md="${esc(md.id)}"><input type="checkbox" data-m="done" ${md.done ? 'checked' : ''} aria-label="${esc(md.name)} covered"><input type="text" data-m="name" value="${esc(md.name)}" maxlength="80" aria-label="Module name"><button class="btn sm quiet" data-act="del-module" aria-label="Remove ${esc(md.name)}">${icon('close')}</button></div>`).join('')}</div>
    <div class="addline"><input type="text" data-newmod="1" maxlength="80" placeholder="Add a module or topic" aria-label="New module"><button class="btn sm" data-act="add-module">Add</button></div>
    ${mods.length ? '' : '<button class="btn sm" data-act="add-7">Add Modules 1 to 7</button>'}
    <div class="acts line-top"><button class="btn sm" data-act="up" ${i ? '' : 'disabled'} aria-label="Move up">${icon('up')}</button><button class="btn sm" data-act="down" ${i < count - 1 ? '' : 'disabled'} aria-label="Move down">${icon('down')}</button>
      <button class="btn sm danger${armed === s.id ? ' sure' : ''}" data-act="del-subject">${armed === s.id ? 'Tap again to delete it and its study log' : 'Delete subject'}</button></div>` : ''}
  </div>`;
}

/* ======================= events ======================= */
function onClick(e) {
  const term = currentTerm();
  const cell = e.target.closest('td.c[data-s]');
  if (cell) return openMinutes(cell);
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'add-term') { const v = root.querySelector('#new-term').value.trim(); if (v) addTerm(v); return; }
  if (b.id === 'add-subject') { const i = root.querySelector('#new-subject'); const v = i.value.trim(); if (v && term) { i.value = ''; i.blur(); addSubject(term, v); root.querySelector('#new-subject')?.focus({ preventScroll: true }); } return; }
  const act = b.dataset.act; if (!act) return;
  if (act === 'prev-month') { view.m--; if (view.m < 0) { view.m = 11; view.y--; } return render(); }
  if (act === 'next-month') { view.m++; if (view.m > 11) { view.m = 0; view.y++; } return render(); }
  if (act === 'edit-term') { editTerm = !editTerm; return render(true); }
  if (act === 'archive-term') return updateTerm(term.id, { archived: !term.archived });
  if (act === 'delete-term') return confirmTap('term') && deleteTerm(term.id);
  const card = b.closest('.subj'); if (!card) return;
  const id = card.dataset.id;
  if (act === 'open') { openSubject = openSubject === id ? null : id; return render(true); }
  if (act === 'up') return moveSubject(term, id, -1);
  if (act === 'down') return moveSubject(term, id, 1);
  if (act === 'del-subject') return confirmTap(id) && deleteSubject(id);
  if (act === 'add-exam') return updateData(id, d => d.exams.push({ id: uid(), name: 'Exam', date: null, max: null, score: null }));
  if (act === 'del-exam') { const ex = b.closest('.ex').dataset.ex; return updateData(id, d => { d.exams = d.exams.filter(x => x.id !== ex); }); }
  if (act === 'add-module') {
    const inp = card.querySelector('[data-newmod]'), v = inp.value.trim(); if (!v) return;
    inp.value = ''; inp.blur();
    updateData(id, d => d.modules.push({ id: uid(), name: v.slice(0, 80), done: false }));
    return root.querySelector('[data-newmod]')?.focus({ preventScroll: true });
  }
  if (act === 'add-7') return updateData(id, d => { for (let k = 1; k <= 7; k++) d.modules.push({ id: uid(), name: `Module ${k}`, done: false }); });
  if (act === 'del-module') { const md = b.closest('.md').dataset.md; return updateData(id, d => { d.modules = d.modules.filter(x => x.id !== md); }); }
}

function onChange(e) {
  const t = e.target;
  if (t.id === 'term-pick') {
    if (t.value === '__new') { t.blur(); editTerm = true; addTerm(`Term ${S.terms.length + 1}`); toast('New term created. Give it a name.'); const i = root.querySelector('#term-name'); i?.focus(); i?.select(); return; }
    updateSettings({ studyTerm: t.value }); openSubject = null; return render(true);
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
  const s = S.subjects.find(x => x.id === td.dataset.s), { day } = td.dataset; if (!s) return;
  if (day > today()) return toast("That day hasn't happened yet");
  if (!canEdit(day)) return toast('This day is locked. You can unlock past days in Settings.');
  const cur = S.log.get(`${s.id}|${day}`) || 0;
  const pop = popover(td, `
    <div class="pop-h"><b style="color:${esc(ink(s))}">${esc(s.name)}</b><span>${prettyDay(day)}</span></div>
    <div class="amt"><button class="btn" data-d="-15" aria-label="Less">−</button><label><input type="number" id="amt" inputmode="numeric" min="0" step="any" value="${cur || ''}" placeholder="0" aria-label="Minutes"><span>min</span></label><button class="btn" data-d="15" aria-label="More">+</button></div>
    <p class="msg" id="amt-info" aria-live="polite"></p>
    <div class="pop-q">${[15, 30, 60, 120].map(q => `<button class="btn sm" data-d="${q}">+${q >= 60 ? q / 60 + 'h' : q + 'm'}</button>`).join('')}</div>
    <div class="pop-f">${cur ? '<button class="btn sm quiet" data-clear>Clear</button>' : ''}<button class="btn primary" data-save>Save</button></div>`, { label: `Study time, ${s.name}` });
  const input = pop.el.querySelector('#amt'), info = pop.el.querySelector('#amt-info');
  const show = () => { info.textContent = +input.value ? hm(+input.value) : 'How long did you study?'; };
  const keep = v => { pop.close(); setMinutes(s.id, day, v); };
  show(); focusField(input);
  input.addEventListener('input', show);
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') keep(input.value); });
  pop.el.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.d) { input.value = Math.max(0, (+input.value || 0) + +b.dataset.d); show(); }
    if ('save' in b.dataset) keep(input.value);
    if ('clear' in b.dataset) keep(0);
  });
}

/** Called on sign-out so the next account starts clean. */
export function resetStudy() { S.terms = []; S.subjects = []; S.log = new Map(); S.loadedFor = null; S.fresh = false; openSubject = null; editTerm = false; scrolled = ''; }
