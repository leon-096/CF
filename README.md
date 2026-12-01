# Cofus

A calm focus dashboard: a timer that follows you across modes, tasks with estimates,
layerable soundscapes, themes, notes and stats. **Everything is free, there is no
account, and nothing leaves your browser.**

Built with plain HTML, CSS and JavaScript — no build step, no dependencies, no server.

## Run it

It is a static site: any static file server works.

```bash
# from this folder, with Python installed
python -m http.server 8000
```

Then open <http://localhost:8000>.

Because everything is loaded as ES modules, opening `index.html` directly from the
file system (`file://`) will not work — use a server, or the hosted copy.

## What's inside

| Area | What you get |
| --- | --- |
| **Modes** | Home (greeting, big clock, date), Focus (the timer) and Ambient (nothing but the timer, on demand) |
| **Timer** | Pomodoro, Countdown, Stopwatch, Animedoro and 52/17; focus / short break / long break tabs; tallies; continuous or manual flow; sounds, confetti and optional notifications |
| **Timer display** | Six styles — Default, Flip clock, Progress bar, Gauge, Dot matrix, Pie — plus clock fonts, 12/24h, seconds, date, display name and greeting |
| **Tasks** | Unlimited tasks, emojis, subtasks, estimates (min), drag to reorder, select a task to drive Task ETA mode |
| **Sounds** | ~20 scapes you can layer (rain, cafés, nature, noise…) and 5 binaural beats, all synthesised live with the Web Audio API; 7 alarms |
| **Music** | Curated playlists that open on YouTube, plus paste your own YouTube / Spotify / SoundCloud / Apple Music link to embed it |
| **Themes** | 96 named themes across 7 categories, separate theme per mode, outdoor themes (forest, countryside, reef, safari, lake, autumn park) switch to a sharp photographic scene in ambient mode, custom background upload, randomizer |
| **Notepad** | Plain-text pad with word/character count and autosave |
| **Stats** | Today / week / month / all-time focus time, timers completed, focus score, streak, per-day chart, task completions, CSV export |
| **Extras** | Clear mode, Prevent sleep (Wake Lock), fullscreen, picture-in-picture mini timer, keyboard shortcuts, export/import backup |

Keyboard: `Space` start/pause · `R` reset · `S` skip break · `1` `2` `3` modes ·
`T` tasks · `M` music · `N` notepad · `F` fullscreen · `,` settings · `Esc` close.

## Your data

Settings, tasks, notes, themes and sounds live in `localStorage` under `cofus_*` keys.
Focus history and task completions live in IndexedDB (`CofusStats`), with a
localStorage fallback if IndexedDB is unavailable. Clearing site data removes
everything, so use **Extras → Export** for a backup first.

## Deploying to GitHub Pages

Push this folder to a repository, then in **Settings → Pages** choose *Deploy from a
branch* → `main` → `/ (root)`. All asset paths are relative, so it works from a
project URL such as `https://user.github.io/CF/`.

Cofus ships a web app manifest (`manifest.webmanifest`) and an offline shell
(`sw.js`), so it can be installed to a phone home screen and opens without a
connection. Both resolve their paths relative to their own location, which is
what makes them work under the `/CF/` subpath.

**Bump the cache for a release.** The service worker names its caches after
`CACHE_VERSION` in `sw.js`. Navigation is network-first, so a deploy is visible
immediately, but installed copies keep serving the previous files until the
version changes:

```bash
python tools/bump-cache.py   # stamps CACHE_VERSION with the current time
```

The new worker installs a fresh cache (fetching with `cache: "reload"`, so no
stale HTTP-cache entries) and deletes every other `cofus-*` cache when it
activates.

## Layout

```
index.html          app shell
styles/             base tokens, layout, timer, panels, theme swatches
js/
  main.js           boot, splash, global keys, PiP, wake lock, clear mode
  store.js          settings + app state and persistence
  timer.js          timestamp-based timer engine
  audio.js          synthesised soundscapes, binaural beats and alarms
  db.js             IndexedDB history (localStorage fallback)
  stats.js          ranges, buckets, focus score, streaks
  themes.js         theme library
  quotes.js         daily quotes
  ui/               views, panels, settings, overlays, confetti
flocus-recon/       original recon notes and screenshots from Flocus (reference only)
```

`flocus-recon/` is source material for the clone and is not used by the app.
