# Habit tracker

A monthly habit tracker that looks like a printed habit card: write your habits down the side, mark each day's box, and keep your progress in the cloud.

**Live site:** https://priyanshuraj1024.github.io/habit-tracker/

Built with plain HTML, CSS and JavaScript (ES modules, no build step), hosted on GitHub Pages, with [Supabase](https://supabase.com) for sign-in and the database.

## Project layout

```
index.html          the single page (also restores your colours before the first paint)
css/styles.css      all styling (theme colours are CSS variables)
js/app.js           start-up, sign-in state, page switching, new days, new versions
js/auth.js          sign in / create account / reset password screens
js/supabase.js      the Supabase client and sign-in checks
js/store.js         all data: habits, marks, notes, settings; this device's copy; merging with the cloud
js/outbox.js        every change waits here until the cloud confirms it (survives closing the app)
js/tracker.js       the card: month tabs, grid, marking boxes, the lock, Today strip, printing
js/settings.js      the settings page
js/stats.js         stats page: numbers, graphs, year map, badges
js/study.js         study mode page
js/marks.js         the cross / tick / sketch drawings
js/theme.js         turns settings into CSS variables
js/color.js         contrast maths, so text stays readable on any colours
js/ui.js            pop-ups, bottom sheets, messages, icons
js/dates.js         date helpers
js/vendor/          supabase-js 2.120.0, kept here so nothing depends on another site
js/config.js        Supabase project URL + publishable key
sw.js               offline support (service worker)
manifest.webmanifest  app name and icons for installing
tools/release.py    run before every push: stamps a new version on file links and in sw.js
supabase/           database tables and security rules
```

## How it works

- **Marking:** tap a box (or a habit in the Today strip) = done, tap again = clear. On a keyboard: arrows, Enter, and R for a rest day. Right-click (Mac) or long-press (phone) = rest day, which doesn't break a streak.
- **Lock:** when locked, only today and the 2 days before can be changed. Turn it on or off in Settings.
- **Habit types:** tick (done / not), count (e.g. 8 glasses) or time (e.g. study 120 min). Count and time habits count as done when the goal is reached; partial days show the amount.
- **Weekly goals:** e.g. gym 4× a week; the summary shows this week's progress.
- **Notes:** the Notes row on the card holds one note per day.
- **Layout:** habits in rows (like the printed card) or habits in columns with dates going down (Settings → Grid).
- **Fillings:** 38 ways to fill a box (Settings → Marks): sketches drawn fresh for every box, line patterns, little shapes and symbols. One for all habits or a different one per habit, with pen thickness, pattern size and a colour wash.
- **Months:** twelve ways to show them in the header (Settings → Card → Months): all months, letters, year bar, wheel, side tabs, at the bottom, in the grid, arrows, drop-down, big month, just the month, hidden. On a phone, swiping the header also changes the month.
- **Habits carry over** to every month. Archive a habit to take it off the card but keep its history.
- **Saving:** the card opens at once from this device's copy, then checks the cloud. Changes show instantly and wait in an outbox until Supabase confirms them, so being offline, closing the app or an expired sign-in never loses them. Two devices changing different things both keep their changes. You stay signed in on each device until you sign out.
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
- [x] Polish: instant and offline opening, outbox, phone tab bar and bottom sheets, undo, keyboard use
