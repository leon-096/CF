# Flocus app.flocus.com — guest-mode recon notes (2026-11-26)

Explored live via headless Chrome (agent-browser), 1600x900, guest mode.
All details below are observed directly in the running app (DOM, localStorage, IndexedDB, screenshots 01–13).

## Access flow
- app.flocus.com → modal "Your dashboard is ready ✨" → Google button / "Sign up with email" / **"Stay logged out →"** → redirects to /focus.
- Guest mode = nearly full app, minus Plus-gated items. Periodic toast top-right: "Register or log in to save your progress." (dismissable; localStorage key `flocus_registerToast_dismissed`).
- Guest tasks are NOT in localStorage/IndexedDB (server-held for the guest session → why they nag to register). Everything else below is client-side.

## Global layout (shared across all 3 modes)
- Top-left: flocus wordmark logo.
- Top-right: daily quote in quotation marks.
- Bottom-left: 3 icon buttons opening slide-in panels: Tasks, Music (soundscapes), Notepad.
- Bottom-right pill: streak counter (🔥 n) + mode toggle (cloud=Ambient, house=Home, bulb=Focus) + settings gear + fullscreen button.
- Panels slide in next to their icon; invisible full-screen overlay closes panel on outside click (class `.soundscapes-overlay`).
- Settings = right-side drawer (Bootstrap offcanvas) with nav rail: Themes, Clock, Focus Timer, Stats, Quotes, Extras, Rooms (NEW), Share (NEW), Account, Support, What's New + "Upgrade to Plus" button.
- Visual: dark glassy panels, rounded corners, purple accent, gradient default theme "Thermal" (purple/orange), Poppins-like sans.

## 3 dashboard modes (toggled by pill, per-mode themes)
- **Home**: greeting ("Making strides this Thursday, Flocus User?" — template `{"greeting":"Making strides this Thursday, %%%?","showNext":epoch}` in localStorage `greeting`, name from Extras display name) + big 12h clock + quote. Timer NOT shown.
- **Focus** (default /focus): "What do you want to focus on?" prompt (placeholder; label edit appears Plus-gated in guest), mode tabs FOCUS/SHORT BREAK/LONG BREAK + tally dots row (default 4 = pomodoro round count), big timer, controls row: play/pause, reset, PiP (+ skip button during breaks, END SESSION while running).
- **Ambient**: distraction-free; its own theme (default = animated forest scene); running timer shrinks to mini widget top-right (label FOCUS, mm:ss, pause, END SESSION); no quote/greeting.
- Switching modes does not kill a running timer (timer kept counting during Home/Ambient visit).

## Focus timer (Pomodoro default)
- Modes (settings select `#timerMode`): **Pomodoro / Countdown / Stopwatch (Count-Up) / Animedoro / 52/17**.
- Default lengths (minutes): focus 25, short break 5, long break 10, countdown 20.
- Tally indicators: "Timer Tallies — each tally represents one completed focus timer" (style `dots`; fills one dot per completed focus; visible under mode tabs).
- Completion flow (observed with 1-min focus): alert sound + confetti + today's focus total → tally dot fills → auto-advances to SHORT BREAK and auto-STARTS it (default `continuousTimer: true`). During breaks a SKIP button appears (skips to next focus). END SESSION visible while running.
- Reset opens dialog: "Would you like to reset your current timer, or the full cycle?" → **Reset Current Timer** / **Reset Full Cycle** (full cycle also logs elapsed focus seconds as a partial record).
- Streak counter increments when a focus timer starts (🔥 0 → 1).
- Timer keeps running through mode switches; END SESSION = end cycle.
- PiP button opens picture-in-picture (setting "Show task in picture-in-picture").

### Full settings schema (localStorage `flocus_pomodorotimer_settings`)
```json
{
  "mode": "pomodoro",
  "pomodoroDuration": 60, "shortBreakDuration": 300, "longBreakDuration": 600, "countdownDuration": 1200,
  "playSound": true, "alertSound": "sparkle", "alertVolume": 0.75,
  "continuousTimer": true,          // auto-start next segment
  "celebrate": true,                // confetti + focus total
  "pomodoroIndicators": "dots",     // tallies style
  "showNotification": false,        // browser notification on end (beta)
  "showStreaks": true, "showPipTask": true,
  "taskMode": false, "taskBreak": true, "taskProgress": true,
  "taskAutoBreak": false, "taskBreakLength": 600,
  "showProgress": false, "showTaskCount": true, "hideTasks": false,
  "useFlip": false, "flipTimerTheme": "black",
  "timerStyle": "default",          // default | flip | progressbar | gauge | dotmatrix | pie (Plus)
  "showNumericTimer": true
}
```
Settings UI extras: "Use Task ETA Mode timer" (Plus, beta — runs timer from task estimates), Custom Timer Font (Plus → Clock settings), Flip Clock Theme color (Plus).

## Tasks (free tier)
- 3 priority slots; each: drag handle, checkbox, text input (placeholder "Type your priority"), kebab "Task actions" → **Add subtask (Plus) / Duplicate / Delete task**.
- "+ Add Task" button; footer upsell: "Want subtasks, task ETAs, infinite task slots, emojis, and emojis? Check it out →" (Plus: subtasks, ETAs, infinite slots, emojis).
- Task ids are ULIDs (`task-01M8BX5DX3X246JD2DCH1G8SM5`).

## Soundscapes (left panel, "Sounds" tab)
- ~40 sounds; each row = emoji button + volume slider. Categories filter: All / Focus / Interior / Lifestyle / Nature / Niche / Weather.
- Free: ☔️ Rain, 🌊 Ocean, ☕️ Bustling Café, 🛩️ Airplane Cabin, 🙇 Exam Hall. Rest Plus (Commuter Train, Japanese Library, NYC Morning, Light/Heavy Rain, Thunderstorm, Fireplace, Campfire, Office, Wind, White/Pink/Brown Noise, 5 Binaural beats, Street Café, Countryside Morning, Deep Sea, AC, Fan, Summer Night, Central Park, Airport, Underwater, Birds, Waterfall, Rain on Tent, Keyboard, Whales, Kitchen, Bowling Alley, Record Static, Space Rumble, Clock, Cat Purr).
- Layers: multiple sliders can play simultaneously at own volume.

## Music (tabs: Sounds / My Music / Playlist Library)
- "Connect Spotify" prompt bottom-left on first run (Skip for now). My Music: "Load Spotify Player" + Custom Playlists — add playlists from Spotify/YouTube/Apple Music/SoundCloud/Amazon, up to 5 favorites (Plus-gated features).
- Playlist Library (curated): Lofi, Rainy Day Lofi, Paris Café, Flocus Picks, Relaxing Piano, Video Game Music, Jazzhop, Holiday Lofi.

## Notepad
- Panel exists for guests but is Plus-gated (plus-badge, upgrade art). Shows word count / char count in header.

## Stats
- IndexedDB `FlocusStats` (v1), one store, records: `{id: ULID, date: ISO, duration: seconds, type: "pomodoro"}` — one row per completed/partial focus segment. (Observed 305s partial from Reset Full Cycle + 60s completed.)
- Live session object in localStorage `flocus-session`: `{v:1, id, startedAt, lastActivityAt, focusSeconds, breakSeconds, timerCount, completedTimerCount, tasksCompleted, context:{timerMode, dashboardMode, theme, music, sounds[]}}`.
- Stats page tabs: Today / Week / Month / 3 Months / 6 Months / 1 Year / All Time. Cards: Current Streak (n days + "Longest: x days"), Focus Time, Focus Score (0–100, "Yesterday: 88"), Tasks Completed, Timers, Break Time.
- Streaks localStorage: `{"streakLength":1,"streakStart":epoch,"nextCheck":epoch,"cloud":false}`. Day rollover nextCheck = next midnight.

## Themes
- Per-mode theme picker: tabs Home / Focus / Ambient + "Apply to all modes". Current default: Thermal (preview card shows 12:30 clock).
- Custom Background (Plus): image upload JPG/PNG/WEBP/HEIC max 5MB min 800px; Video Backgrounds — favorite up to 5 YouTube videos, apply from library.
- Theme Library categories: All / Custom / Gradients & Colors (24) / Abstract (12) / Scenic (24) / Nature (7) / Urban (7) / Interior (15) / Animated (7) ≈ 110 themes. Free examples: Thermal, Aura Twilight, Peach Aura Heart(plus?)… most are Plus-badged; theme randomizer in Extras.

## Quotes
- Daily quote top-right; localStorage `currentQuote`/`currentFocusQuote`: `{content, accent, author, tags}`; `showNextQuote` = next midnight rotation.
- Categories: All / Motivational / Inspirational / Self Care / Gratitude. Toggles: "Show quotes in Focus Mode", "Show quotes in Home".
- Example: "Turn obstacles into opportunities" (Motivational), "Loving yourself is healing the world" (Self Care).

## Extras (settings)
- Dashboard Display Name (greeting name).
- Performance & display: Disable animated themes (perf), Clear mode (hide UI when mouse not over window), Prevent sleep (Wake Lock; "Status: Inactive").
- Default Settings Shortcut (which tab opens with settings; default "Recently opened").
- Theme Randomizer (off / all / per-category + "Randomize now").

## Rooms (NEW, Plus-hosted beta)
- "Focus together": host names a room, shares link; joining free. Shared: timer, theme+clock style, sounds/music/quotes. Private: tasks, notes, stats, name/account. Host controls timer (start/pause/skip), everyone follows.

## Share (NEW, Plus to create)
- "Share your setup": link carries theme, timer, clock, sounds, music, quotes — never notes/tasks/stats/uploads. Include-toggles per item.

## Account / monetization
- Free: core timer, 3 task slots, 5 sounds, 3 modes, Thermal-ish free themes, daily quotes.
- Plus ($99 lifetime promo at the time): ~all themes, all sounds, music playlists, notepad, task extras, timer styles/fonts, custom backgrounds, share links, rooms hosting, Task ETA mode.
- Analytics: Mixpanel + TikTok pixel + GA; `APP_VERSION 2.5`. Stack hints: React, Bootstrap (offcanvas/nav-pills/form-control), ULIDs.

## Open questions for the PRD
- Focus label input ("What do you want to focus on?") did not accept guest input — likely Plus-gated; confirm desired behavior for our clone (we'll make it free).
- Clock settings (fonts/greeting controls) exist behind Plus — extract design intent only.
- Animedoro/52/17 mode details not inspectable without switching mode + full run; known from product copy: Animedoro = 40min focus/10min break anime-watching variant; 52/17 = 52 min focus / 17 min break.
