// Settings: habits, every look-and-feel option, the app and your account.
// Every change is saved to your account straight away (see updateSettings in store.js),
// so it is the same next time and on every device.
import { state, DEFAULT_SETTINGS, allHabits, activeHabits, habitById, addHabit, updateHabit, moveHabit, deleteHabit, updateSettings, inkOf } from './store.js?v=20261230235327';
import { DEMO } from './supabase.js?v=20261230235327';
import { esc, icon, toast, disarmLater, isPhone, steady } from './ui.js?v=20261230235327';
import { PRESETS, THEME_GROUPS, COLOR_FIELDS, FONT_GROUPS, fontScale, loadAllFonts } from './theme.js?v=20261230235327';
import { MARK_GROUPS, markSvg, markFor, isSymbol } from './marks.js?v=20261230235327';
import { gridHTML, bandHTML, extraHTML, centreWheel, fit, openAdd, fmtAmount } from './tracker.js?v=20261230235327';

const SECTIONS = [['habits', 'Habits'], ['theme', 'Theme'], ['card', 'Card'], ['grid', 'Grid'], ['writing', 'Writing'], ['marks', 'Marks'], ['app', 'App & account']];
const PX = ['lineWidth', 'cardRadius', 'boxGap', 'rowHeight', 'nameSize', 'titleSize'];
// what "Reset look" puts back (habits, the lock, week start and study term are left alone)
const KEEP = ['lockPast', 'weekStart', 'studyTerm', 'nudge', 'appBadge'];

let root, section = 'habits', openHabit = null, armed = '', fontGroup = -1, themeGroup = -1, markGroup = -1, markWho = '';

/* ---------- small builders ---------- */
const seg = (key, opts, label = '') => `<div class="seg" role="group" aria-label="${label}">${opts.map(([v, l]) =>
  `<button type="button" data-set="${key}" data-val="${v}" aria-pressed="${String(state.settings[key]) === String(v)}">${l}</button>`).join('')}</div>`;
const shown = (key, v) => key === 'nameCol' ? (v >= 80 ? v + 'px' : 'Auto') : v + (PX.includes(key) ? 'px' : key === 'paperAlpha' ? '%' : '');
const range = (key, label, min, max, step) => {
  const v = key === 'nameCol' && state.settings[key] < 80 ? 70 : state.settings[key];
  return `<label class="rng"><span>${label}</span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${shown(key, v)}</output></label>`;
};
const check = (key, label, help = '') => `<label class="switch"><span>${label}${help ? `<small>${help}</small>` : ''}</span><input type="checkbox" role="switch" data-k="${key}" ${state.settings[key] ? 'checked' : ''}></label>`;
const pan = (title, sub, body, cls = '') => `<div class="pan ${cls}"><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}${body}</div>`;
const fontSelect = key => `<select data-k="${key}">${FONT_GROUPS.map(([g, list]) => `<optgroup label="${g}">${list.map(([f]) => `<option ${state.settings[key] === f ? 'selected' : ''}>${f}</option>`).join('')}</optgroup>`).join('')}</select>`;

/* ---------- the panels in each section ---------- */
// little drawings of each header: a title line, then where the months go
const bit = (x, y, w, h, on) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" ${on ? 'class="on"' : ''}/>`, line = bit(4, 6, 20, 4), row = (n, w, y, h, on) => Array.from({ length: n }, (_, i) => bit(4 + i * (56 / n), y, w, h, i === on)).join('');
const MONTH_STYLES = [
  ['tabs', 'All months', line + row(6, 7.5, 17, 8, 4), 'Every month as a label. One tap to any month, but it takes the most room.'],
  ['letters', 'Letters', line + row(12, 3.2, 18, 5, 8), 'One slim row of initials: J F M A and so on.'],
  ['bar', 'Year bar', line + row(12, 3.6, 20, 3, 8) + Array.from({ length: 8 }, (_, i) => `<rect class="on" x="${4 + i * 56 / 12}" y="20" width="${[1, 2, 1.6, 2.6, 2.2, 3, 3.6, 2.8][i]}" height="3" rx="1"/>`).join(''), 'Each month fills up as you do your habits, so the header shows your year.'],
  ['wheel', 'Wheel', line + bit(20, 17, 24, 8, 1) + bit(4, 19, 11, 4) + bit(49, 19, 11, 4), 'This month large in the middle, the ones around it smaller. Spin it sideways, or tap a neighbour.'],
  ['side', 'Side tabs', line + Array.from({ length: 6 }, (_, i) => bit(54, 3 + i * 4.2, 8, 3.4, i === 3)).join('') + '<path d="M4 14h44M4 19h44M4 24h44"/>', 'Months down the right edge of the card, like the dividers in a diary.'],
  ['bottom', 'At the bottom', line + '<path d="M4 14h56M4 18.5h56"/>' + row(12, 3.2, 23, 4.5, 8), 'Months in one row under the grid, close to your thumb.'],
  ['corner', 'In the grid', line + '<path d="M4 14h56M4 20h56M4 26h56M26 14v12"/>' + bit(6, 15.200, 17, 3.6, 1), 'The month sits in the corner box of the grid, with arrows, and takes no extra room.'],
  ['arrows', 'Arrows', line + '<path d="M35 5l-3 3 3 3M57 5l3 3-3 3"/>' + bit(38, 6, 16, 4, 1), 'The month in the corner, with arrows on both sides.'],
  ['menu', 'Drop-down', line + bit(35, 3, 26, 10) + '<path class="onl" d="M53 6.500l2.500 2.500 2.500-2.500"/>' + bit(38, 6.5, 11, 3, 1), 'One button in the corner that opens every month.'],
  ['big', 'Big month', bit(4, 4, 14, 2.5) + bit(4, 11, 34, 9, 1) + '<path d="M51 12l-3 3 3 3M57 12l3 3-3 3"/>', 'The month as the headline, your title small above it.'],
  ['plain', 'Just the month', line + bit(42, 6, 18, 4, 1), 'Only the month and year in the corner. Tap it to change.'],
  ['hidden', 'Hidden', line, 'Only your title. Tap the title to change the month; the name shows up only when you are not on the current month.'],
];

const PANELS = {
  habits() {
    const list = allHabits();
    const how = h => [h.kind === 'count' ? `Count, ${fmtAmount(h, h.goal || 1)}` : h.kind === 'time' ? `Time, ${fmtAmount(h, h.goal || 30)}` : 'Tick', +h.per_week ? `${h.per_week}× a week` : 'every day', h.archived ? 'archived' : ''].filter(Boolean).join(' · ');
    return pan('Your habits', list.length ? 'Tap a habit to change it. Habits carry over to every month.' : 'No habits yet. Add your first one to start your card.', `
      <div class="hl">${list.map((h, i) => {
        const open = openHabit === h.id, id = esc(h.id);
        return `<div class="he${h.archived ? ' arch' : ''}${open ? ' open' : ''}" data-id="${id}" style="--hc:${esc(inkOf(h))}">
          <button class="he-h" data-open aria-expanded="${open}"><i class="dot"></i><span><b class="hname">${esc(h.name)}</b><small>${esc(how(h))}</small></span>${icon(open ? 'up' : 'down')}</button>
          ${open ? `<div class="he-b">
            <div class="two-in"><label class="grow">Name <input type="text" data-f="name" value="${esc(h.name)}" maxlength="60"></label><label>Colour <input type="color" data-f="color" value="${esc(h.color)}"></label></div>
            ${state.settings.inkMode === 'one' ? '<p class="msg">All habits currently share one ink colour (Marks → Ink).</p>' : ''}
            <div class="two-in">
              <label>Type <select data-f="kind"><option value="check">Tick: done or not</option><option value="count" ${h.kind === 'count' ? 'selected' : ''}>Count: 8 glasses</option><option value="time" ${h.kind === 'time' ? 'selected' : ''}>Time: study 2 hours</option></select></label>
              <label>How often <select data-f="per_week"><option value="0">Every day</option>${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${+h.per_week === n ? 'selected' : ''}>${n}× a week</option>`).join('')}</select></label>
            </div>
            ${h.kind === 'count' || h.kind === 'time' ? `<div class="two-in"><label>${h.kind === 'time' ? 'Goal in minutes' : 'Goal a day'} <input type="number" data-f="goal" min="1" step="1" inputmode="numeric" value="${h.goal ?? ''}"></label>${h.kind === 'count' ? `<label>Unit <input type="text" data-f="unit" maxlength="20" value="${esc(h.unit || '')}" placeholder="glasses"></label>` : ''}</div>` : ''}
            <div class="acts">
              <button class="btn sm" data-act="up" ${i ? '' : 'disabled'} aria-label="Move up">${icon('up')}</button><button class="btn sm" data-act="down" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Move down">${icon('down')}</button>
              <button class="btn sm" data-act="archive">${h.archived ? 'Put back on the card' : 'Archive'}</button>
              <button class="btn sm danger${armed === h.id ? ' sure' : ''}" data-act="delete">${armed === h.id ? 'Tap again to delete it and its history' : 'Delete'}</button>
            </div>
            <p class="msg">Archive takes a habit off the card but keeps its history and stats.</p>
          </div>` : ''}</div>`;
      }).join('')}</div>
      <button class="btn primary add-wide" id="add-habit">${icon('plus')} Add a habit</button>`, 'wide') +
    pan('Past days', '', check('lockPast', 'Lock past days', 'Only today and the 2 days before can be changed. Future days can never be marked.')) +
    pan('Today strip', '', check('nudge', "Show today's unmarked habits", 'A strip above the card. Tap a habit there to mark it.'));
  },
  theme() {
    const s = state.settings, cur = THEME_GROUPS.findIndex(([, g]) => s.theme in g), open = themeGroup >= 0 ? themeGroup : Math.max(0, cur);
    return pan('Themes', `${Object.keys(PRESETS).length} ready-made looks. Pick one, then change anything you like.`, `
      <div class="seg" role="group" aria-label="Theme group">${THEME_GROUPS.map(([n], i) => `<button type="button" data-tgroup="${i}" aria-pressed="${i === open}">${n}</button>`).join('')}</div>
      <div class="themes">${Object.entries(THEME_GROUPS[open][1]).map(([k, p]) => `<button class="pre" data-theme="${k}" aria-pressed="${s.theme === k}"><i style="background:${p.desk}"><s style="background:${p.card}"><u style="background:${p.frame}"></u><b style="background:${p.accent}"></b></s></i>${p.name}</button>`).join('')}</div>
      <div class="acts"><button class="btn sm" id="surprise">${icon('dice')} Surprise me</button><button class="btn sm quiet${armed === 'reset' ? ' danger sure' : ''}" id="reset-look">${armed === 'reset' ? 'Tap again to reset every look setting' : 'Reset look'}</button></div>`, 'wide') +
    pan('Colours', s.theme === 'custom' ? 'Your own mix.' : 'Change one to make this theme your own.', `<div class="cols">${COLOR_FIELDS.map(([k, l]) => `<label><input type="color" data-color="${k}" value="${esc(s.colors[k])}">${l}</label>`).join('')}</div>`) +
    pan('Page background', 'What the card lies on.', seg('bgStyle', [['solid', 'Plain'], ['gradient', 'Gradient'], ['dots', 'Dots'], ['grid', 'Grid paper']]));
  },
  card() {
    const s = state.settings;
    return pan('Header', 'The top strip with the title and months.', `
        <label class="field">Title <input type="text" id="title" maxlength="30" value="${esc(s.title)}"></label>
        <label class="field">Motto <input type="text" id="motto-input" maxlength="60" value="${esc(s.motto || '')}" placeholder="Optional, e.g. Don't break the chain"></label>
        <label class="field">Title font ${fontSelect('headFont')}</label>
        ${range('titleSize', 'Title size', 12, 34, 1)}
        <h3>Title style</h3><div class="stack-seg">${seg('titleAlign', [['left', 'Left'], ['center', 'Centred']])}${seg('titleCase', [['upper', 'CAPITALS'], ['none', 'As typed']])}${seg('titleSpacing', [['tight', 'Tight'], ['normal', 'Normal'], ['wide', 'Wide']])}</div>
        <h3>Header style</h3>${seg('headerStyle', [['solid', 'Solid'], ['gradient', 'Gradient'], ['stripes', 'Stripes'], ['light', 'Light']])}`) +
      pan('Months', 'How the header shows the month. Tap the month to pick another one, or swipe the header on a phone.', `<div class="sw months">${MONTH_STYLES.map(([v, l, art]) => `<button class="opt" data-set="months" data-val="${v}" aria-pressed="${s.months === v}"><svg viewBox="0 0 64 30" class="mini" aria-hidden="true">${art}</svg>${l}</button>`).join('')}</div>
        <p class="msg">${MONTH_STYLES.find(x => x[0] === s.months)?.[3] || ''}</p>
        ${['tabs', 'letters', 'bottom'].includes(s.months) ? `<h3>Shape</h3>${seg('tabShape', [['square', 'Labels'], ['round', 'Pills'], ['text', 'Just text']])}` : ''}${s.months === 'corner' ? check('showHeader', 'Title strip', 'Turn it off to give the whole card to your habits.') : ''}`) +
      pan('Frame', 'The shape of the card.', `
        <h3>Width on a computer</h3>${seg('cardWidth', [['full', 'Full'], ['medium', 'Medium'], ['narrow', 'Narrow']])}
        <h3>Spacing inside</h3>${seg('cardPad', [['compact', 'Compact'], ['comfy', 'Comfy'], ['spacious', 'Spacious']])}
        ${range('cardRadius', 'Corner roundness', 0, 40, 2)}
        <h3>Shadow</h3>${seg('shadow', [['none', 'None'], ['soft', 'Soft'], ['strong', 'Strong'], ['hard', 'Pop-art']])}
        <h3>Outline</h3>${seg('outline', [['off', 'Off'], ['thin', 'Thin'], ['thick', 'Thick']])}${s.outline !== 'off' ? seg('outlineColor', [['frame', 'Header colour'], ['ink', 'Text colour'], ['accent', 'Highlight']]) : ''}
        <h3>Angle</h3>${seg('tilt', [[-1, 'Tilted left'], [0, 'Straight'], [1, 'Tilted right']])}
        <h3>On top of the card</h3>${seg('deco', [['none', 'Nothing'], ['pin', 'Pin'], ['tape', 'Tape'], ['magnet', 'Magnet']])}`) +
      pan('Paper', 'The surface you mark on.', `${seg('paper', [['plain', 'Plain'], ['lined', 'Lined'], ['dots', 'Dotted'], ['grid', 'Grid']])}
        ${range('paperAlpha', 'Solidness', 60, 100, 5)}<p class="msg">Below 100% the paper turns to frosted glass and the page shows through.</p>`);
  },
  grid() {
    const s = state.settings;
    return pan('Layout', '', `${seg('layout', [['rows', 'Habits in rows'], ['cols', 'Habits in columns']])}
        <p class="msg">${s.layout === 'cols' ? 'Habits across the top, dates going down.' : 'Habits down the side, dates across the top, like a printed card.'}</p>
        <h3>Weeks start on</h3>${seg('weekStart', [[1, 'Monday'], [0, 'Sunday']])}
        ${s.layout === 'cols' ? '' : range('rows', 'Rows on the card', 3, 15, 1)}`) +
      pan('Show', '', check('weekdays', 'Weekday letters') + check('weekends', 'Shaded weekends') + check('highlightToday', 'Today highlighted') + check('showDone', 'Done totals')) +
      pan('Boxes', '', `<div class="sw">${[['square', 'Square', '2px'], ['rounded', 'Rounded', '7px'], ['circle', 'Circle', '50%']].map(([v, l, r]) => `<button class="opt" data-set="boxShape" data-val="${v}" aria-pressed="${s.boxShape === v}"><span class="shape" style="border-radius:${r}"></span>${l}</button>`).join('')}</div>
        ${range('rowHeight', 'Box height', 24, 56, 2)}${s.boxShape !== 'square' ? range('boxGap', 'Space between', 0, 10, 1) : ''}`) +
      pan('Lines', '', `${seg('lineStyle', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']])}${range('lineWidth', 'Thickness', 0, 4, .5)}`);
  },
  writing() {
    const s = state.settings, cur = Math.max(0, FONT_GROUPS.findIndex(([, l]) => l.some(([f]) => f === s.nameFont))), open = fontGroup < 0 ? cur : fontGroup, sample = esc(activeHabits()[0]?.name || 'Read 10 pages');
    return pan('Habit names', `${FONT_GROUPS.reduce((a, [, l]) => a + l.length, 0)} fonts, shown with your own habit.`, `
        <div class="seg" role="group" aria-label="Font group">${FONT_GROUPS.map(([n], i) => `<button type="button" data-fgroup="${i}" aria-pressed="${i === open}">${n}</button>`).join('')}</div>
        <div class="fonts">${FONT_GROUPS[open][1].map(([f]) => `<button class="opt f" data-set="nameFont" data-val="${f}" aria-pressed="${s.nameFont === f}"><span style="font-family:'${f}';font-size:${Math.round(22 * fontScale(f))}px">${sample}</span><small>${f}</small></button>`).join('')}</div>`, 'wide') +
      pan('Size and fit', '', `${range('nameSize', 'Size', 14, 30, 1)}
        <h3>Capitals</h3>${seg('nameCase', [['upper', 'CAPITALS'], ['none', 'As typed'], ['title', 'Title Case'], ['lower', 'lowercase']])}
        ${s.layout === 'cols' ? '' : `${range('nameCol', 'Name column', 70, 320, 10)}<p class="msg">How much room names get. On a phone it never takes more than half the card, so days stay visible.</p>
        <h3>Long names</h3>${seg('nameWrap', [['cut', 'One line'], ['wrap', 'Two lines']])}`}`);
  },
  marks() {
    const s = state.settings, list = activeHabits(), who = list.find(h => h.id === markWho), own = list.filter(h => s.habitMarks?.[h.id]);
    if (!who) markWho = '';
    const now = who ? markFor(s, who.id) : s.mark, cur = Math.max(0, MARK_GROUPS.findIndex(([, l]) => l.some(([k]) => k === now))), open = markGroup < 0 ? cur : markGroup;
    const swatch = k => isSymbol(k) ? markSvg(1, k, k, false) : `<span class="box">${markSvg(1, 'swatch' + k, k, true)}</span>`;
    const help = who ? s.habitMarks?.[who.id] ? '<div class="acts"><button class="btn sm" data-marks="same">Go back to the shared one</button></div>' : '<p class="msg">Pick one and only this habit changes.</p>'
      : own.length ? `<p class="msg">${own.length === 1 ? `${esc(own[0].name)} has a filling of its own.` : `${own.length} habits have a filling of their own.`}</p>`
      : list.length > 1 ? '<p class="msg">Tap a habit above to give it a filling of its own.</p>' : '';
    return pan('Filling', 'How a finished day looks.', `
        ${list.length > 1 ? `<div class="who" role="group" aria-label="Which habit"><button data-who="" aria-pressed="${!who}">All habits</button>${list.map(h => `<button data-who="${esc(h.id)}" aria-pressed="${h === who}" style="--hc:${esc(inkOf(h))}"><i class="dot"></i>${esc(h.name)}</button>`).join('')}</div>` : ''}
        <div class="seg" role="group" aria-label="Kind of filling">${MARK_GROUPS.map(([n], i) => `<button type="button" data-mgroup="${i}" aria-pressed="${i === open}">${n}</button>`).join('')}</div>
        <div class="sw fills"${who ? ` style="--hc:${esc(inkOf(who))}"` : ''}>${MARK_GROUPS[open][1].map(([k, l]) => `<button class="opt" data-mark="${k}" aria-pressed="${now === k}">${swatch(k)}${l}</button>`).join('')}</div>
        ${help}
        ${list.length > 1 ? `<div class="acts"><button class="btn sm" data-marks="mix">${icon('dice')} A different one for each habit</button>${own.length && !who ? '<button class="btn sm" data-marks="reset">Make all habits the same</button>' : ''}</div>` : ''}`, 'wide') +
      pan('Pen', '', `${range('pen', 'Thickness', 1, 4, .2)}${range('patSize', 'Pattern size', .7, 1.8, .1)}<p class="msg">Size changes the repeating patterns in Lines and Shapes.</p>
        ${check('wobble', 'Hand-drawn wobble', 'Every box comes out a little different.')}${check('wash', 'Colour wash', "A light tint of the habit's colour behind the filling.")}`) +
      pan('Ink', '', `${seg('inkMode', [['habit', 'A colour per habit'], ['one', 'One colour']])}${s.inkMode === 'one' ? `<div class="cols"><label><input type="color" id="ink-color" value="${esc(s.ink)}">Ink colour</label></div>` : ''}`);
  },
  app() {
    return pan('Install', '', installHelp()) +
      pan('App icon', '', check('appBadge', 'Number on the app icon', "How many of today's habits are left, where your device supports it.")) +
      pan('Account', DEMO ? 'Demo mode: everything is saved in this browser only.' : `Signed in as <b>${esc(state.user?.email)}</b>`, DEMO ? '' : `<p class="msg">Your habits and settings are private to this account and the same on every device. You stay signed in until you sign out.</p>
        <button class="btn${armed === 'leave' ? ' danger sure' : ''}" id="signout">${armed === 'leave' ? "Some changes aren't saved yet. Sign out anyway?" : 'Sign out'}</button>`);
  },
};

function installHelp() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return "<p class=\"sub\">You're using the installed app. It opens instantly and works offline.</p>";
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const how = window.installPrompt ? '<button class="btn primary" id="install">Install Habit tracker</button>'
    : ios ? '<p class="msg">In Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>.</p>'
    : /Android/.test(ua) ? '<p class="msg">Open the browser menu <b>⋮</b> and tap <b>Install app</b>.</p>'
    : /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrom|Edg|Brave/.test(ua) ? '<p class="msg">In the menu bar, choose <b>File → Add to Dock</b>.</p>'
    : '<p class="msg">Click the install icon at the right end of the address bar, or look for <b>Install page as app</b> in the browser menu.</p>';
  return `<p class="sub">Open it from your Dock or home screen in its own window, even offline.</p>${how}`;
}

/* ---------- set-up and events ---------- */
export function mountSettings(el) {
  root = el;
  root.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <nav class="secs" aria-label="Settings sections">${SECTIONS.map(([k, l]) => `<button data-sec="${k}">${l}</button>`).join('')}</nav>
    <div class="preview-wrap" aria-hidden="true"><div class="card-wrap"><span class="deco"></span><div class="card"><div class="band" id="pband"></div><div class="sheet"><div class="gscroll" id="pbox"><table class="g" id="pgrid"></table></div><div class="mextra" id="pextra"></div></div></div></div><span class="ptag">Preview</span></div>
    <div class="panels" id="spanels"></div>`;
  document.addEventListener('installable', () => renderSettings(true));
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  // when a slider or colour picker is let go, redraw the panels once
  root.addEventListener('focusout', () => setTimeout(() => { if (!root.contains(document.activeElement)) renderSettings(); }, 350));
}

/** First tap arms a risky button, the second does it. */
function confirmTap(key) {
  if (armed === key) { armed = ''; return true; }
  armed = key; renderSettings(true); disarmLater(() => { armed = ''; renderSettings(); });
  return false;
}

/** Save the fillings of single habits, forgetting habits that no longer exist. */
function setHabitMarks(map) { updateSettings({ habitMarks: Object.fromEntries(Object.entries(map).filter(([id]) => habitById(id))) }); }

function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sec) { section = b.dataset.sec; armed = ''; scrollTo(0, 0); return renderSettings(true); }
  if (b.dataset.set) { // option buttons: data-set="key" data-val="value"
    const v = b.dataset.val;
    return updateSettings({ [b.dataset.set]: /^-?\d+(\.\d+)?$/.test(v) ? +v : v });
  }
  if (b.dataset.tgroup) { themeGroup = +b.dataset.tgroup; return renderSettings(true); }
  if (b.dataset.mgroup) { markGroup = +b.dataset.mgroup; return renderSettings(true); }
  if ('who' in b.dataset) { markWho = b.dataset.who; markGroup = -1; return renderSettings(true); }
  if (b.dataset.mark) return markWho ? setHabitMarks({ ...state.settings.habitMarks, [markWho]: b.dataset.mark }) : updateSettings({ mark: b.dataset.mark });
  if (b.dataset.marks) {
    const before = { ...state.settings.habitMarks };
    if (b.dataset.marks === 'same') { delete before[markWho]; markGroup = -1; return setHabitMarks(before); }
    if (b.dataset.marks === 'reset') setHabitMarks({});
    else { // one for each habit, no two alike while there are enough to go round
      const pool = MARK_GROUPS.slice(0, 3).flatMap(([, l]) => l.map(([k]) => k)).sort(() => Math.random() - .5);
      setHabitMarks(Object.fromEntries(activeHabits().map((h, i) => [h.id, pool[i % pool.length]])));
    }
    markGroup = -1; renderSettings(true);
    return toast(b.dataset.marks === 'reset' ? 'All habits share one filling' : 'New fillings for every habit', 'Undo', () => setHabitMarks(before));
  }
  if (b.dataset.fgroup) { fontGroup = +b.dataset.fgroup; return renderSettings(true); }
  const useTheme = k => { const { name, ...colors } = PRESETS[k]; updateSettings({ theme: k, colors }); };
  if (b.dataset.theme) return useTheme(b.dataset.theme);
  if (b.id === 'surprise') { const keys = Object.keys(PRESETS).filter(k => k !== state.settings.theme); themeGroup = -1; return useTheme(keys[Math.floor(Math.random() * keys.length)]); }
  if (b.id === 'reset-look') {
    if (!confirmTap('reset')) return;
    const before = structuredClone(state.settings), d = structuredClone(DEFAULT_SETTINGS);
    for (const k of KEEP) delete d[k];
    themeGroup = fontGroup = markGroup = -1; updateSettings(d);
    return toast('Look reset', 'Undo', () => updateSettings(before));
  }
  if (b.id === 'add-habit') return openAdd(b);
  if (b.id === 'install' && window.installPrompt) { window.installPrompt.prompt(); window.installPrompt.userChoice.finally(() => { window.installPrompt = null; renderSettings(true); }); return; }
  if (b.id === 'signout') {
    const force = armed === 'leave'; armed = ''; b.disabled = true; b.textContent = 'Signing out…';
    return document.dispatchEvent(new CustomEvent('ask-leave', { detail: { force, done: ok => { if (!ok) confirmTap('leave'); } } }));
  }
  const id = b.closest('.he')?.dataset.id, h = habitById(id); if (!h) return;
  if ('open' in b.dataset) { openHabit = openHabit === id ? null : id; return renderSettings(true); }
  const act = b.dataset.act;
  if (act === 'up') moveHabit(id, -1);
  if (act === 'down') moveHabit(id, 1);
  if (act === 'archive') { updateHabit(id, { archived: !h.archived }); toast(h.archived ? `"${h.name}" archived` : `"${h.name}" is back on the card`, 'Undo', () => updateHabit(id, { archived: !h.archived })); }
  if (act === 'delete' && confirmTap(id)) { deleteHabit(id); toast(`"${h.name}" deleted`); }
}

// live changes while dragging a slider or picking a colour
function onInput(e) {
  const t = e.target;
  if (t.dataset.color) return updateSettings({ theme: 'custom', colors: { ...state.settings.colors, [t.dataset.color]: t.value } });
  if (t.dataset.k && t.type === 'range') {
    const v = t.dataset.k === 'nameCol' && +t.value < 80 ? 0 : +t.value;
    t.nextElementSibling.textContent = shown(t.dataset.k, v);
    return updateSettings({ [t.dataset.k]: v });
  }
  if (t.id === 'ink-color') return updateSettings({ ink: t.value });
  if (t.dataset.f === 'color') { updateHabit(t.closest('.he').dataset.id, { color: t.value }); t.closest('.he').style.setProperty('--hc', inkOf(habitById(t.closest('.he').dataset.id))); }
}

function onChange(e) {
  const t = e.target;
  if (t.dataset.k && t.type === 'checkbox') return updateSettings({ [t.dataset.k]: t.checked });
  if (t.dataset.k && t.tagName === 'SELECT') return updateSettings({ [t.dataset.k]: t.value });
  if (t.id === 'title') return updateSettings({ title: t.value.trim() || 'Habit tracker' });
  if (t.id === 'motto-input') return updateSettings({ motto: t.value.trim().slice(0, 60) });
  const id = t.closest('.he')?.dataset.id, h = habitById(id); if (!h || !t.dataset.f) return;
  const v = t.value.trim();
  if (t.dataset.f === 'name') { if (v) updateHabit(id, { name: v.slice(0, 60) }); else t.value = h.name; }
  if (t.dataset.f === 'unit') updateHabit(id, { unit: v || null });
  if (t.dataset.f === 'per_week') updateHabit(id, { per_week: +v });
  if (t.dataset.f === 'goal') { const n = Math.min(100000, Math.max(1, Math.round(+v || 1))); t.value = n; updateHabit(id, { goal: n }); }
  if (t.dataset.f === 'kind' && v !== h.kind) {
    updateHabit(id, v === 'count' ? { kind: v, goal: 8, unit: null } : v === 'time' ? { kind: v, goal: 60, unit: 'min' } : { kind: v, goal: null, unit: null });
    renderSettings(true);
  }
}

/** The small card that shows changes as you make them. */
function renderPreview() {
  const s = state.settings, now = new Date(), $ = q => root.querySelector(q), phone = isPhone();
  root.querySelector('.preview-wrap').dataset.sec = section;
  $('#pband').innerHTML = bandHTML({ y: now.getFullYear(), m: now.getMonth(), shares: [.3, .45, .4, .6, .55, .7, .8, .65, .75, .9, .7, .85].map((v, i) => i <= now.getMonth() ? v : null) }).replace(/<(\/?)h1/g, '<$1div').replace(/<button/g, '<button tabindex="-1"');
  $('#pextra').innerHTML = extraHTML(now.getMonth()).replace(/<button/g, '<button tabindex="-1"');
  const mine = activeHabits().slice(0, 3), who = section === 'marks' && activeHabits().find(h => h.id === markWho);
  if (who && !mine.includes(who)) mine[mine.length - 1] = who; // always show the habit being changed
  const habits = mine.length ? mine : [{ id: 'a', name: 'Read 10 pages', color: '#d6403a' }, { id: 'b', name: 'Walk', color: '#2f63d6' }, { id: 'c', name: 'Study 2 hours', color: '#2f9a55' }];
  const pattern = ['11101111011121', '10111001110111', '01110110111101'];
  $('#pgrid').innerHTML = gridHTML({ y: now.getFullYear(), m: now.getMonth(), habits, rows: 0, live: false, days: s.layout === 'cols' ? 4 : phone ? 6 : 14, get: (id, d) => +(pattern[habits.findIndex(h => h.id === id)]?.[d - 1] || 0) }).replace(/<button/g, '<button tabindex="-1"');
  fit($('#pgrid'), $('#pbox')); centreWheel($('#pband'));
}

/** force = rebuild even if a control has focus */
export function renderSettings(force) {
  if (!root || root.hidden || !state.ready) return;
  const look = !['habits', 'app'].includes(section);
  root.querySelector('.preview-wrap').hidden = !look;
  root.querySelectorAll('.secs button').forEach(b => { const on = b.dataset.sec === section; b.setAttribute('aria-pressed', on); if (on && force) { const n = b.parentElement; n.scrollLeft = b.offsetLeft - n.offsetLeft - (n.clientWidth - b.offsetWidth) / 2; } }); // sideways only: the page itself must not move
  if (look) renderPreview();
  if (section === 'writing') loadAllFonts();
  // while a slider is dragged, a colour picked or text typed, only the preview updates
  const a = document.activeElement;
  if (!force && a && root.contains(a) && a.matches('input:not([type=checkbox]), select')) return;
  // redraw, then put the focus back on the same control
  const mark = a && root.contains(a) ? ['id', 'data-set', 'data-val', 'data-k', 'data-f', 'data-act', 'data-theme', 'data-tgroup', 'data-fgroup', 'data-mgroup', 'data-who', 'data-mark', 'data-marks', 'data-open'].filter(k => a.hasAttribute(k)).map(k => `[${k}="${CSS.escape(a.getAttribute(k))}"]`).join('') : '';
  const he = a?.closest?.('.he')?.dataset.id;
  steady(() => { root.querySelector('#spanels').innerHTML = PANELS[section](); });
  if (mark) root.querySelector(`${he ? `.he[data-id="${CSS.escape(he)}"] ` : '#spanels '}${mark}`)?.focus({ preventScroll: true });
}
