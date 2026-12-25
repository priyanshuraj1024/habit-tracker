# Habit tracker

A monthly habit tracker that looks like a printed habit card: write your habits down the side, mark each day's box, and keep your progress in the cloud.

**Live site:** https://priyanshuraj1024.github.io/habit-tracker/

Built with plain HTML, CSS and JavaScript (ES modules, no build step), hosted on GitHub Pages, with [Supabase](https://supabase.com) for sign-in and the database.

## Project layout

```
index.html          the single page
css/styles.css      all styling (theme colours are CSS variables)
js/app.js           start-up, sign-in state, page switching
js/auth.js          sign in / create account / reset password screens
js/store.js         all data: habits, marks, settings, saving to Supabase
js/tracker.js       the card: month tabs, grid, marking boxes, the lock
js/settings.js      the settings page
js/stats.js         stats page: numbers, graphs, year map, badges
js/study.js         study mode page
js/marks.js         the cross / tick / sketch drawings
js/theme.js         turns settings into CSS variables
js/dates.js         date helpers
sw.js               offline support (service worker)
manifest.webmanifest  app name and icons for installing
tools/release.py    stamps a new version on file links before each push
js/config.js        Supabase project URL + anon key
supabase/schema.sql database tables and security rules
```

## How it works

- **Marking:** tap a box = done, tap again = clear. Right-click (Mac) or long-press (phone) = rest day, which doesn't break a streak.
- **Lock:** when locked, only today and the 2 days before can be changed. Turn it on or off in Settings.
- **Habit types:** tick (done / not), count (e.g. 8 glasses) or time (e.g. study 120 min). Count and time habits count as done when the goal is reached; partial days show the amount.
- **Weekly goals:** e.g. gym 4× a week; the summary shows this week's progress.
- **Notes:** the Notes row on the card holds one note per day.
- **Layout:** habits in rows (like the printed card) or habits in columns with dates going down (Settings → Card layout).
- **Habits carry over** to every month. Archive a habit to take it off the card but keep its history.
- **Saving:** changes show instantly and save to Supabase in the background. If you're offline they retry until they get through. You stay signed in on each device until you sign out.
- **Privacy:** every table uses Row Level Security, so each account can only read and write its own rows.

## Setup (one time)

1. Create a Supabase project, open **SQL Editor**, and run `supabase/schema.sql`, then `supabase/002_study_mode.sql`.
2. In **Authentication → URL Configuration**, set the Site URL to `https://priyanshuraj1024.github.io/habit-tracker/` and add the same address under Redirect URLs.
3. Put the project's URL and **anon public** key into `js/config.js`. Never commit the `service_role` key.

Without a URL and key the app runs in demo mode, saving to the browser only.

## Running it locally

```bash
cd habit-tracker
python3 -m http.server 8000
# open http://localhost:8000
```
(ES modules need a local server; opening index.html directly won't work.)

## Roadmap

- [x] Phase 1: sign-in, card, carry-over habits, rest days, past-days lock, study mode button
- [x] Phase 2: themes, colours, page background, lines, box shapes, card frame, marks, fonts (all saved to your account)
- [x] Phase 3: count / timed habits, weekly goals, notes on a day
- [x] Phase 4: stats (per habit and combined), year map, monthly and weekday graphs, quick facts, badges
- [x] Phase 5: study mode (terms, subjects, exam dates and scores, countdowns, modules, study-time log)
- [x] Phase 6: install as an app (works offline), unmarked-today nudge + app icon count, printable card, fonts loaded on demand
