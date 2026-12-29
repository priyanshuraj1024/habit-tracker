// Small date helpers. Days are handled as 'YYYY-MM-DD' strings in local time.

export const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const MONTHS_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAY_LETTERS = ['S','M','T','W','T','F','S'];

export const pad = n => String(n).padStart(2, '0');

/** y = full year, m = 0-11, d = 1-31 */
export const dayStr = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

export const fromDate = dt => dayStr(dt.getFullYear(), dt.getMonth(), dt.getDate());

export const toDate = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Today's date, computed fresh each call so the app is right after midnight. */
export const today = () => fromDate(new Date());

export const addDays = (s, n) => {
  const dt = toDate(s);
  dt.setDate(dt.getDate() + n);
  return fromDate(dt);
};

export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
