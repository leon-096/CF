/* ============================================================
   Cofus — application store (settings, tasks, themes, panels)
   ============================================================ */

import { storage, uid, clamp, debounce } from "./util.js";
import { DEFAULT_THEME_ID } from "./themes.js";

export const DEFAULT_SETTINGS = {
  /* dashboard + timer */
  dashboardMode: "focus",
  timerMode: "pomodoro",
  pomodoroDuration: 1500,
  shortBreakDuration: 300,
  longBreakDuration: 600,
  countdownDuration: 1200,
  animedoroFocus: 2400,
  animedoroBreak: 600,
  mode5217Focus: 3120,
  mode5217Break: 1020,
  tallyTarget: 4,
  tallyStyle: "dots",
  focusLabel: "",

  /* alert + flow */
  playSound: true,
  alertSound: "sparkle",
  alertVolume: 0.75,
  continuousTimer: true,
  celebrate: true,
  showNotification: false,
  showStreaks: true,
  showPipTask: true,

  /* timer display */
  timerStyle: "default",
  showNumericTimer: true,
  timerFont: "Poppins",
  flipTimerTheme: "black",
  showProgress: false,

  /* tasks */
  taskMode: false,
  taskBreak: true,
  taskProgress: true,
  taskAutoBreak: false,
  taskBreakLength: 600,
  showTaskCount: true,
  hideTasks: false,

  /* clock + greeting */
  clockFormat: "12",
  showClockSeconds: false,
  showClockDate: true,
  clockFont: "Poppins",
  displayName: "",
  showGreeting: true,

  /* quotes */
  quoteCategory: "All",
  showQuoteFocus: true,
  showQuoteHome: true,

  /* extras */
  disableAnimations: false,
  clearMode: false,
  preventSleep: false,
  settingsShortcut: "recent",
  themeRandomizer: "off",
  themeRandomizerCategory: "All",
};

const emptyTask = () => ({
  id: uid("task"),
  text: "",
  emoji: "",
  eta: 0,
  done: false,
  subtasks: [],
  createdAt: Date.now(),
});

function defaultTasks() {
  return [emptyTask(), emptyTask(), emptyTask()];
}

function defaultState() {
  return {
    settings: { ...DEFAULT_SETTINGS },
    ui: {
      dashboardMode: "focus",
      panel: null,
      settingsOpen: false,
      settingsTab: "themes",
      lastSettingsTab: "themes",
      themeModeTab: "focus",
      themeCategory: "All",
      themeArchiveCategory: "All",
      soundCategory: "All",
      musicTab: "library",
      statsRange: "today",
      selectedTaskId: null,
      minimized: false,
    },
    tasks: defaultTasks(),
    themes: { home: DEFAULT_THEME_ID, focus: DEFAULT_THEME_ID, ambient: DEFAULT_THEME_ID },
    customTheme: null, // { dataUrl, name }
    sounds: { volumes: {}, active: [] },
    music: { custom: [], active: null },
    note: "",
    quotes: { home: null, focus: null, nextAt: 0 },
    streaks: { length: 0, start: 0, lastActive: 0, best: 0 },
    onboarding: { splashSeen: false, tipSeen: false },
    timer: null,
  };
}

export const state = defaultState();

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch (err) {
      console.error("[cofus] render error", err);
    }
  }
}

const persistSoon = debounce(() => persist(), 160);

export function persist() {
  storage.set("settings", state.settings);
  storage.set("ui", {
    dashboardMode: state.ui.dashboardMode,
    lastSettingsTab: state.ui.lastSettingsTab,
    themeModeTab: state.ui.themeModeTab,
    themeCategory: state.ui.themeCategory,
    soundCategory: state.ui.soundCategory,
    musicTab: state.ui.musicTab,
    statsRange: state.ui.statsRange,
  });
  storage.set("tasks", state.tasks);
  storage.set("themes", state.themes);
  storage.set("customTheme", state.customTheme);
  storage.set("sounds", state.sounds);
  storage.set("music", state.music);
  storage.set("note", state.note);
  storage.set("quotes", state.quotes);
  storage.set("streaks", state.streaks);
  storage.set("onboarding", state.onboarding);
}

/** Notify subscribers and (debounced) persist. */
export function commit({ immediate = false } = {}) {
  if (immediate) persistSoon.flush();
  else persistSoon();
  notify();
}

/** Change one setting, re-render and persist. */
export function setSetting(key, value, opts) {
  state.settings[key] = value;
  commit(opts);
}

export function toggleSetting(key, opts) {
  setSetting(key, !state.settings[key], opts);
}

export function load() {
  const savedSettings = storage.get("settings", {});
  state.settings = { ...DEFAULT_SETTINGS, ...(savedSettings || {}) };

  const savedUi = storage.get("ui", {});
  if (savedUi && typeof savedUi === "object") Object.assign(state.ui, savedUi);

  const tasks = storage.get("tasks", null);
  state.tasks = Array.isArray(tasks) && tasks.length ? tasks.map(normalizeTask) : defaultTasks();

  const themes = storage.get("themes", null);
  if (themes && typeof themes === "object") {
    state.themes = {
      home: themes.home || DEFAULT_THEME_ID,
      focus: themes.focus || DEFAULT_THEME_ID,
      ambient: themes.ambient || DEFAULT_THEME_ID,
    };
  }

  state.customTheme = storage.get("customTheme", null) || null;

  const sounds = storage.get("sounds", null);
  if (sounds && typeof sounds === "object") {
    state.sounds = {
      volumes: sounds.volumes && typeof sounds.volumes === "object" ? sounds.volumes : {},
      active: Array.isArray(sounds.active) ? sounds.active : [],
    };
  }

  const music = storage.get("music", null);
  if (music && typeof music === "object") {
    state.music = {
      custom: Array.isArray(music.custom) ? music.custom : [],
      active: music.active || null,
    };
  }

  state.note = typeof storage.get("note", "") === "string" ? storage.get("note", "") : "";

  const quotes = storage.get("quotes", null);
  if (quotes && typeof quotes === "object") state.quotes = { ...state.quotes, ...quotes };

  const streaks = storage.get("streaks", null);
  if (streaks && typeof streaks === "object") state.streaks = { ...state.streaks, ...streaks };

  const onboarding = storage.get("onboarding", null);
  if (onboarding && typeof onboarding === "object") {
    state.onboarding = { ...state.onboarding, ...onboarding };
  }

  state.ui.dashboardMode = state.settings.dashboardMode || state.ui.dashboardMode || "focus";
  return state;
}

function normalizeTask(task) {
  return {
    id: task.id || uid("task"),
    text: typeof task.text === "string" ? task.text : "",
    emoji: typeof task.emoji === "string" ? task.emoji : "",
    eta: Number(task.eta) || 0,
    done: !!task.done,
    createdAt: task.createdAt || Date.now(),
    subtasks: Array.isArray(task.subtasks)
      ? task.subtasks.map((sub) => ({
          id: sub.id || uid("sub"),
          text: typeof sub.text === "string" ? sub.text : "",
          done: !!sub.done,
        }))
      : [],
  };
}

/* ---------- tasks ---------- */

export function addTask({ focus = false } = {}) {
  const task = emptyTask();
  state.tasks.push(task);
  if (focus) state.ui.selectedTaskId = task.id;
  commit({ immediate: true });
  return task;
}

export function removeTask(id) {
  state.tasks = state.tasks.filter((task) => task.id !== id);
  if (state.ui.selectedTaskId === id) state.ui.selectedTaskId = null;
  commit({ immediate: true });
}

export function duplicateTask(id) {
  const index = state.tasks.findIndex((task) => task.id === id);
  if (index < 0) return null;
  const source = state.tasks[index];
  const copy = {
    ...source,
    id: uid("task"),
    done: false,
    createdAt: Date.now(),
    text: source.text,
    subtasks: source.subtasks.map((sub) => ({ ...sub, id: uid("sub"), done: false })),
  };
  state.tasks.splice(index + 1, 0, copy);
  commit({ immediate: true });
  return copy;
}

export function moveTask(fromIndex, toIndex) {
  if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= state.tasks.length) return;
  const [task] = state.tasks.splice(fromIndex, 1);
  const target = clamp(toIndex, 0, state.tasks.length);
  state.tasks.splice(target, 0, task);
  commit({ immediate: true });
}

export function selectedTask() {
  if (!state.ui.selectedTaskId) return null;
  return state.tasks.find((task) => task.id === state.ui.selectedTaskId) || null;
}

export function taskCounts() {
  const total = state.tasks.filter((task) => task.text.trim() || task.subtasks.length).length;
  const done = state.tasks.filter((task) => task.done && (task.text.trim() || task.subtasks.length)).length;
  return { total, done };
}

/* ---------- themes ---------- */

export function currentTheme(mode = state.ui.dashboardMode) {
  return state.themes[mode] || DEFAULT_THEME_ID;
}
