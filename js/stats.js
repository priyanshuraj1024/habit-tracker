// Stats page: numbers, graphs, the year map and badges, for one habit or all of them.
import { state, allHabits, getEntry, isDone, inkOf, ensureHistory } from './store.js?v=20261226010006';
import { MONTHS, MONTHS_LONG, today, addDays, toDate, fromDate, pad } from './dates.js?v=20261226010006';
import { esc } from './ui.js?v=20261226010006';
import { weekStartOf, doneInWeek } from './tracker.js?v=20261226010006';

const WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const view = { y: new Date().getFullYear(), h: 'all' };
let root, data = null, loading = false;

/* ======================= the maths ======================= */

/** Day the habit started: when it was created or its first mark, whichever is earlier. */
function startOf(h) {
  let s = h.created_on || today();
  for (const k of state.entries.keys()) if (k.startsWith(h.id + '|')) { const d = k.slice(-10); if (d < s) s = d; }
  return s;
}

function eachDay(a, b, f) {
  if (a > b) return;
  const d = toDate(a);
  for (let s = a; s <= b; ) { f(s, d.getDay(), d.getMonth()); d.setDate(d.getDate() + 1); s = fromDate(d); }
}

const status = (h, day) => { const e = getEntry(h.id, day); return isDone(h, e) ? 1 : e?.status === 2 ? 2 : 0; };

/** Streaks in days (daily habits) or weeks (weekly-goal habits). Rest days don't break a streak. */
function streaks(h, start) {
  const t = today(), pw = +h.per_week;
  if (pw) {
    const hit = ws => doneInWeek(h, ws) >= pw;
    let ws = weekStartOf(t), cur = 0;
    if (!hit(ws)) ws = addDays(ws, -7);           // this week isn't over yet: don't count it against you
    while (addDays(ws, 6) >= start && hit(ws)) { cur++; ws = addDays(ws, -7); }
    let best = 0, run = 0;
    for (let w = weekStartOf(start); w <= t; w = addDays(w, 7)) {
      if (hit(w)) { run++; best = Math.max(best, run); } else if (addDays(w, 6) < t) run = 0;
    }
    return { cur, best, unit: 'weeks' };
  }
  let s = t, cur = 0;
  if (status(h, s) === 0) s = addDays(s, -1);     // today isn't over yet
  while (s >= start) { const v = status(h, s); if (v === 1) cur++; else if (v !== 2) break; s = addDays(s, -1); }
  let best = 0, run = 0;
  eachDay(start, t, d => { const v = status(h, d); if (v === 1) { run++; best = Math.max(best, run); } else if (v !== 2) run = 0; });
  return { cur, best, unit: 'days' };
}

/** One habit, one year: done / possible overall, by month, by weekday, per day. */
function yearStats(h, y, start) {
  const t = today(), a = start > `${y}-01-01` ? start : `${y}-01-01`, b = t < `${y}-12-31` ? t : `${y}-12-31`;
  const mo = Array.from({ length: 12 }, () => ({ d: 0, p: 0 })), wd = Array.from({ length: 7 }, () => ({ d: 0, p: 0 }));
  const day = {};
  let done = 0, poss = 0, rest = 0, total = 0;
  const pw = +h.per_week;
  eachDay(a, b, (ds, w, m) => {
    const v = status(h, ds);
    if (v === 1) { done++; wd[w].d++; day[ds] = 1; if (!pw) mo[m].d++; }
    if (v === 2) { rest++; return; }
    if (!pw) { poss++; mo[m].p++; wd[w].p++; if (v !== 1) day[ds] = 0; }
  });
  // amounts (count / time habits)
  if (h.kind === 'count' || h.kind === 'time') eachDay(a, b, ds => { total += +getEntry(h.id, ds)?.amount || 0; });
  // weekly-goal habits: consistency = weeks that hit the goal
  let wHit = 0, wAll = 0;
  if (pw) {
    for (let ws = weekStartOf(a); ws <= b; ws = addDays(ws, 7)) {
      const we = addDays(ws, 6), mid = addDays(ws, 3), m = +mid.slice(5, 7) - 1;
      if (+mid.slice(0, 4) !== y) continue;
      const hit = doneInWeek(h, ws) >= pw;
      if (we > t && !hit) continue;                // current week, not hit yet: leave it out
      wAll++; mo[m].p++; if (hit) { wHit++; mo[m].d++; }
    }
    // weekday chart for weekly habits: share of done days per weekday
    for (const x of wd) x.p = 0;
    eachDay(a, b, (ds, w) => { if (status(h, ds) !== 2) wd[w].p++; });
  }
  return { done, poss: pw ? wAll : poss, hit: pw ? wHit : done, mo, wd, day, rest, total };
}

const pct = (d, p) => p ? Math.round(d / p * 100) : 0;
/** '1 day', '3 days', '1 week' */
const units = (n, u) => `${n} ${n === 1 ? u.replace(/s$/, '') : u}`;
const unitsBig = (n, u) => `${n}<small> ${n === 1 ? u.replace(/s$/, '') : u}</small>`;

function compute() {
  const y = view.y, list = allHabits().filter(h => view.h === 'all' || h.id === view.h);
  const rows = list.map(h => { const start = startOf(h); return { h, start, Y: yearStats(h, y, start), S: streaks(h, start) }; });
  // combined
  const mo = Array.from({ length: 12 }, () => ({ d: 0, p: 0 })), wd = Array.from({ length: 7 }, () => ({ d: 0, p: 0 }));
  const dd = {}, dp = {};
  for (const r of rows) {
    r.Y.mo.forEach((x, i) => { mo[i].d += x.d; mo[i].p += x.p; });
    r.Y.wd.forEach((x, i) => { wd[i].d += x.d; wd[i].p += x.p; });
    if (!+r.h.per_week) for (const k in r.Y.day) { dd[k] = (dd[k] || 0) + r.Y.day[k]; dp[k] = (dp[k] || 0) + 1; }
    else for (const k in r.Y.day) if (r.Y.day[k]) { dd[k] = (dd[k] || 0) + 1; dp[k] = Math.max(dp[k] || 0, 1); }
  }
  const heat = {};
  for (const k in dp) heat[k] = Math.min(1, dd[k] / dp[k]);
  const daily = rows.filter(r => !+r.h.per_week);
  const perfectDays = Object.keys(dp).filter(k => daily.length && daily.every(r => r.Y.day[k] === 1 || r.Y.day[k] === undefined) && daily.some(r => r.Y.day[k] === 1)).length;
  const rates = rows.filter(r => r.Y.poss).map(r => r.Y.hit / r.Y.poss);
  const rate = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length * 100) : 0;
  const marks = rows.reduce((a, r) => a + r.Y.done, 0);
  return { y, rows, mo, wd, heat, perfectDays, rate, marks, single: view.h !== 'all' };
}

/* ======================= badges ======================= */

function badges() {
  const out = [], habits = allHabits();
  let totalMarks = 0, bestAny = 0, bestName = '';
  for (const h of habits) {
    for (const [k, e] of state.entries) if (k.startsWith(h.id + '|') && isDone(h, e)) totalMarks++;
    const S = streaks(h, startOf(h)), weekly = S.unit === 'weeks';
    const steps = weekly ? [4, 12, 52] : [7, 30, 100];
    const names = weekly ? ['Month strong', 'Quarter strong', 'Year strong'] : ['One week', 'One month', 'Hundred days'];
    steps.forEach((n, i) => out.push({
      icon: ['🔥', '⚡', '🏆'][i], title: `${names[i]}: ${esc(h.name)}`, color: inkOf(h),
      text: `${n}-${weekly ? 'week' : 'day'} streak`, got: S.best >= n, prog: Math.min(1, S.best / n),
      left: S.best >= n ? 'Earned' : `Best so far: ${units(S.best, S.unit)}`,
    }));
    if (S.best > bestAny) { bestAny = S.best; bestName = h.name; }
  }
  // all-habits badges
  const t = today();
  let perfect = 0, perfectRun = 0, bestPerfectRun = 0;
  const daily = habits.filter(h => !+h.per_week && !h.archived);
  if (daily.length) {
    const first = daily.map(startOf).sort()[0];
    eachDay(first, t, d => {
      const live = daily.filter(h => (h.created_on || d) <= d);
      const ok = live.length && live.every(h => status(h, d) !== 0) && live.some(h => status(h, d) === 1);
      if (ok) { perfect++; perfectRun++; bestPerfectRun = Math.max(bestPerfectRun, perfectRun); } else if (d !== t) perfectRun = 0;
    });
  }
  const general = [
    ['✏️', 'First mark', 'Mark any box', totalMarks >= 1, Math.min(1, totalMarks)],
    ['⭐', 'Perfect day', 'Every daily habit done in one day', perfect >= 1, Math.min(1, perfect)],
    ['🌟', 'Perfect week', '7 perfect days in a row', bestPerfectRun >= 7, Math.min(1, bestPerfectRun / 7)],
    ['💯', '100 marks', 'Mark 100 boxes in total', totalMarks >= 100, Math.min(1, totalMarks / 100)],
    ['🧱', '500 marks', 'Mark 500 boxes in total', totalMarks >= 500, Math.min(1, totalMarks / 500)],
    ['🗓️', '1000 marks', 'Mark 1000 boxes in total', totalMarks >= 1000, Math.min(1, totalMarks / 1000)],
  ].map(([icon, title, text, got, prog]) => ({ icon, title, text, got, prog, color: 'var(--accent)', left: got ? 'Earned' : `${Math.round(prog * 100)}% there` }));
  return [...general, ...out];
}

/* ======================= drawing ======================= */

export function mountStats(el) {
  root = el;
  root.innerHTML = `
    <div class="sx">
      <select id="st-h" aria-label="Habit"></select>
      <div class="yb"><button class="icon-btn" id="st-p" aria-label="Previous year">‹</button><b id="st-y"></b><button class="icon-btn" id="st-n" aria-label="Next year">›</button></div>
    </div>
    <div id="st-body"></div>
    <div class="tip" id="tip" hidden></div>`;
  root.querySelector('#st-h').onchange = e => { view.h = e.target.value; renderStats(); };
  root.querySelector('#st-p').onclick = () => { view.y--; renderStats(); };
  root.querySelector('#st-n').onclick = () => { view.y++; renderStats(); };

  // hover / tap tooltip for chart marks with data-tip
  const tip = root.querySelector('#tip');
  root.addEventListener('pointermove', e => {
    const m = e.target.closest('[data-tip]');
    if (!m) { tip.hidden = true; return; }
    tip.textContent = m.dataset.tip; tip.hidden = false;
    const x = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8), y = e.clientY - tip.offsetHeight - 12;
    tip.style.left = x + 'px'; tip.style.top = (y < 8 ? e.clientY + 16 : y) + 'px';
  });
  root.addEventListener('pointerleave', () => { tip.hidden = true; });
  new ResizeObserver(() => { if (!root.hidden && data) { drawLine(); drawHeat(); } }).observe(root);
}

export function openStatsFor(habitId) { view.h = habitId; }

export async function renderStats() {
  if (!root || root.hidden) return;
  const habits = allHabits();
  const sel = root.querySelector('#st-h');
  sel.innerHTML = '<option value="all">All habits</option>' + habits.map(h => `<option value="${esc(h.id)}">${esc(h.name)}${h.archived ? ' (archived)' : ''}</option>`).join('');
  if (view.h !== 'all' && !state.habits.find(h => h.id === view.h)) view.h = 'all';
  sel.value = view.h;
  root.querySelector('#st-y').textContent = view.y;
  const body = root.querySelector('#st-body');

  if (!habits.length) {
    data = null;
    body.innerHTML = '<div class="pan"><h2>No habits yet</h2><p class="sub">Add a habit on the tracker card and mark a few days. Your numbers, graphs, year map and badges will show up here.</p></div>';
    return;
  }
  if (!loading) { loading = true; ensureHistory().finally(() => { loading = false; }); }

  const D = data = compute();
  const one = D.single ? D.rows[0] : null;
  const color = one ? inkOf(one.h) : 'var(--accent)';
  const who = one ? esc(one.h.name) : 'your habits';
  const title = D.rows.some(r => r.Y.poss) ? `You kept ${who} ${D.rate}% of the time in ${D.y}` : `Nothing to count yet for ${D.y}`;

  // headline numbers
  let kpis;
  if (one) {
    const u = one.S.unit, pw = +one.h.per_week;
    kpis = [
      [`${D.rate}%`, pw ? `of weeks hit ${pw}× in ${D.y}` : `consistency in ${D.y}`],
      [one.Y.done, `days done in ${D.y}`],
      [unitsBig(one.S.cur, u), 'current streak'],
      [unitsBig(one.S.best, u), 'best streak ever'],
    ];
    if (one.h.kind === 'count' || one.h.kind === 'time') {
      const tot = one.Y.total;
      kpis.push([one.h.kind === 'time' ? `${Math.round(tot / 6) / 10}<small> hours</small>` : `${Math.round(tot)}<small> ${esc(one.h.unit || '')}</small>`, `total in ${D.y}`]);
    }
    if (one.Y.rest) kpis.push([one.Y.rest, 'rest days']);
  } else {
    const bestS = D.rows.slice().sort((a, b) => b.S.best - a.S.best)[0], curS = D.rows.slice().sort((a, b) => b.S.cur - a.S.cur)[0];
    kpis = [
      [`${D.rate}%`, 'overall consistency'],
      [D.marks, `days done in ${D.y}`],
      [D.perfectDays, 'perfect days (every daily habit)'],
      [unitsBig(bestS.S.best, bestS.S.unit), `longest streak · ${esc(bestS.h.name)}`],
      [unitsBig(curS.S.cur, curS.S.unit), `running now · ${esc(curS.h.name)}`],
    ];
  }

  // quick facts
  const facts = [];
  const bm = D.mo.map((x, i) => ({ i, r: x.p ? x.d / x.p : -1 })).filter(x => x.r >= 0).sort((a, b) => b.r - a.r);
  if (bm.length) facts.push([MONTHS_LONG[bm[0].i], `best month · ${Math.round(bm[0].r * 100)}%`]);
  const bw = D.wd.map((x, i) => ({ i, r: x.p ? x.d / x.p : -1 })).filter(x => x.r >= 0).sort((a, b) => b.r - a.r);
  if (bw.length > 1) { facts.push([WD_LONG[bw[0].i], `strongest day · ${Math.round(bw[0].r * 100)}%`]); facts.push([WD_LONG[bw.at(-1).i], `day that slips most · ${Math.round(bw.at(-1).r * 100)}%`]); }
  const ranked = D.rows.filter(r => r.Y.poss).sort((a, b) => b.Y.hit / b.Y.poss - a.Y.hit / a.Y.poss);
  if (!one && ranked.length > 1) { facts.push([esc(ranked[0].h.name), 'most consistent habit']); facts.push([esc(ranked.at(-1).h.name), 'needs the most love']); }
  const nm = new Date().getMonth();
  if (D.y === new Date().getFullYear() && nm > 0 && D.mo[nm - 1].p && D.mo[nm].p) {
    const dl = pct(D.mo[nm].d, D.mo[nm].p) - pct(D.mo[nm - 1].d, D.mo[nm - 1].p);
    facts.push([`${dl >= 0 ? '+' : ''}${dl} pts`, `${MONTHS[nm]} vs ${MONTHS[nm - 1]}`]);
  }

  const order = [...Array(7)].map((_, i) => (i + state.settings.weekStart) % 7);
  const B = badges().filter(b => !one || b.title.endsWith(esc(one.h.name)) || !b.title.includes(':'));
  const earned = B.filter(b => b.got).length;

  body.innerHTML = `
    <h1 class="page-title">${title}</h1>
    <div class="kpis">${kpis.map(k => `<div class="kpi"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>

    <div class="pan"><h2>Year map</h2><p class="sub">Each square is a day. Darker means ${one ? 'done' : 'more habits done'}. Hover or tap a square for details.</p>
      <div class="scroll"><svg class="chart" id="st-heat" role="img" aria-label="Year map of days done"></svg></div>
      <div class="legend"><span>Less</span>${[0, .25, .5, .75, 1].map(v => `<i style="background:${v ? color : 'var(--grid)'};opacity:${v ? .25 + .75 * v : .18}"></i>`).join('')}<span>More</span></div>
    </div>

    <div class="two">
      <div class="pan"><h2>Month by month</h2><p class="sub">Share of ${one && +one.h.per_week ? 'weeks that hit the goal' : 'days done'} each month. Rest days are left out.</p><svg class="chart" id="st-line" role="img" aria-label="Monthly consistency line chart"></svg></div>
      <div class="pan"><h2>By weekday</h2><p class="sub">Which days you show up for.</p>
        <div class="bars">${order.map(i => { const p = pct(D.wd[i].d, D.wd[i].p); return `<div class="bar" data-tip="${WD_LONG[i]}: ${D.wd[i].d} of ${D.wd[i].p} days (${p}%)"><span class="l">${WD_LONG[i]}</span><span class="t"><i style="width:${p}%;background:${color}"></i></span><em>${p}%</em></div>`; }).join('')}</div>
      </div>
    </div>

    ${!one && D.rows.length > 1 ? `<div class="pan"><h2>Habits side by side</h2><p class="sub">Consistency in ${D.y}.</p><div class="bars">${ranked.map(r => { const p = pct(r.Y.hit, r.Y.poss); return `<div class="bar" data-tip="${esc(r.h.name)}: ${r.Y.hit} of ${r.Y.poss} ${+r.h.per_week ? 'weeks' : 'days'}"><span class="l h" style="color:${esc(inkOf(r.h))}">${esc(r.h.name)}</span><span class="t"><i style="width:${p}%;background:${esc(inkOf(r.h))}"></i></span><em>${p}%</em></div>`; }).join('')}</div></div>` : ''}

    ${facts.length ? `<div class="pan"><h2>Quick facts</h2><div class="facts">${facts.map(f => `<div><b>${f[0]}</b><span>${f[1]}</span></div>`).join('')}</div></div>` : ''}

    <div class="pan"><h2>Badges</h2><p class="sub">${earned} of ${B.length} earned. Streak badges count your best streak ever.</p>
      <div class="badges">${B.map(b => `<div class="badge${b.got ? ' got' : ''}" style="--bc:${b.color}"><span class="bi">${b.icon}</span><b>${b.title}</b><span>${b.text}</span><span class="bp"><i style="width:${Math.round(b.prog * 100)}%"></i></span><small>${b.left}</small></div>`).join('')}</div>
    </div>

    <div class="pan"><h2>Every habit in numbers</h2>
      <div class="scroll"><table class="st stack"><thead><tr><th>Habit</th><th>This month</th><th>${D.y} done</th><th>Consistency</th><th>Current streak</th><th>Best streak</th><th>Goal</th></tr></thead><tbody>
      ${D.rows.map(r => { const tm = D.y === new Date().getFullYear() ? r.Y.mo[nm] : null, pw = +r.h.per_week;
        const goal = pw ? `${pw}× a week` : r.h.kind === 'count' ? `${r.h.goal || 1} ${esc(r.h.unit || '')} a day` : r.h.kind === 'time' ? `${r.h.goal || 30} min a day` : 'Every day';
        return `<tr><td class="hn" data-l="Habit" style="color:${esc(inkOf(r.h))}">${esc(r.h.name)}</td><td data-l="This month">${tm ? `${tm.d} / ${tm.p}${pw ? ' wks' : ''}` : '–'}</td><td data-l="${D.y} done">${r.Y.done}</td><td data-l="Consistency">${pct(r.Y.hit, r.Y.poss)}%</td><td data-l="Current streak">${units(r.S.cur, r.S.unit)}</td><td data-l="Best streak">${units(r.S.best, r.S.unit)}</td><td data-l="Goal">${goal}</td></tr>`; }).join('')}
      </tbody></table></div>
    </div>`;
  data.color = color;
  drawLine(); drawHeat();
}

/** Line chart of monthly consistency (one series, so no legend). */
function drawLine() {
  const el = root.querySelector('#st-line'); if (!el || !data) return;
  const w = el.clientWidth || el.parentElement.clientWidth - 40 || 500, h = 220, L = 38, R = 12, T = 12, Bm = 26;
  el.setAttribute('viewBox', `0 0 ${w} ${h}`); el.setAttribute('height', h);
  const xs = i => L + (w - L - R) * i / 11, ys = v => T + (h - T - Bm) * (1 - v);
  const pts = data.mo.map((x, i) => x.p ? [xs(i), ys(x.d / x.p), Math.round(x.d / x.p * 100), x.d, x.p, i] : null);
  let g = '';
  for (const v of [0, .5, 1]) g += `<line x1="${L}" x2="${w - R}" y1="${ys(v)}" y2="${ys(v)}" stroke="var(--grid)" stroke-opacity=".35" stroke-width="1"/><text x="${L - 6}" y="${ys(v) + 4}" text-anchor="end">${v * 100}%</text>`;
  MONTHS.forEach((m, i) => { g += `<text x="${xs(i)}" y="${h - 6}" text-anchor="middle">${w < 420 ? m[0] : m}</text>`; });
  const segs = []; let cur = [];
  pts.forEach(p => { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } });
  if (cur.length) segs.push(cur);
  for (const s of segs) {
    const d = s.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
    if (s.length > 1) g += `<path d="${d}L${s.at(-1)[0]} ${ys(0)}L${s[0][0]} ${ys(0)}Z" fill="${data.color}" fill-opacity=".12"/>`;
    g += `<path d="${d}" fill="none" stroke="${data.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  pts.forEach(p => { if (p) g += `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="${data.color}" stroke="var(--card)" stroke-width="2"/><circle cx="${p[0]}" cy="${p[1]}" r="14" fill="transparent" data-tip="${MONTHS_LONG[p[5]]}: ${p[2]}% (${p[3]} of ${p[4]})"/>`; });
  el.innerHTML = g;
  if (y === new Date().getFullYear()) {
    const box = el.parentElement, todayX = L + Math.floor((toDate(t) - start) / 864e5 / 7) * (c + gp);
    if (box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, todayX - box.clientWidth + 60);
  }
}

/** Year map: one square per day, darker = more done (single hue, light to dark). */
function drawHeat() {
  const el = root.querySelector('#st-heat'); if (!el || !data) return;
  const y = data.y, ws = state.settings.weekStart;
  const start = new Date(y, 0, 1); while (start.getDay() !== ws) start.setDate(start.getDate() - 1);
  const cols = Math.ceil(((new Date(y, 11, 31) - start) / 864e5 + 1) / 7);
  const avail = Math.max(560, el.parentElement.clientWidth || 700) - 30;
  const c = Math.max(9, Math.min(18, Math.floor(avail / cols) - 2)), gp = 2, L = 26, T = 18;
  const W = L + cols * (c + gp), H = T + 7 * (c + gp);
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.setAttribute('width', W); el.setAttribute('height', H); el.style.width = W + 'px';
  let g = '';
  for (let r = 1; r < 7; r += 2) g += `<text x="0" y="${T + r * (c + gp) + c - 2}">${'SMTWTFS'[(r + ws) % 7]}</text>`;
  let lastM = -1;
  const t = today();
  for (let k = 0; k < cols; k++) for (let r = 0; r < 7; r++) {
    const dt = new Date(start); dt.setDate(dt.getDate() + k * 7 + r);
    if (dt.getFullYear() !== y) continue;
    const s = fromDate(dt), x = L + k * (c + gp), yy = T + r * (c + gp);
    if (dt.getMonth() !== lastM) { lastM = dt.getMonth(); g += `<text x="${x}" y="11">${MONTHS[lastM]}</text>`; }
    const v = data.heat[s];
    const fill = v === undefined ? 'none' : v > 0 ? data.color : 'var(--grid)';
    const op = v === undefined ? 1 : v > 0 ? .25 + .75 * v : .18;
    const label = new Date(dt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    g += `<rect x="${x}" y="${yy}" width="${c}" height="${c}" rx="2.5" fill="${fill}" fill-opacity="${op}"${v === undefined ? ' stroke="var(--grid)" stroke-opacity=".25"' : ''}${s === t ? ' stroke="var(--ink)" stroke-width="1.5"' : ''} data-tip="${label}${v === undefined ? (s > t ? '' : ' · not tracked') : data.single ? (v ? ' · done' : ' · not done') : ` · ${Math.round(v * 100)}% done`}"/>`;
  }
  el.innerHTML = g;
  if (y === new Date().getFullYear()) {
    const box = el.parentElement, todayX = L + Math.floor((toDate(t) - start) / 864e5 / 7) * (c + gp);
    if (box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, todayX - box.clientWidth + 60);
  }
}
