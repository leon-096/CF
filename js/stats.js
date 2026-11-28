/* ============================================================
   Cofus — stats aggregation, streaks and focus score
   ============================================================ */

import { state, commit } from "./store.js";
import { allSegments, allTaskEvents, addTaskEvent } from "./db.js";
import { dayKey, startOfDay, addDays, clamp, DAY_LABELS, MONTHS } from "./util.js";

export const RANGES = [
  { key: "today", label: "Today" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "3m", label: "3 Months" },
  { key: "6m", label: "6 Months" },
  { key: "1y", label: "1 Year" },
  { key: "all", label: "All Time" },
];

/* ---------- streaks ---------- */

function yesterdayKey(date = new Date()) {
  return dayKey(addDays(startOfDay(date), -1));
}

/**
 * Called when a focus segment starts. A streak grows at most once per day.
 */
export function touchStreak(now = new Date()) {
  const streaks = state.streaks;
  const today = dayKey(now);
  const last = streaks.lastActive ? dayKey(new Date(streaks.lastActive)) : null;

  if (last === today) {
    if (!streaks.length) {
      streaks.length = 1;
      streaks.start = streaks.start || now.getTime();
    }
    return streaks;
  }

  if (last && last === yesterdayKey(now)) {
    streaks.length = (streaks.length || 0) + 1;
  } else {
    streaks.length = 1;
    streaks.start = now.getTime();
  }
  streaks.lastActive = now.getTime();
  streaks.best = Math.max(streaks.best || 0, streaks.length);
  return streaks;
}

/** Whether the streak is still alive (a day has not been skipped). */
export function streakIsAlive(now = new Date()) {
  const streaks = state.streaks;
  if (!streaks.lastActive) return false;
  const last = dayKey(new Date(streaks.lastActive));
  return last === dayKey(now) || last === yesterdayKey(now);
}

export function displayStreak(now = new Date()) {
  if (!state.settings.showStreaks) return 0;
  if (!streakIsAlive(now)) return 0;
  return state.streaks.length || 0;
}

/* ---------- ranges ---------- */

export function rangeBounds(rangeKey, now = new Date()) {
  const end = new Date(now.getTime());
  const start = startOfDay(now);
  switch (rangeKey) {
    case "today":
      return { start, end };
    case "week": {
      // last 7 days including today
      return { start: addDays(start, -6), end };
    }
    case "month":
      return { start: addDays(start, -29), end };
    case "3m":
      return { start: addDays(start, -89), end };
    case "6m":
      return { start: addDays(start, -179), end };
    case "1y":
      return { start: addDays(start, -364), end };
    case "all":
    default:
      return { start: new Date(0), end };
  }
}

/** Build chart buckets for a range. */
export function buildBuckets(rangeKey, now = new Date()) {
  const { start, end } = rangeBounds(rangeKey, now);
  const buckets = [];

  if (rangeKey === "today") {
    for (let h = 0; h < 24; h += 3) {
      const from = new Date(start);
      from.setHours(h, 0, 0, 0);
      const to = new Date(start);
      to.setHours(h + 3, 0, 0, 0);
      buckets.push({ from, to, label: `${h === 0 ? 12 : h > 12 ? h - 12 : h}${h < 12 ? "am" : "pm"}` });
    }
    return buckets;
  }

  if (rangeKey === "week" || rangeKey === "month") {
    const days = rangeKey === "week" ? 7 : 30;
    for (let i = days - 1; i >= 0; i--) {
      const day = addDays(startOfDay(end), -i);
      buckets.push({
        from: day,
        to: addDays(day, 1),
        label: rangeKey === "week" ? DAY_LABELS[day.getDay()] : String(day.getDate()),
      });
    }
    return buckets;
  }

  if (rangeKey === "3m" || rangeKey === "6m") {
    const weeks = rangeKey === "3m" ? 13 : 26;
    for (let i = weeks - 1; i >= 0; i--) {
      const from = startOfDay(addDays(startOfDay(end), -i * 7 - 6));
      const to = addDays(from, 7);
      const label = i % (rangeKey === "3m" ? 2 : 4) === 0 ? `${from.getDate()}/${from.getMonth() + 1}` : "";
      buckets.push({ from, to, label });
    }
    return buckets;
  }

  // 1y / all -> months
  const months = rangeKey === "1y" ? 12 : 12;
  for (let i = months - 1; i >= 0; i--) {
    const from = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const to = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    buckets.push({ from, to, label: MONTHS[from.getMonth()].slice(0, 3) });
  }
  return buckets;
}

/* ---------- aggregation ---------- */

const cache = new Map();

export function invalidateStats() {
  cache.clear();
}

export function cacheKey(rangeKey) {
  return `${rangeKey}:${dayKey()}`;
}

export function getCached(rangeKey) {
  return cache.get(cacheKey(rangeKey)) || null;
}

export async function aggregate(rangeKey, { force = false } = {}) {
  const key = cacheKey(rangeKey);
  if (!force && cache.has(key)) return cache.get(key);

  const [segments, taskEvents] = await Promise.all([allSegments(), allTaskEvents()]);
  const { start, end } = rangeBounds(rangeKey);
  const from = start.getTime();
  const to = end.getTime();

  const rows = segments.filter((row) => row.ts >= from && row.ts <= to);
  const focusRows = rows.filter((row) => row.type === "focus");
  const breakRows = rows.filter((row) => row.type === "break");

  const result = {
    range: rangeKey,
    updatedAt: Date.now(),
    focusSeconds: focusRows.reduce((sum, row) => sum + (row.duration || 0), 0),
    breakSeconds: breakRows.reduce((sum, row) => sum + (row.duration || 0), 0),
    timers: focusRows.length,
    tasksCompleted: taskEvents.filter((row) => row.ts >= from && row.ts <= to && row.completed).length,
    days: new Set(focusRows.map((row) => dayKey(new Date(row.ts)))).size,
    buckets: buildBuckets(rangeKey).map((bucket) => {
      const bFrom = bucket.from.getTime();
      const bTo = bucket.to.getTime();
      const seconds = focusRows
        .filter((row) => row.ts >= bFrom && row.ts < bTo)
        .reduce((sum, row) => sum + (row.duration || 0), 0);
      return { label: bucket.label, seconds };
    }),
  };
  result.score = focusScore(result);
  result.yesterdayScore = await yesterdayScore(segments);
  cache.set(key, result);
  return result;
}

function focusScore({ focusSeconds, timers }) {
  const timePart = clamp(focusSeconds / (120 * 60), 0, 1);
  const timerPart = clamp(timers / 4, 0, 1);
  return Math.round(100 * (0.65 * timePart + 0.35 * timerPart));
}

async function yesterdayScore(segments) {
  const y = addDays(startOfDay(new Date()), -1);
  const from = y.getTime();
  const to = addDays(y, 1).getTime();
  const rows = segments.filter((row) => row.type === "focus" && row.ts >= from && row.ts < to);
  return focusScore({
    focusSeconds: rows.reduce((sum, row) => sum + (row.duration || 0), 0),
    timers: rows.length,
  });
}

/* ---------- task completion ---------- */

export async function logTaskCompletion(taskId, completed = true) {
  await addTaskEvent({ taskId, completed });
  if (completed) {
    const streaks = state.streaks;
    if (!streaks.lastActive) {
      streaks.lastActive = Date.now();
      streaks.length = streaks.length || 1;
      streaks.start = streaks.start || Date.now();
      streaks.best = Math.max(streaks.best || 0, streaks.length);
    }
    commit();
  }
  invalidateStats();
}
