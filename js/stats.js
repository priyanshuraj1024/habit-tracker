// Stats page: numbers, graphs, the year map and badges, for one habit or all of them.
import { state, allHabits, habitById, getEntry, isDone, isAmount, inkOf, ensureHistory, habitStarts } from './store.js?v=20261230020053';
import { MONTHS, MONTHS_LONG, WEEKDAYS_LONG, today, addDays, toDate, fromDate } from './dates.js?v=20261230020053';
import { esc, icon, steady } from './ui.js?v=20261230020053';
import { weekStartOf, doneInWeek, prettyDay } from './tracker.js?v=20261230020053';

const view = { y: new Date().getFullYear(), h: 'all' };
let root, data = null, askedFor = '';

/* ======================= the maths =======================
   The rules, in one place:
   - Counting starts the day a habit began (created, or its first mark).
   - Rest days are left out completely: they neither help nor hurt, and don't break a streak.
   - Today only counts once it is marked. The day isn't over yet.
   - Weekly-goal habits are judged week by week; a week belongs to the month and year its middle day falls in.
     The current week, and the week a habit began in, only count once the goal is met. */

function eachDay(a, b, f) {
  const d = toDate(a);
  for (let s = a; s <= b; ) { f(s, d.getDay(), d.getMonth()); d.setDate(d.getDate() + 1); s = fromDate(d); }
}
const status = (h, day) => { const e = getEntry(h.id, day); return isDone(h, e) ? 1 : e?.status === 2 ? 2 : 0; };

/** Streaks in days (daily habits) or weeks (weekly-goal habits). */
function streaks(h, start) {
  const t = today(), pw = +h.per_week;
  let best = 0, run = 0;
  if (pw) {
    for (let w = weekStartOf(start); w <= t; w = addDays(w, 7)) {
      if (doneInWeek(h, w) >= pw) best = Math.max(best, ++run);
      else if (addDays(w, 6) < t) run = 0;       // the current week isn't over: it can't break the streak yet
    }
    return { cur: run, best, unit: 'week' };
  }
  eachDay(start, t, d => { const v = status(h, d); if (v === 1) best = Math.max(best, ++run); else if (v !== 2 && d !== t) run = 0; });
  return { cur: run, best, unit: 'day' };
}

/** One habit, one year: done / possible overall, by month, by weekday, per day. */
function yearStats(h, y, start) {
  const t = today(), a = start > `${y}-01-01` ? start : `${y}-01-01`, b = t < `${y}-12-31` ? t : `${y}-12-31`, pw = +h.per_week;
  const mo = Array.from({ length: 12 }, () => ({ d: 0, p: 0 })), wd = Array.from({ length: 7 }, () => ({ d: 0, p: 0 })), day = {};
  let done = 0, poss = 0, hit = 0, rest = 0, total = 0;
  eachDay(a, b, (ds, w, m) => {
    const v = status(h, ds), e = getEntry(h.id, ds);
    if (e?.amount) total += +e.amount;
    if (v === 2) { rest++; return; }
    if (!v && ds === t) return;
    wd[w].p++; day[ds] = v;
    if (v) { done++; wd[w].d++; }
    if (!pw) { poss++; mo[m].p++; if (v) { hit++; mo[m].d++; } }
  });
  if (pw) for (let ws = weekStartOf(a); ws <= b; ws = addDays(ws, 7)) {
    const mid = addDays(ws, 3), m = +mid.slice(5, 7) - 1, ok = doneInWeek(h, ws) >= pw;
    if (+mid.slice(0, 4) !== y || (!ok && (addDays(ws, 6) >= t || ws < start))) continue;
    poss++; mo[m].p++; if (ok) { hit++; mo[m].d++; }
  }
  return { done, poss, hit, mo, wd, day, rest, total };
}

const pct = (d, p) => p ? Math.round(d / p * 100) : 0;
const count = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const big = (n, unit) => `${n}<small> ${unit}${n === 1 ? '' : 's'}</small>`;

function compute() {
  const y = view.y, starts = habitStarts(), list = allHabits().filter(h => view.h === 'all' || h.id === view.h);
  const rows = list.map(h => ({ h, Y: yearStats(h, y, starts.get(h.id)), S: streaks(h, starts.get(h.id)) }));
  const mo = Array.from({ length: 12 }, () => ({ d: 0, p: 0 })), wd = Array.from({ length: 7 }, () => ({ d: 0, p: 0 })), dd = {}, dp = {};
  for (const { h, Y } of rows) {
    Y.mo.forEach((x, i) => { mo[i].d += x.d; mo[i].p += x.p; });
    Y.wd.forEach((x, i) => { wd[i].d += x.d; wd[i].p += x.p; });
    // a weekly habit adds to a day's colour when done, but a day off isn't a miss
    for (const k in Y.day) if (!+h.per_week || Y.day[k]) { dd[k] = (dd[k] || 0) + Y.day[k]; dp[k] = (dp[k] || 0) + 1; }
  }
  const heat = Object.fromEntries(Object.keys(dp).map(k => [k, dd[k] / dp[k]]));
  const rates = rows.filter(r => r.Y.poss).map(r => r.Y.hit / r.Y.poss);
  const rate = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length * 100) : null;
  return { y, rows, mo, wd, heat, rate, marks: rows.reduce((a, r) => a + r.Y.done, 0), perfect: perfectDays(starts, y).days, single: view.h !== 'all' };
}

/** Days when every daily habit that existed was done (rest days allowed, but not only rest days). */
function perfectDays(starts, year) {
  const daily = allHabits().filter(h => !+h.per_week && !h.archived), t = today();
  let days = 0, run = 0, best = 0;
  if (!daily.length) return { days, best };
  const first = daily.map(h => starts.get(h.id)).sort()[0], a = year && first < `${year}-01-01` ? `${year}-01-01` : first, b = year && t > `${year}-12-31` ? `${year}-12-31` : t;
  eachDay(a, b, d => {
    const v = daily.filter(h => starts.get(h.id) <= d).map(h => status(h, d));
    if (v.length && v.every(Boolean) && v.includes(1)) { days++; best = Math.max(best, ++run); } else if (d !== t) run = 0;
  });
  return { days, best };
}

/* ======================= drawing ======================= */

export function mountStats(el) {
  root = el;
  root.innerHTML = `
    <div class="sx">
      <h1 class="page-title">Stats</h1>
      <label class="pick"><span class="sr">Habit</span><select id="st-h"></select></label>
      <div class="yb"><button class="band-btn sq" id="st-p" aria-label="Previous year">${icon('left')}</button><b id="st-y"></b><button class="band-btn sq" id="st-n" aria-label="Next year">${icon('right')}</button></div>
    </div>
    <div id="st-body"></div>
    <div class="tip" id="tip" hidden></div>`;
  const $ = s => root.querySelector(s);
  $('#st-h').onchange = e => { view.h = e.target.value; renderStats(); };
  $('#st-p').onclick = () => { view.y--; renderStats(); };
  $('#st-n').onclick = () => { view.y++; renderStats(); };
  root.addEventListener('click', e => { const r = e.target.closest('[data-pick]'); if (r) { view.h = r.dataset.pick; renderStats(); scrollTo({ top: 0, behavior: 'smooth' }); } });

  // hover / tap for details on chart marks
  const tip = $('#tip');
  const show = e => {
    const m = e.target.closest?.('[data-tip]');
    if (!m) { tip.hidden = true; return; }
    tip.textContent = m.dataset.tip; tip.hidden = false;
    const x = Math.min(Math.max(8, e.clientX - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 8), y = e.clientY - tip.offsetHeight - 14;
    tip.style.left = x + 'px'; tip.style.top = (y < 8 ? e.clientY + 18 : y) + 'px';
  };
  root.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') show(e); });
  root.addEventListener('pointerdown', show);
  root.addEventListener('pointerleave', () => { tip.hidden = true; });
  addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
  let w = 0;
  new ResizeObserver(() => { if (!root.hidden && data && root.clientWidth !== w) { w = root.clientWidth; drawLine(); drawHeat(); } }).observe(root);
}

export function openStatsFor(id) { view.h = id; view.y = new Date().getFullYear(); }

export function renderStats() { if (root && !root.hidden && state.ready) steady(draw); }
function draw() {
  const habits = allHabits(), $ = s => root.querySelector(s), body = $('#st-body'), thisYear = +today().slice(0, 4);
  if (view.h !== 'all' && !habitById(view.h)) view.h = 'all';
  $('#st-h').innerHTML = '<option value="all">All habits</option>' + habits.map(h => `<option value="${esc(h.id)}">${esc(h.name)}${h.archived ? ' (archived)' : ''}</option>`).join('');
  $('#st-h').value = view.h;
  $('#st-y').textContent = view.y;
  $('#st-n').disabled = view.y >= thisYear;
  if (!habits.length) {
    data = null;
    body.innerHTML = '<div class="pan empty"><h2>Nothing here yet</h2><p class="sub">Add a habit and mark a few days. Your numbers, graphs and badges will grow here.</p><a class="btn primary" href="#tracker">Go to the card</a></div>';
    return;
  }
  if (askedFor !== state.user?.id + habits.length) { askedFor = state.user?.id + habits.length; ensureHistory(); } // redraws by itself when older years arrive

  const D = data = compute(), one = D.single ? D.rows[0] : null, color = D.color = one ? inkOf(one.h) : 'var(--accent-card)', who = one ? esc(one.h.name) : 'your habits';
  const title = D.rate === null ? `Nothing to count yet for ${D.y}` : one && +one.h.per_week ? `${who}: goal met in ${D.rate}% of weeks` : `You kept ${who} ${D.rate}% of the time`;

  let kpis;
  if (one) {
    const { Y, S, h } = one;
    kpis = [[big(S.cur, S.unit), 'current streak'], [big(S.best, S.unit), 'best streak ever'], [Y.done, `days done in ${D.y}`]];
    if (isAmount(h)) kpis.push([h.kind === 'time' ? `${Math.round(Y.total / 6) / 10}<small> hours</small>` : `${Math.round(Y.total).toLocaleString()}<small> ${esc(h.unit || '')}</small>`, `in total in ${D.y}`]);
    else kpis.push([Y.rest, `rest days in ${D.y}`]);
  } else {
    // compare day and week streaks fairly: by how many days they cover
    const len = (r, k) => r.S[k] * (r.S.unit === 'week' ? 7 : 1), top = k => D.rows.reduce((a, b) => len(b, k) > len(a, k) ? b : a), c = top('cur'), b = top('best');
    kpis = [[big(c.S.cur, c.S.unit), c.S.cur ? `running now: ${esc(c.h.name)}` : 'running now'], [big(b.S.best, b.S.unit), b.S.best ? `best streak: ${esc(b.h.name)}` : 'best streak'], [D.marks, `boxes marked in ${D.y}`], [D.perfect, `perfect ${D.perfect === 1 ? 'day' : 'days'}: every daily habit done`]];
  }

  const best = list => list.map((x, i) => ({ i, p: x.p, r: x.p ? x.d / x.p : 0 })).filter(x => x.p).sort((a, b) => b.r - a.r);
  const facts = [], bm = best(D.mo), bw = best(D.wd), nm = +today().slice(5, 7) - 1;
  if (bm.length > 1) facts.push([MONTHS_LONG[bm[0].i], `best month, ${Math.round(bm[0].r * 100)}%`]);
  if (bw.length > 1 && bw[0].r !== bw.at(-1).r) { facts.push([WEEKDAYS_LONG[bw[0].i], `strongest day, ${Math.round(bw[0].r * 100)}%`]); facts.push([WEEKDAYS_LONG[bw.at(-1).i], `slips most, ${Math.round(bw.at(-1).r * 100)}%`]); }
  if (D.y === thisYear && nm && D.mo[nm - 1].p && D.mo[nm].p) { const x = pct(D.mo[nm].d, D.mo[nm].p) - pct(D.mo[nm - 1].d, D.mo[nm - 1].p); facts.push([x ? `${x > 0 ? 'Up' : 'Down'} ${Math.abs(x)} points` : 'Level', `${MONTHS_LONG[nm]} against ${MONTHS_LONG[nm - 1]}`]); }
  const ranked = D.rows.filter(r => r.Y.poss).sort((a, b) => b.Y.hit / b.Y.poss - a.Y.hit / a.Y.poss);
  const order = [...Array(7)].map((_, i) => (i + state.settings.weekStart) % 7);
  const bar = (label, p, c, tip, pick = '', cls = '') => `<${pick ? `button data-pick="${esc(pick)}"` : 'div'} class="bar" data-tip="${tip}"><span class="l ${cls}"${cls ? ` style="color:${c}"` : ''}>${label}</span><span class="t"><i style="width:${p}%;background:${c}"></i></span><em>${p}%</em></${pick ? 'button' : 'div'}>`;

  body.innerHTML = `
    <h2 class="finding">${title}</h2>
    <div class="kpis">${kpis.map(k => `<div class="kpi"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>

    <div class="pan"><h2>Year map</h2><p class="sub">Every day of ${D.y}. ${one ? 'Filled means done.' : 'The stronger the colour, the more habits done.'}</p>
      <div class="scroll"><svg class="chart" id="st-heat" role="img" aria-label="Year map of days done"></svg></div>
      ${one ? '' : `<div class="legend"><span>Less</span>${[0, .25, .5, .75, 1].map(v => `<i style="background:${v ? color : 'var(--ink)'};opacity:${v ? .25 + .75 * v : .1}"></i>`).join('')}<span>More</span></div>`}
    </div>

    <div class="two">
      <div class="pan"><h2>Month by month</h2><p class="sub">Share of ${one && +one.h.per_week ? 'weeks that met the goal' : 'days done'}.</p><svg class="chart" id="st-line" role="img" aria-label="Share done each month"></svg></div>
      <div class="pan"><h2>By weekday</h2><p class="sub">Which days you show up for.</p><div class="bars">${order.map(i => { const p = pct(D.wd[i].d, D.wd[i].p); return bar(WEEKDAYS_LONG[i], p, color, `${WEEKDAYS_LONG[i]}: ${D.wd[i].d} of ${D.wd[i].p}`); }).join('')}</div></div>
    </div>

    ${!one && ranked.length > 1 ? `<div class="pan"><h2>Side by side</h2><p class="sub">Tap a habit to look closer.</p><div class="bars wide-l">${ranked.map(r => bar(esc(r.h.name), pct(r.Y.hit, r.Y.poss), esc(inkOf(r.h)), `${esc(r.h.name)}: ${r.Y.hit} of ${count(r.Y.poss, +r.h.per_week ? 'week' : 'day')}`, r.h.id, 'h')).join('')}</div></div>` : ''}
    ${facts.length ? `<div class="pan"><h2>Worth knowing</h2><div class="facts">${facts.map(f => `<div><b>${f[0]}</b><span>${f[1]}</span></div>`).join('')}</div></div>` : ''}
    ${badgePanel(D, one)}
    ${one ? '' : `<div class="pan"><h2>In numbers</h2><div class="scroll"><table class="st"><thead><tr><th>Habit</th><th>Rate</th><th>Streak</th><th>Best</th><th class="wide">Done in ${D.y}</th><th class="wide">Goal</th></tr></thead><tbody>
      ${D.rows.map(({ h, Y, S }) => `<tr><td class="hn" style="color:${esc(inkOf(h))}">${esc(h.name)}</td><td>${Y.poss ? pct(Y.hit, Y.poss) + '%' : '–'}</td><td>${count(S.cur, S.unit)}</td><td>${count(S.best, S.unit)}</td><td class="wide">${count(Y.done, 'day')}</td><td class="wide">${[isAmount(h) ? `${h.goal || 1} ${esc(h.kind === 'time' ? 'min' : h.unit || '')}` : '', +h.per_week ? `${h.per_week}× a week` : 'every day'].filter(Boolean).join(', ')}</td></tr>`).join('')}
    </tbody></table></div></div>`}`;
  drawLine(); drawHeat();
}

/* ======================= badges ======================= */
function badgePanel(D, one) {
  const ring = (n, p, c, unit) => `<span class="ring${p >= 1 ? ' got' : ''}" style="--p:${Math.floor(p * 100)};--bc:${c}"><b>${n}</b></span>${unit}`;
  const medals = D.rows.filter(r => !r.h.archived || one).map(({ h, S }) => {
    const week = S.unit === 'week', c = esc(inkOf(h));
    return `<div class="mrow">${one ? '' : `<span class="hname" style="--hc:${c}">${esc(h.name)}</span>`}<div class="medals">${(week ? [4, 12, 52] : [7, 30, 100]).map(n => `<div title="${S.best >= n ? 'Earned' : `Best so far: ${count(S.best, S.unit)}`}">${ring(n, Math.min(1, S.best / n), c, `<small>${week ? 'weeks' : 'days'}</small>`)}</div>`).join('')}</div></div>`;
  }).join('');
  let general = '';
  if (!one) {
    let marks = 0; const by = new Map(allHabits().map(h => [h.id, h]));
    for (const [k, e] of state.entries) { const h = by.get(k.slice(0, -11)); if (h && isDone(h, e)) marks++; }
    const { best: run, days } = perfectDays(habitStarts()), c = 'var(--accent-card)';
    general = `<div class="medals gen">${[[1, run, 'perfect day'], [7, run, 'perfect days in a row'], [30, days, 'perfect days in all'], [100, marks, 'boxes marked'], [500, marks, 'boxes marked'], [1000, marks, 'boxes marked']].map(([n, v, l]) => `<div title="${v >= n ? 'Earned' : `${v} so far`}">${ring(n >= 1000 ? '1k' : n, Math.min(1, v / n), c, `<small>${l}</small>`)}</div>`).join('')}</div>`;
  }
  return `<div class="pan"><h2>Badges</h2><p class="sub">A ring fills as you get closer. Streak badges count your best streak ever.</p>${general}<div class="mrows">${medals}</div></div>`;
}

/** Line chart of monthly consistency (one series, so no legend). */
function drawLine() {
  const el = root.querySelector('#st-line'); if (!el || !data) return;
  const w = el.clientWidth || 500, h = 220, L = 38, R = 12, T = 12, Bm = 26;
  el.setAttribute('viewBox', `0 0 ${w} ${h}`); el.setAttribute('height', h);
  const xs = i => L + (w - L - R) * i / 11, ys = v => T + (h - T - Bm) * (1 - v);
  const pts = data.mo.map((x, i) => x.p ? [xs(i), ys(x.d / x.p), Math.round(x.d / x.p * 100), x.d, x.p, i] : null);
  let g = '';
  for (const v of [0, .5, 1]) g += `<line x1="${L}" x2="${w - R}" y1="${ys(v)}" y2="${ys(v)}" stroke="var(--ink)" stroke-opacity=".14" stroke-width="1"/><text x="${L - 6}" y="${ys(v) + 4}" text-anchor="end">${v * 100}%</text>`;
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
}

/** Year map: one square per day, darker = more done (single hue, light to dark). */
function drawHeat() {
  const el = root.querySelector('#st-heat'); if (!el || !data) return;
  const y = data.y, ws = state.settings.weekStart;
  const start = new Date(y, 0, 1); while (start.getDay() !== ws) start.setDate(start.getDate() - 1);
  const cols = Math.ceil(((new Date(y, 11, 31) - start) / 864e5 + 1) / 7);
  const avail = Math.max(560, el.parentElement.clientWidth || 700) - 30;
  const c = Math.max(10, Math.min(22, Math.floor(avail / cols) - 2)), gp = 2, L = 26, T = 18;
  const W = L + cols * (c + gp), H = T + 7 * (c + gp);
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.setAttribute('width', W); el.setAttribute('height', H); el.style.width = W + 'px';
  let g = '';
  for (let r = 0; r < 7; r++) if ((r + ws) % 7 % 2) g += `<text x="0" y="${T + r * (c + gp) + c / 2 + 4}">${'SMTWTFS'[(r + ws) % 7]}</text>`; // Mon, Wed, Fri
  let lastM = -1;
  const t = today();
  for (let k = 0; k < cols; k++) for (let r = 0; r < 7; r++) {
    const dt = new Date(start); dt.setDate(dt.getDate() + k * 7 + r);
    if (dt.getFullYear() !== y) continue;
    const s = fromDate(dt), x = L + k * (c + gp), yy = T + r * (c + gp);
    if (dt.getMonth() !== lastM) { lastM = dt.getMonth(); g += `<text x="${x}" y="11">${MONTHS[lastM]}</text>`; }
    const v = data.heat[s];
    const fill = v === undefined ? 'none' : v > 0 ? data.color : 'var(--ink)';
    const op = v === undefined ? 1 : v > 0 ? .25 + .75 * v : .1;
    const label = prettyDay(s);
    g += `<rect x="${x}" y="${yy}" width="${c}" height="${c}" rx="${c > 12 ? 3 : 2}" fill="${fill}" fill-opacity="${op}"${v === undefined ? ' stroke="var(--ink)" stroke-opacity=".13"' : ''}${s === t ? ' stroke="var(--ink)" stroke-width="1.5"' : ''} data-tip="${label}${v === undefined ? (s > t ? '' : s === t ? ' · today' : ' · not counted') : data.single ? (v ? ' · done' : ' · missed') : ` · ${Math.round(v * 100)}% done`}"/>`;
  }
  el.innerHTML = g;
  if (y === new Date().getFullYear()) {
    const box = el.parentElement, todayX = L + Math.floor((toDate(t) - start) / 864e5 / 7) * (c + gp);
    if (box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, todayX - box.clientWidth + 60);
  }
}
