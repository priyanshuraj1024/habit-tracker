// Settings page: every look-and-feel option, the past-days lock, habits and account.
// Every change is saved to your account straight away (see updateSettings in store.js),
// so it is the same next time and on every device.
import { state, DEFAULT_SETTINGS, allHabits, activeHabits, addHabit, updateHabit, moveHabit, deleteHabit, updateSettings, inkOf } from './store.js?v=20261230002557';
import { DEMO } from './supabase.js?v=20261230002557';
import { signOut } from './auth.js?v=20261230002557';
import { esc } from './ui.js?v=20261230002557';
import { PRESETS, THEME_GROUPS, COLOR_FIELDS, FONT_GROUPS, fontScale, loadAllFonts } from './theme.js?v=20261230002557';
import { MARK_NAMES, MARK_SHAPES } from './marks.js?v=20261230002557';
import { gridHTML } from './tracker.js?v=20261230002557';

let fontGroup = 0;   // which font group is open in the picker
let themeGroup = -1; // -1 = the group holding the current theme
// settings that "Reset look" puts back (habits, lock and week start are left alone)
const LOOK_KEYS = ['theme', 'colors', 'mark', 'pen', 'wobble', 'nameFont', 'nameSize', 'nameCase', 'title', 'weekdays', 'weekends', 'highlightToday', 'rows',
  'bgStyle', 'lineWidth', 'lineStyle', 'boxShape', 'boxGap', 'rowHeight', 'cardRadius', 'cardShadow', 'cardBorder', 'tabShape', 'headFont', 'inkMode', 'ink',
  'cardWidth', 'cardPad', 'shadow', 'outline', 'outlineColor', 'tilt', 'deco', 'paper', 'paperAlpha', 'headerStyle', 'titleAlign', 'titleSize', 'titleSpacing', 'titleCase', 'motto', 'showDone', 'nameCol', 'nameWrap'];
const PX = ['lineWidth', 'cardRadius', 'boxGap', 'rowHeight', 'nameSize', 'titleSize'];

let root, armedDelete = null, armedReset = false, fontGroupSet = false;

/* ---------- install help, per device ---------- */
function installHelp() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return '<p class="sub">✓ Installed. You\'re using the app version.</p>';
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const safariMac = /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Brave/.test(ua) && !ios;
  const android = /Android/.test(ua);
  let how;
  if (window.installPrompt) how = '<button class="btn primary" id="install">Install Habit tracker</button>';
  else if (ios) how = 'In Safari, tap the <b>Share</b> button, then <b>Add to Home Screen</b>.';
  else if (safariMac) how = 'In Safari\'s menu bar, choose <b>File → Add to Dock</b>.';
  else if (android) how = 'Open your browser\'s <b>⋮</b> menu and tap <b>Install app</b> or <b>Add to Home screen</b>.';
  else how = 'Click the <b>install</b> icon at the right end of the address bar, or open the browser menu and choose <b>Install Habit tracker</b> (in Brave: <b>☰ → Save and share → Install page as app</b>).';
  return `<p class="sub">Install it to open from your Dock or home screen like a normal app, in its own window, and it keeps working offline. Changes made offline save when you're back online.</p><div class="row">${how}</div>`;
}

/* ---------- small builders ---------- */
const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, l]) =>
  `<button type="button" data-set="${key}" data-val="${v}" aria-pressed="${String(state.settings[key]) === String(v)}">${l}</button>`).join('')}</div>`;
const range = (key, label, min, max, step) =>
  `<label class="rng"><span>${label}</span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${state.settings[key]}"><output>${state.settings[key]}${PX.includes(key) ? 'px' : key === 'paperAlpha' ? '%' : ''}</output></label>`;
const check = (key, label) => `<label class="row"><input type="checkbox" data-k="${key}" ${state.settings[key] ? 'checked' : ''}> ${label}</label>`;

export function mountSettings(el) {
  root = el;
  root.addEventListener('focusin', loadAllFonts, { once: true });
  addEventListener('hashchange', () => { if (location.hash === '#settings') loadAllFonts(); });
  if (location.hash === '#settings') loadAllFonts();
  document.addEventListener('installable', () => renderSettings(true));
  root.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <div class="set-layout">
      <div class="preview-wrap"><div class="card-wrap"><span class="deco" aria-hidden="true"></span><div class="card"><div class="band"><div class="ttl-wrap"><div class="ttl" id="pttl"></div><div class="motto" id="pmotto"></div></div><div class="yr"><b>Preview</b></div><div class="tabs" id="ptabs" aria-hidden="true"></div></div><div class="sheet"><div class="gscroll"><table class="g" id="pgrid"></table></div></div></div></div></div>
      <div class="panels" id="spanels"></div>
    </div>`;

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    // option buttons: data-set="key" data-val="value"
    if (b.dataset.set) {
      let v = b.dataset.val;
      if (/^-?\d+(\.\d+)?$/.test(v)) v = +v;
      return updateSettings({ [b.dataset.set]: v });
    }
    if (b.dataset.theme) {
      const { name, ...colors } = PRESETS[b.dataset.theme];
      return updateSettings({ theme: b.dataset.theme, colors });
    }
    if (b.dataset.tgroup) { themeGroup = +b.dataset.tgroup; return renderSettings(true); }
    if (b.dataset.fgroup) { fontGroup = +b.dataset.fgroup; return renderSettings(true); }
    if (b.id === 'surprise') {
      const keys = Object.keys(PRESETS).filter(k => k !== state.settings.theme), k = keys[Math.floor(Math.random() * keys.length)];
      const { name, ...colors } = PRESETS[k];
      themeGroup = -1;
      return updateSettings({ theme: k, colors });
    }
    if (b.id === 'reset-look') {
      if (!armedReset) { armedReset = true; return renderSettings(true); }
      armedReset = false;
      const d = structuredClone(DEFAULT_SETTINGS), patch = {};
      for (const k of LOOK_KEYS) patch[k] = d[k];
      return updateSettings(patch);
    }
    if (b.id === 'add-habit') { const i = root.querySelector('#new-habit'); if (i.value.trim()) { addHabit(i.value); i.value = ''; renderSettings(true); } return; }
    if (b.id === 'signout') return signOut();
    if (b.id === 'install' && window.installPrompt) { window.installPrompt.prompt(); window.installPrompt.userChoice.finally(() => { window.installPrompt = null; renderSettings(true); }); return; }
    const row = b.closest('.he'); if (!row) return;
    const id = row.dataset.id, h = state.habits.find(x => x.id === id); if (!h) return;
    if (b.dataset.act === 'up') moveHabit(id, -1);
    if (b.dataset.act === 'down') moveHabit(id, 1);
    if (b.dataset.act === 'archive') updateHabit(id, { archived: !h.archived });
    if (b.dataset.act === 'delete') {
      if (armedDelete !== id) { armedDelete = id; return renderSettings(true); }
      armedDelete = null; deleteHabit(id);
    }
  });

  // live changes while dragging a slider or picking a colour
  root.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.color) return updateSettings({ theme: 'custom', colors: { ...state.settings.colors, [t.dataset.color]: t.value } });
    if (t.dataset.k && t.type === 'range') {
      if (t.dataset.k === 'nameCol') {
        const v = +t.value < 80 ? 0 : +t.value;
        t.nextElementSibling.textContent = v ? v + 'px' : 'Auto';
        return updateSettings({ nameCol: v });
      }
      t.nextElementSibling.textContent = t.value + (PX.includes(t.dataset.k) ? 'px' : t.dataset.k === 'paperAlpha' ? '%' : '');
      return updateSettings({ [t.dataset.k]: +t.value });
    }
    if (t.id === 'ink-color') return updateSettings({ ink: t.value, inkMode: 'one' });
    if (t.dataset.f === 'color') updateHabit(t.closest('.he').dataset.id, { color: t.value });
  });

  root.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.k && t.type === 'checkbox') return updateSettings({ [t.dataset.k]: t.checked });
    if (t.dataset.k && t.tagName === 'SELECT') return updateSettings({ [t.dataset.k]: t.value });
    if (t.id === 'title') return updateSettings({ title: t.value.trim() || 'Habit tracker' });
    if (t.id === 'motto-input') return updateSettings({ motto: t.value.trim().slice(0, 60) });
    const row = t.closest('.he');
    if (row && t.dataset.f === 'kind') {
      const kind = t.value, patch = { kind };
      if (kind === 'count') { patch.goal = 8; patch.unit = 'times'; }
      if (kind === 'time') { patch.goal = 60; patch.unit = 'min'; }
      if (kind === 'check') { patch.goal = null; patch.unit = null; }
      updateHabit(row.dataset.id, patch);
      return renderSettings(true);
    }
    if (row && t.dataset.f === 'goal') { const v = Math.max(1, Math.round(+t.value || 0)); t.value = v; return updateHabit(row.dataset.id, { goal: v }); }
    if (row && t.dataset.f === 'unit') return updateHabit(row.dataset.id, { unit: t.value.trim().slice(0, 20) || null });
    if (row && t.dataset.f === 'per_week') return updateHabit(row.dataset.id, { per_week: +t.value });
    if (row && t.dataset.f === 'name') {
      const h = state.habits.find(x => x.id === row.dataset.id); if (!h) return;
      const v = t.value.trim(); if (v) updateHabit(h.id, { name: v.slice(0, 60) }); else t.value = h.name;
    }
  });

  // when a slider or colour picker is let go, redraw the panels once
  root.addEventListener('focusout', () => setTimeout(() => { if (!root.contains(document.activeElement)) renderSettings(); }, 0));
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'new-habit') root.querySelector('#add-habit').click(); });
}

/** The small card at the top that shows changes as you make them. */
function renderPreview() {
  const s = state.settings, now = new Date();
  root.querySelector('#pttl').textContent = s.title || 'Habit tracker';
  root.querySelector('#pmotto').textContent = s.motto || '';
  root.querySelector('#ptabs').innerHTML = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((m, i) => `<button tabindex="-1" aria-pressed="${i === 2}">${m}</button>`).join('');
  const mine = activeHabits().slice(0, 3);
  const habits = mine.length ? mine : [{ id: 'a', name: 'Read 10 min', color: '#d6403a' }, { id: 'b', name: 'Walk', color: '#2f63d6' }, { id: 'c', name: 'Study 2 hr', color: '#2f9a55' }];
  const pattern = [[1,1,1,0,1,1,1,1,0,1,1,1,2,1], [1,0,1,1,1,0,0,1,1,1,0,1,1,1], [0,1,1,1,0,1,1,0,1,1,1,1,0,1]];
  root.querySelector('#pgrid').innerHTML = gridHTML({
    y: now.getFullYear(), m: now.getMonth(), habits, rows: 3, live: false, days: s.layout === 'cols' ? 7 : 14,
    get: (id, d) => pattern[habits.findIndex(h => h.id === id)]?.[d - 1] || 0,
  });
}

/** force = rebuild even if a control has focus */
export function renderSettings(force) {
  if (!root || root.hidden) return;
  renderPreview();
  // while a slider is dragged, a colour picked or text typed, only the preview updates
  const a = document.activeElement;
  if (!force && a && root.contains(a) && a.matches('input:not([type=checkbox]):not([type=radio]), select')) return;

  const s = state.settings, list = allHabits();
  if (!fontGroupSet) { fontGroupSet = true; fontGroup = Math.max(0, FONT_GROUPS.findIndex(([, l]) => l.some(([f]) => f === s.nameFont))); }
  const keepScroll = scrollY;
  root.querySelector('#spanels').innerHTML = `
    <div class="pan wide">
      <h2>Theme</h2>
      <p class="sub">${Object.keys(PRESETS).length} ready-made looks in ${THEME_GROUPS.length} groups. Pick one, then change anything below. Everything saves to your account automatically.</p>
      ${(() => {
        const cur = THEME_GROUPS.findIndex(([, g]) => s.theme in g), open = themeGroup >= 0 ? themeGroup : Math.max(0, cur);
        return `<div class="seg grp" role="tablist">${THEME_GROUPS.map(([n], i) => `<button type="button" data-tgroup="${i}" aria-pressed="${i === open}">${n}${i === cur ? ' •' : ''}</button>`).join('')}</div>
          <div class="sw">${Object.entries(THEME_GROUPS[open][1]).map(([k, p]) => `<button class="pre" data-theme="${k}" aria-pressed="${s.theme === k}"><i style="background:${p.desk}"><u style="background:${p.frame}"></u><s style="background:${p.card};box-shadow:inset 0 0 0 2px ${p.accent}"><b style="background:${p.accent}"></b></s></i>${p.name}</button>`).join('')}</div>`;
      })()}
      <div class="row" style="margin-top:8px">
        <button class="btn sm" id="surprise">🎲 Surprise me</button>
        <button class="btn sm${armedReset ? ' danger sure' : ''}" id="reset-look">${armedReset ? 'Tap again to reset every look setting' : 'Reset look to default'}</button>
      </div>
    </div>

    <div class="pan">
      <h2>Colours</h2>
      <p class="sub">${s.theme === 'custom' ? 'Your own colours.' : 'Changing one makes this your own custom theme.'}</p>
      <div class="cols">${COLOR_FIELDS.map(([k, l]) => `<label><input type="color" data-color="${k}" value="${esc(s.colors[k])}">${l}</label>`).join('')}</div>
      <h3>Page background style</h3>
      ${seg('bgStyle', [['solid', 'Plain'], ['gradient', 'Gradient'], ['dots', 'Dots'], ['grid', 'Grid paper']])}
    </div>

    <div class="pan">
      <h2>Lines & boxes</h2>
      <p class="sub">The grid's lines and the shape of each day's box.</p>
      <h3>Box shape</h3>
      <div class="sw">${[['square', 'Square', '0'], ['rounded', 'Rounded', '6px'], ['circle', 'Circle', '50%']].map(([v, l, r]) =>
        `<button class="opt" data-set="boxShape" data-val="${v}" aria-pressed="${s.boxShape === v}"><span class="shape" style="border-radius:${r}"></span>${l}</button>`).join('')}</div>
      <h3>Line style</h3>
      ${seg('lineStyle', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']])}
      ${range('lineWidth', 'Line thickness', 0, 4, 0.5)}
      ${range('rowHeight', 'Box height', 24, 56, 2)}
      ${s.boxShape !== 'square' ? range('boxGap', 'Space between boxes', 0, 10, 1) : ''}
    </div>

    <div class="pan">
      <h2>Card frame</h2>
      <p class="sub">The shape of the card and what it sits on.</p>
      <h3>Width</h3>
      ${seg('cardWidth', [['full', 'Full'], ['medium', 'Medium'], ['narrow', 'Narrow']])}
      <h3>Spacing inside</h3>
      ${seg('cardPad', [['compact', 'Compact'], ['comfy', 'Comfy'], ['spacious', 'Spacious']])}
      ${range('cardRadius', 'Corner roundness', 0, 40, 2)}
      <h3>Shadow</h3>
      ${seg('shadow', [['none', 'None'], ['soft', 'Soft'], ['strong', 'Strong'], ['hard', 'Hard (pop-art)']])}
      <h3>Outline</h3>
      ${seg('outline', [['off', 'Off'], ['thin', 'Thin'], ['thick', 'Thick']])}
      ${s.outline !== 'off' ? `<div style="margin-top:6px">${seg('outlineColor', [['frame', 'Header colour'], ['ink', 'Text colour'], ['accent', 'Highlight']])}</div>` : ''}
      <h3>Angle</h3>
      ${seg('tilt', [[-1, 'Tilted left'], [0, 'Straight'], [1, 'Tilted right']])}
      <h3>On top of the card</h3>
      ${seg('deco', [['none', 'Nothing'], ['pin', 'Pin'], ['tape', 'Tape'], ['magnet', 'Magnet']])}
    </div>

    <div class="pan">
      <h2>Card paper</h2>
      <p class="sub">The surface you mark on.</p>
      <h3>Texture</h3>
      ${seg('paper', [['plain', 'Plain'], ['lined', 'Lined'], ['dots', 'Dotted'], ['grid', 'Grid']])}
      ${range('paperAlpha', 'See-through', 60, 100, 5)}
      <p class="msg">Below 100 the card becomes frosted glass and the page background shows through (looks great with Gradient, Dots or Grid paper backgrounds).</p>
      <h3>Columns</h3>
      ${check('showDone', 'Show the Done column (total per habit)')}
    </div>

    <div class="pan">
      <h2>Card header</h2>
      <p class="sub">The top strip with the title and months.</p>
      <h3>Style</h3>
      ${seg('headerStyle', [['solid', 'Solid'], ['gradient', 'Gradient'], ['stripes', 'Stripes'], ['light', 'Light']])}
      <h3>Title</h3>
      <label class="row"><input type="text" id="title" maxlength="30" value="${esc(s.title)}" aria-label="Card title" style="flex:1"></label>
      <label class="row">Title font <select data-k="headFont">${FONT_GROUPS.map(([g, list]) => `<optgroup label="${g}">${list.map(([f]) => `<option ${s.headFont === f ? 'selected' : ''}>${f}</option>`).join('')}</optgroup>`).join('')}</select></label>
      ${range('titleSize', 'Title size', 12, 34, 1)}
      <div class="row">${seg('titleAlign', [['left', 'Left'], ['center', 'Centred']])} ${seg('titleCase', [['upper', 'CAPITALS'], ['none', 'As typed']])}</div>
      <h3>Letter spacing</h3>
      ${seg('titleSpacing', [['tight', 'Tight'], ['normal', 'Normal'], ['wide', 'W i d e']])}
      <h3>Motto under the title</h3>
      <label class="row"><input type="text" id="motto-input" maxlength="60" value="${esc(s.motto || '')}" placeholder="e.g. Don't break the chain" aria-label="Motto" style="flex:1"></label>
      <h3>Month tabs</h3>
      ${seg('tabShape', [['square', 'Labels'], ['round', 'Pills'], ['text', 'Just text']])}
    </div>

    <div class="pan">
      <h2>Marks</h2>
      <p class="sub">What a finished day looks like.</p>
      <div class="sw">${MARK_NAMES.map(([k, l]) => `<button class="opt" data-set="mark" data-val="${k}" aria-pressed="${s.mark === k}"><svg viewBox="0 0 20 20" ${k === 'fill' || k === 'hatch' ? 'preserveAspectRatio="none"' : ''}>${MARK_SHAPES[k]}</svg>${l}</button>`).join('')}</div>
      ${range('pen', 'Pen thickness', 1, 4, 0.2)}
      ${check('wobble', 'Hand-drawn wobble')}
      <h3>Ink colour</h3>
      ${seg('inkMode', [['habit', 'Each habit its own'], ['one', 'One colour for all']])}
      ${s.inkMode === 'one' ? `<label class="row"><input type="color" id="ink-color" value="${esc(s.ink)}"> Ink colour</label>` : '<p class="msg">Pick each habit\'s colour in Habits below.</p>'}
    </div>

    <div class="pan">
      <h2>Habit names</h2>
      <p class="sub">${FONT_GROUPS.reduce((a, [, l]) => a + l.length, 0)} fonts for the writing on the card. Tap one to use it.</p>
      ${(() => {
        const sample = esc(activeHabits()[0]?.name || 'Read 10 min');
        const cur = FONT_GROUPS.findIndex(([, l]) => l.some(([f]) => f === s.nameFont));
        return `<div class="seg grp" role="tablist">${FONT_GROUPS.map(([n, l], i) => `<button type="button" data-fgroup="${i}" aria-pressed="${i === fontGroup}">${n} (${l.length})${i === cur ? ' •' : ''}</button>`).join('')}</div>
          <div class="fonts">${FONT_GROUPS[fontGroup][1].map(([f]) => `<button class="opt f" data-set="nameFont" data-val="${f}" aria-pressed="${s.nameFont === f}"><span style="font-family:'${f}';font-size:${Math.round(22 * fontScale(f))}px">${sample}</span><small>${f}</small></button>`).join('')}</div>`;
      })()}
      <p class="msg">Current: <b>${esc(s.nameFont)}</b>. Sizes are evened out so every font looks about the same size.</p>
      ${range('nameSize', 'Size', 14, 30, 1)}
      <h3>Name column width</h3>
      <label class="rng"><span>Width</span><input type="range" data-k="nameCol" min="70" max="320" step="10" value="${s.nameCol >= 80 ? s.nameCol : 70}"><output>${s.nameCol >= 80 ? s.nameCol + 'px' : 'Auto'}</output></label>
      <p class="msg">Slide all the way left for Auto. A fixed width decides exactly where long names stop (on phones it never takes more than about half the screen).</p>
      <h3>Long names</h3>
      ${seg('nameWrap', [['cut', 'One line, cut with …'], ['wrap', 'Wrap onto 2 lines']])}
      <h3>Capitals</h3>
      ${seg('nameCase', [['upper', 'UPPERCASE'], ['none', 'As typed'], ['title', 'Title Case'], ['lower', 'lowercase']])}
    </div>

    <div class="pan">
      <h2>Card layout</h2>
      <p class="sub">How the grid is arranged and what it shows.</p>
      <h3>Layout</h3>
      ${seg('layout', [['rows', 'Habits in rows'], ['cols', 'Habits in columns']])}
      <p class="msg">${s.layout === 'cols' ? 'Habits across the top, dates going down. Works well on a phone.' : 'Habits down the side, dates across the top, like the printed card.'}</p>
      ${check('weekdays', 'Weekday letters under the dates')}
      ${check('weekends', 'Shade weekends')}
      ${check('highlightToday', 'Highlight today')}
      ${range('rows', 'Rows on the card', 3, 15, 1)}
      <h3>Weeks start on</h3>
      ${seg('weekStart', [[1, 'Monday'], [0, 'Sunday']])}
    </div>

    <div class="pan">
      <h2>Past days</h2>
      <p class="sub">Stops you from quietly changing old days. Future days can never be marked.</p>
      ${check('lockPast', 'Lock past days: only today and the 2 days before can be changed')}
    </div>

    <div class="pan wide">
      <h2>Habits</h2>
      <p class="sub">Habits carry over to every month automatically. <b>Tick</b> habits are done or not; <b>Count</b> and <b>Time</b> habits ask how much and count as done when you reach the goal. A <b>weekly goal</b> like 4× a week means you don't need every day. Archived habits leave the card but keep their history.</p>
      <div class="hl">${list.map((h, i) => `
        <div class="he${h.archived ? ' arch' : ''}" data-id="${esc(h.id)}" style="--hc:${esc(inkOf(h))}">
          <input type="color" data-f="color" value="${esc(h.color)}" aria-label="Colour for ${esc(h.name)}">
          <input type="text" data-f="name" value="${esc(h.name)}" maxlength="60" aria-label="Habit name">
          <div class="opts">
            <label>Type <select data-f="kind" aria-label="Habit type">
              <option value="check" ${h.kind === 'check' || !h.kind ? 'selected' : ''}>Tick (done / not done)</option>
              <option value="count" ${h.kind === 'count' ? 'selected' : ''}>Count (e.g. 8 glasses)</option>
              <option value="time" ${h.kind === 'time' ? 'selected' : ''}>Time (e.g. study 2 hr)</option>
            </select></label>
            ${h.kind === 'count' ? `<label>Goal <input type="number" data-f="goal" min="1" step="1" value="${h.goal ?? ''}" placeholder="8"></label>
              <label>Unit <input type="text" class="unit" data-f="unit" maxlength="20" value="${esc(h.unit || '')}" placeholder="glasses"></label>` : ''}
            ${h.kind === 'time' ? `<label>Goal <input type="number" data-f="goal" min="1" step="5" value="${h.goal ?? ''}" placeholder="120"> minutes</label>` : ''}
            <label>Weekly goal <select data-f="per_week" aria-label="Weekly goal">
              <option value="0">Every day</option>
              ${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${+h.per_week === n ? 'selected' : ''}>${n}× a week</option>`).join('')}
            </select></label>
          </div>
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

    <div class="pan wide">
      <h2>App</h2>
      ${installHelp()}
      ${check('nudge', 'Show which habits are still unmarked today (at the top of the tracker)')}
      ${check('appBadge', 'Show that number on the app icon (installed app, where supported)')}
    </div>

    <div class="pan wide">
      <h2>Account</h2>
      ${DEMO
        ? '<p class="sub">Demo mode: data is saved in this browser only.</p>'
        : `<p class="sub">Signed in as <b>${esc(state.user?.email)}</b>. Your habits and every setting on this page are saved to this account, so they're the same on every device. You stay signed in until you sign out.</p>
           <button class="btn" id="signout">Sign out</button>`}
    </div>`;
  if (Math.abs(scrollY - keepScroll) > 2) scrollTo(0, keepScroll);
}
