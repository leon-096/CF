/* ============================================================
   Cofus — timer engine
   Timestamp based (not interval based) so it stays accurate
   across reloads, sleeping tabs and throttled background tabs.
   ============================================================ */

import { state, commit } from "./store.js";
import { storage, clamp, dayKey } from "./util.js";
import { addSegment } from "./db.js";
import { touchStreak, invalidateStats } from "./stats.js";

export const TIMER_MODES = [
  { id: "pomodoro", name: "Pomodoro" },
  { id: "countdown", name: "Countdown" },
  { id: "stopwatch", name: "Stopwatch (Count-Up)" },
  { id: "animedoro", name: "Animedoro" },
  { id: "5217", name: "52/17" },
];

export const PHASES = { focus: "FOCUS", short: "SHORT BREAK", long: "LONG BREAK" };

const listeners = new Map();

function emit(event, payload) {
  const set = listeners.get(event);
  if (set) for (const fn of set) fn(payload);
  const all = listeners.get("*");
  if (all) for (const fn of all) fn(event, payload);
}

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event).delete(fn);
}

const timer = {
  mode: "pomodoro",
  phase: "focus",
  running: false,
  endsAt: 0,
  startedAt: 0,
  accumulated: 0,
  remaining: 1500,
  tallies: 0,
  sessionStartedAt: Date.now(),
  lastFocusLogTs: 0,
  lastSave: 0,
  lastNotifiedPhase: null,
};

let completionHandler = null;

/* ---------- durations ---------- */

export function durationFor(phase = timer.phase, mode = timer.mode) {
  const s = state.settings;
  const taskMinutes = taskEtaMinutes();

  if (mode === "countdown") return Math.max(1, s.countdownDuration || 1200);
  if (mode === "stopwatch") return 0;

  if (s.taskMode && phase === "focus" && taskMinutes > 0) {
    return taskMinutes * 60;
  }

  if (mode === "animedoro") {
    return Math.max(1, phase === "focus" ? s.animedoroFocus : s.animedoroBreak);
  }
  if (mode === "5217") {
    return Math.max(1, phase === "focus" ? s.mode5217Focus : s.mode5217Break);
  }

  if (phase === "focus") return Math.max(1, s.pomodoroDuration || 1500);
  if (phase === "short") return Math.max(1, s.shortBreakDuration || 300);
  return Math.max(1, s.longBreakDuration || 600);
}

function taskEtaMinutes() {
  if (!state.ui.selectedTaskId) return 0;
  const task = state.tasks.find((t) => t.id === state.ui.selectedTaskId);
  if (!task) return 0;
  return Number(task.eta) > 0 ? Number(task.eta) : 0;
}

export function tallyTarget() {
  return clamp(Number(state.settings.tallyTarget) || 4, 1, 12);
}

export function isBreak() {
  return timer.phase !== "focus";
}

export function isRunning() {
  return timer.running;
}

/* ---------- snapshot ---------- */

export function snapshot() {
  const duration = durationFor();
  let remaining;
  let elapsed;

  if (timer.mode === "stopwatch") {
    elapsed = timer.accumulated + (timer.running ? (Date.now() - timer.startedAt) / 1000 : 0);
    remaining = elapsed;
  } else {
    remaining = timer.running
      ? Math.max(0, (timer.endsAt - Date.now()) / 1000)
      : timer.remaining;
    elapsed = Math.max(0, duration - remaining);
  }

  const total = duration || Math.max(1, elapsed);
  return {
    mode: timer.mode,
    phase: timer.phase,
    running: timer.running,
    remaining,
    elapsed,
    duration: total,
    progress: clamp(elapsed / total, 0, 1),
    tallies: timer.tallies,
    tallyTarget: tallyTarget(),
    isBreak: isBreak(),
  };
}

/* ---------- persistence ---------- */

export function persistTimer() {
  storage.set("timer", {
    mode: timer.mode,
    phase: timer.phase,
    running: timer.running,
    endsAt: timer.endsAt,
    startedAt: timer.startedAt,
    accumulated: timer.accumulated,
    remaining: timer.remaining,
    tallies: timer.tallies,
    sessionStartedAt: timer.sessionStartedAt,
  });
}

export function saveSoon() {
  const now = Date.now();
  if (now - timer.lastSave > 4000) {
    timer.lastSave = now;
    persistTimer();
  }
}

/* ---------- lifecycle ---------- */

export function init({ onComplete } = {}) {
  completionHandler = onComplete || null;
  const saved = storage.get("timer", null);
  if (saved && typeof saved === "object") {
    timer.mode = TIMER_MODES.some((m) => m.id === saved.mode) ? saved.mode : "pomodoro";
    timer.phase = ["focus", "short", "long"].includes(saved.phase) ? saved.phase : "focus";
    timer.running = !!saved.running;
    timer.endsAt = Number(saved.endsAt) || 0;
    timer.startedAt = Number(saved.startedAt) || 0;
    timer.accumulated = Number(saved.accumulated) || 0;
    timer.remaining = Number(saved.remaining) || durationFor(timer.phase, timer.mode);
    timer.tallies = Number(saved.tallies) || 0;
    timer.sessionStartedAt = Number(saved.sessionStartedAt) || Date.now();
  } else {
    timer.mode = state.settings.timerMode || "pomodoro";
    timer.phase = "focus";
    timer.remaining = durationFor("focus", timer.mode);
    timer.accumulated = 0;
  }

  if (timer.mode === "countdown" || timer.mode === "stopwatch") timer.tallies = 0;
  state.settings.timerMode = timer.mode;

  reconcile();
  syncLoop();

  if (timer.running) {
    // A running timer is resumed; nothing else to do, reconcile may have completed segments.
    persistTimer();
  }
}

export function setMode(mode, { silent = false } = {}) {
  const changed = timer.mode !== mode;
  timer.mode = mode;
  state.settings.timerMode = mode;
  if (changed) {
    timer.phase = "focus";
    timer.running = false;
    timer.accumulated = 0;
    timer.tallies = 0;
    timer.endsAt = 0;
    timer.remaining = durationFor("focus", mode);
  }
  state.settings.timerMode = mode;
  syncLoop();
  persistTimer();
  if (!silent) {
    commit();
    emit("state", snapshot());
  }
}

/** Recompute remaining after a duration-related setting changed. */
export function syncDurations() {
  if (timer.mode === "stopwatch") {
    emit("state", snapshot());
    return;
  }
  if (timer.running) {
    // Keep the running end time; only the displayed total changes.
    emit("state", snapshot());
    return;
  }
  const wasAtFull = Math.abs(timer.remaining - durationFor()) < 1.5;
  if (wasAtFull) {
    timer.remaining = durationFor();
  } else {
    timer.remaining = clamp(timer.remaining, 0, durationFor());
  }
  persistTimer();
  emit("state", snapshot());
}

/* ---------- controls ---------- */

export function start() {
  if (timer.running) return;
  const now = Date.now();

  if (timer.mode === "stopwatch") {
    timer.startedAt = now;
  } else {
    if (timer.remaining <= 0.5) timer.remaining = durationFor();
    timer.endsAt = now + timer.remaining * 1000;
  }

  timer.running = true;
  syncLoop();
  if (timer.phase === "focus") {
    touchStreak(new Date(now));
    timer.sessionStartedAt = timer.sessionStartedAt || now;
  }
  persistTimer();
  commit();
  emit("state", snapshot());
  emit("start", snapshot());
}

export function pause() {
  if (!timer.running) return;
  const snap = snapshot();
  if (timer.mode === "stopwatch") {
    timer.accumulated = snap.elapsed;
    timer.startedAt = 0;
  } else {
    timer.remaining = snap.remaining;
    timer.endsAt = 0;
  }
  timer.running = false;
  syncLoop();
  persistTimer();
  commit();
  emit("state", snapshot());
}

export function toggle() {
  if (timer.running) pause();
  else start();
}

export function skip() {
  if (!isBreak()) return;
  const snap = snapshot();
  if (snap.elapsed > 0.5) {
    logSegment({
      type: "break",
      seconds: snap.elapsed,
      phase: timer.phase,
      ts: Date.now(),
    });
  }
  timer.phase = "focus";
  timer.running = false;
  timer.remaining = durationFor("focus");
  timer.endsAt = 0;
  timer.accumulated = 0;
  syncLoop();
  persistTimer();
  commit();
  emit("state", snapshot());
  emit("phase", snapshot());
}

/** Switch segment manually (FOCUS / SHORT BREAK / LONG BREAK tabs). */
export function setPhase(phase, { autostart = false } = {}) {
  if (!["focus", "short", "long"].includes(phase)) return;
  if (phase === timer.phase) return;
  settleCurrent({ reason: "phase-change" });
  timer.phase = phase;
  timer.running = false;
  timer.remaining = durationFor(phase);
  timer.endsAt = 0;
  timer.accumulated = 0;
  syncLoop();
  persistTimer();
  if (autostart) {
    start();
  } else {
    commit();
    emit("state", snapshot());
    emit("phase", snapshot());
  }
}

/** Reset the visible timer, discarding elapsed time. */
export function resetCurrent() {
  timer.running = false;
  timer.endsAt = 0;
  timer.accumulated = 0;
  timer.remaining = durationFor();
  syncLoop();
  persistTimer();
  commit();
  emit("state", snapshot());
}

/** Reset the cycle: logs any elapsed focus time and starts the cycle over. */
export function resetCycle() {
  settleCurrent({ reason: "reset-cycle" });
  timer.running = false;
  timer.phase = "focus";
  timer.endsAt = 0;
  timer.accumulated = 0;
  timer.tallies = 0;
  timer.remaining = durationFor("focus");
  timer.sessionStartedAt = Date.now();
  syncLoop();
  persistTimer();
  commit();
  emit("state", snapshot());
  emit("phase", snapshot());
}

/** END SESSION — end the current cycle. */
export function endSession() {
  settleCurrent({ reason: "end-session" });
  timer.running = false;
  timer.phase = "focus";
  timer.endsAt = 0;
  timer.accumulated = 0;
  timer.tallies = 0;
  timer.remaining = durationFor("focus");
  timer.sessionStartedAt = Date.now();
  syncLoop();
  persistTimer();
  commit();
  emit("state", snapshot());
  emit("phase", snapshot());
}

/* ---------- internals ---------- */

function logSegment({ type, seconds, phase, ts, mode = timer.mode }) {
  const duration = Math.round(seconds);
  if (duration < 2) return;
  addSegment({
    ts: ts || Date.now(),
    duration,
    type,
    timerMode: mode,
    theme: state.themes[state.ui.dashboardMode],
    taskId: state.ui.selectedTaskId,
  });
  invalidateStats();
}

function settleCurrent({ reason }) {
  const snap = snapshot();
  const elapsed = snap.elapsed;
  if (reason === "end-session" || reason === "reset-cycle") {
    if (snap.phase === "focus" && elapsed > 2) {
      logSegment({ type: "focus", seconds: elapsed, phase: "focus" });
      timer.lastFocusLogTs = Date.now();
      emit("partial", { seconds: elapsed, reason });
    } else if (snap.phase !== "focus" && elapsed > 2) {
      logSegment({ type: "break", seconds: elapsed, phase: snap.phase });
    }
  }
}

function advancePhase(endedAt, { counted }) {
  const settings = state.settings;

  if (timer.mode === "countdown") {
    timer.running = false;
    timer.remaining = durationFor("focus");
    timer.endsAt = 0;
    return;
  }

  if (timer.mode === "stopwatch") {
    timer.running = false;
    timer.accumulated = 0;
    return;
  }

  if (timer.phase === "focus") {
    if (counted) timer.tallies += 1;

    if (timer.mode === "pomodoro") {
      const isLong = timer.tallies >= tallyTarget();
      timer.phase = isLong ? "long" : "short";
    } else if (timer.mode === "animedoro" || timer.mode === "5217") {
      timer.phase = "short";
    } else {
      timer.phase = "short";
    }
  } else {
    timer.phase = "focus";
    if (timer.mode === "pomodoro" && timer.tallies >= tallyTarget()) {
      timer.tallies = 0;
    }
  }

  timer.remaining = durationFor(timer.phase);

  if (settings.continuousTimer) {
    timer.running = true;
    timer.endsAt = endedAt + timer.remaining * 1000;
  } else {
    timer.running = false;
    timer.endsAt = 0;
  }
}

function completeSegment(endedAt, { catchUp = false } = {}) {
  const settings = state.settings;
  const completedPhase = timer.phase;
  const duration = timer.mode === "stopwatch" ? snapshot().elapsed : durationFor(completedPhase);

  if (completedPhase === "focus") {
    logSegment({ type: "focus", seconds: duration, phase: "focus", ts: endedAt });
    timer.lastFocusLogTs = endedAt;
    touchStreak(new Date(endedAt));
  } else {
    logSegment({ type: "break", seconds: duration, phase: completedPhase, ts: endedAt });
  }

  advancePhase(endedAt, { counted: completedPhase === "focus" });

  if (!catchUp) {
    emit("complete", {
      phase: completedPhase,
      mode: timer.mode,
      seconds: duration,
      nextPhase: timer.phase,
      running: timer.running,
    });
    if (completionHandler) completionHandler({ phase: completedPhase, seconds: duration, nextPhase: timer.phase });
  }

  if (settings.showNotification && completedPhase === "focus") {
    notify(`${PHASES[completedPhase]} complete`, timer.phase === "focus" ? "Back to focus." : "Time for a break.");
  }

  syncLoop();
  persistTimer();
  commit();
  emit("state", snapshot());
  emit("phase", snapshot());
}

function notify(title, body) {
  try {
    if (typeof Notification === "undefined") return;
    if (Notification.permission === "granted") {
      new Notification(`Cofus — ${title}`, { body, silent: false });
    }
  } catch {
    /* ignore */
  }
}

/**
 * Catch up on the segment that finished while the app was closed.
 * Only the segment that was actually running is settled — the timer then
 * stops on the next phase instead of replaying cycles nobody sat through.
 */
function reconcile() {
  if (!(timer.running && timer.mode !== "stopwatch" && timer.endsAt > 0)) return;

  const now = Date.now();
  if (now < timer.endsAt) {
    timer.remaining = Math.max(0, (timer.endsAt - now) / 1000);
    return;
  }

  const endedAt = timer.endsAt;
  const overrun = now - endedAt;
  const phase = timer.phase;
  const duration = timer.mode === "stopwatch" ? 0 : durationFor(phase, timer.mode);

  // Claim the segment only when the user clearly watched it to the end
  // (app closed in the last few minutes); a week away counts as nothing.
  if (duration > 0 && overrun < 5 * 60 * 1000) {
    logSegment({ type: phase === "focus" ? "focus" : "break", seconds: duration, phase, ts: endedAt });
    if (phase === "focus") touchStreak(new Date(endedAt));
  }

  if (phase === "focus") {
    timer.tallies += 1;
    if (timer.mode === "pomodoro") {
      timer.phase = timer.tallies >= tallyTarget() ? "long" : "short";
    } else {
      timer.phase = "short";
    }
  } else {
    timer.phase = "focus";
    if (timer.mode === "pomodoro" && timer.tallies >= tallyTarget()) timer.tallies = 0;
  }

  timer.running = false;
  timer.endsAt = 0;
  timer.accumulated = 0;
  timer.remaining = durationFor(timer.phase, timer.mode);
  persistTimer();
}

/* ---------- loop ---------- */

let intervalHandle = 0;

function step() {
  const now = Date.now();

  if (timer.running && timer.mode !== "stopwatch" && timer.endsAt > 0 && now >= timer.endsAt) {
    completeSegment(timer.endsAt, { catchUp: false });
    return;
  }
  if (timer.running) saveSoon();
  emit("tick", snapshot());
}

/* One interval, and only while the timer runs. A paused or idle app should do
   no work at all: the old 60 fps rAF loop plus a 400 ms interval re-rendered a
   static clock thousands of times an hour. 250 ms is enough because every
   progress element animates with a 0.9 s CSS transition, and the timestamp
   based engine keeps accuracy regardless of how late a tick arrives (including
   throttled ticks in a hidden tab). */
function startLoop() {
  if (intervalHandle) return;
  intervalHandle = setInterval(step, 250);
}

function syncLoop() {
  if (timer.running) startLoop();
  else stopLoop();
}

/** Run one engine step right away (used after restoring state or in tests). */
export function tickNow() {
  step();
}

export function stopLoop() {
  if (intervalHandle) clearInterval(intervalHandle);
  intervalHandle = 0;
}

/* ---------- derived helpers for UI ---------- */

export function currentTaskLabel() {
  const task = state.tasks.find((t) => t.id === state.ui.selectedTaskId);
  if (!task) return "";
  return task.emoji ? `${task.emoji} ${task.text}` : task.text;
}

export function focusLabelText() {
  const settings = state.settings;
  if (settings.taskMode && currentTaskLabel()) return currentTaskLabel();
  if (settings.focusLabel) return settings.focusLabel;
  return "What do you want to focus on?";
}

export function sessionSummary() {
  const started = timer.sessionStartedAt || Date.now();
  const sameDay = dayKey(new Date(started)) === dayKey(new Date());
  return { started, sameDay, tallies: timer.tallies, mode: timer.mode, phase: timer.phase };
}
