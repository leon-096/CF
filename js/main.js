/* ============================================================
   Cofus — bootstrap and global behaviors
   ============================================================ */

import { $, el, fmtClock, fmtDuration, dayKey, clamp, storage } from "./util.js";
import { icon } from "./icons.js";
import { state, load, commit } from "./store.js";
import { randomTheme, getTheme } from "./themes.js";
import { audio, SOUND_BY_ID } from "./audio.js";
import * as timer from "./timer.js";
import { aggregate, invalidateStats, displayStreak } from "./stats.js";
import { allSegments } from "./db.js";
import { initViews, bindTimer, renderAll, applyTheme, refreshQuote, setDashboardMode, renderTimerNow } from "./ui/views.js";
import { initPanels, closePanel, currentPanel, openPanel } from "./ui/panels.js";
import { initSettings, openSettings, closeSettings, isSettingsOpen, goToSettingsSection } from "./ui/settings.js";
import { toast, modal, confirmDialog, closeMenu } from "./ui/overlays.js";
import { celebrate, stopConfetti } from "./ui/confetti.js";

let wakeLock = null;
let idleTimer = 0;
let pipWindow = null;

/* ---------- boot ---------- */

async function boot() {
  load();

  // theme randomizer on load
  applyRandomizer();

  initViews();
  initPanels();
  applyDeviceProfile();
  initSettings();
  bindTimer();
  buildSplash();

  timer.init({ onComplete: onTimerComplete });

  // restore soundscapes on the first user gesture (autoplay policy)
  if (state.sounds.active.length) {
    audio.queueResume(state.sounds.active.filter((id) => SOUND_BY_ID.has(id)));
  }

  audio.setMasterVolume(typeof storage.get("masterVolume", 1) === "number" ? storage.get("masterVolume", 1) : 1);

  applyTheme();
  renderAll();
  renderTimerNow(true);

  bindGlobalEvents();
  checkSplash();
  preloadScenes();

  if (state.settings.preventSleep) document.dispatchEvent(new CustomEvent("cofus:wakelock", { detail: true }));

  // refresh streak display when the day rolls over
  setInterval(() => {
    if (document.hidden) return;
    if (state.quotes.nextAt && Date.now() > state.quotes.nextAt) refreshQuote();
  }, 60_000);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      renderAll();
      renderTimerNow(true);
    }
  });
}

function applyRandomizer() {
  const setting = state.settings.themeRandomizer;
  if (!setting || setting === "off") return;
  const category = setting === "category" ? state.settings.themeRandomizerCategory : "All";
  const theme = randomTheme(category);
  state.themes = { home: theme.id, focus: theme.id, ambient: theme.id };
  commit();
}

/* ---------- splash ---------- */

function checkSplash() {
  const splash = $("#splash");
  if (!splash) return;
  if (state.onboarding.splashSeen) {
    splash.hidden = true;
    return;
  }
  splash.hidden = false;
  splash.append(buildSplashCard());
}

function buildSplashCard() {
  const card = el("div", { class: "splash-card" });
  card.append(el("div", { class: "splash-logo", text: "cofus" }));
  card.append(el("h1", { text: "Your dashboard is ready ✨" }));
  card.append(
    el("p", {
      text: "A calm place to focus: a timer that follows you across modes, tasks, soundscapes you can layer, and stats that only live in your browser.",
    })
  );

  const enter = el("button", {
    class: "btn primary",
    type: "button",
    text: "Enter Cofus",
    onclick: () => {
      const splash = $("#splash");
      state.onboarding.splashSeen = true;
      commit({ immediate: true });
      splash.classList.add("out");
      setTimeout(() => {
        splash.hidden = true;
        splash.classList.remove("out");
        splash.innerHTML = "";
      }, 480);
      audio.ensure();
      audio.resumeQueued();
      if (!state.onboarding.tipSeen) {
        state.onboarding.tipSeen = true;
        commit();
        setTimeout(() => {
          toast("Tip: press Space to start. 1 / 2 / 3 switch modes. Everything is free.", {
            iconName: "sparkles",
            timeout: 7000,
          });
        }, 700);
      }
      renderAll();
    },
  });

  card.append(enter);
  card.append(el("div", { class: "splash-hint", text: "No account. No sign-up. Nothing leaves your browser." }));
  return card;
}

function buildSplash() {
  // markup is appended lazily in checkSplash
}

/* ---------- global events ---------- */

function bindGlobalEvents() {
  // audio unlock on first gesture
  const unlock = () => {
    audio.ensure();
    audio.resumeQueued();
    document.removeEventListener("pointerdown", unlock);
    document.removeEventListener("keydown", unlock);
  };
  document.addEventListener("pointerdown", unlock);
  document.addEventListener("keydown", unlock);

  // fullscreen
  $("#fullscreenBtn")?.addEventListener("click", toggleFullscreen);

  // settings deep-link from first run
  window.addEventListener("hashchange", handleHash);

  // pointer idle / clear mode
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerMove, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) document.body.classList.remove("ui-hidden");
    app().classList.remove("ui-hidden");
  });

  // keyboard
  document.addEventListener("keydown", onKeyDown);

  // PiP
  document.addEventListener("cofus:pip", openPip);

  // wake lock
  document.addEventListener("cofus:wakelock", (event) => setWakeLock(!!event.detail));

  // close overlays on outside click already handled by panels/settings

  // keep timers in sync if the system clock jumps or tab wakes
  document.addEventListener("resume", () => renderTimerNow(true));

  // persist on unload
  window.addEventListener("beforeunload", () => {
    timer.persistTimer();
  });

  window.addEventListener("storage", (event) => {
    if (event.key === "cofus_settings" && event.newValue) {
      // another tab changed settings
      try {
        const next = JSON.parse(event.newValue);
        state.settings = { ...state.settings, ...next };
        applyTheme();
        renderAll();
      } catch {
        /* ignore */
      }
    }
  });
}

function app() {
  return $("#app");
}

function handleHash() {
  if (window.location.hash === "#settings") openSettings();
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch {
    toast("Fullscreen is not available in this browser.", { iconName: "fullscreen" });
  }
}

function onPointerMove() {
  const root = app();
  if (!root) return;
  root.classList.remove("ui-hidden");
  clearTimeout(idleTimer);
  if (!state.settings.clearMode) return;
  idleTimer = setTimeout(() => {
    if (isSettingsOpen() || currentPanel() || !$("#modalHost").hidden) return;
    root.classList.add("ui-hidden");
  }, 4000);
}

/* ---------- keyboard ---------- */

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function onKeyDown(event) {
  if (event.key === "Escape") {
    if (!$("#modalHost").hidden) return;
    if (isSettingsOpen()) {
      closeSettings();
      return;
    }
    if (currentPanel()) {
      closePanel();
      return;
    }
    closeMenu();
    return;
  }

  if (isTypingTarget(event.target)) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === ",") {
    event.preventDefault();
    if (isSettingsOpen()) closeSettings();
    else openSettings();
    return;
  }

  const key = event.key.toLowerCase();
  if (key === " ") {
    event.preventDefault();
    timer.toggle();
    renderAll();
  } else if (key === "r") {
    timer.resetCurrent();
    renderAll();
  } else if (key === "s") {
    if (timer.isBreak()) {
      timer.skip();
      renderAll();
    }
  } else if (key === "1") {
    setDashboardMode("focus");
  } else if (key === "2") {
    setDashboardMode("home");
  } else if (key === "3") {
    setDashboardMode("ambient");
  } else if (key === "t") {
    openPanel("tasks");
  } else if (key === "m") {
    openPanel("music");
  } else if (key === "n") {
    openPanel("notepad");
  } else if (key === "f") {
    toggleFullscreen();
  }
}

/* ---------- timer completion ---------- */

async function onTimerComplete({ phase, seconds }) {
  const settings = state.settings;

  if (settings.playSound) {
    audio.playAlarm(settings.alertSound, settings.alertVolume);
  }

  if (settings.celebrate && phase === "focus") {
    celebrate();
    let todayTotal = 0;
    try {
      const data = await aggregate("today", { force: true });
      todayTotal = data.focusSeconds;
    } catch {
      todayTotal = 0;
    }
    toast(`${fmtDuration(seconds)} focused. Today: ${fmtDuration(todayTotal)}`, {
      iconName: "sparkles",
      timeout: 6000,
    });
  } else if (phase !== "focus") {
    toast("Break finished — back to focus.", { iconName: "sun", timeout: 4000 });
  }

  invalidateStats();
  renderAll();
  renderTimerNow(true);
}

/* ---------- picture in picture ---------- */

async function openPip() {
  if (!("documentPictureInPicture" in window)) {
    toast("Picture-in-picture needs Chrome or Edge on desktop.", { iconName: "pip" });
    return;
  }
  if (pipWindow) {
    pipWindow.focus();
    return;
  }

  try {
    pipWindow = await window.documentPictureInPicture.requestWindow({ width: 300, height: 172 });
  } catch {
    toast("Could not open the mini window.", { iconName: "pip" });
    return;
  }

  const doc = pipWindow.document;
  doc.body.innerHTML = "";
  doc.title = "Cofus";

  const style = doc.createElement("style");
  style.textContent = `
    *{box-sizing:border-box}
    body{margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(120% 120% at 20% 10%,#3a1f66,#150a24 60%,#0d0716);color:#fff;font-family:Poppins,system-ui,sans-serif;user-select:none}
    .pip{display:flex;flex-direction:column;align-items:center;gap:2px;width:100%;padding:12px}
    .label{font-size:9px;letter-spacing:.16em;color:rgba(255,255,255,.55);font-weight:600}
    .time{font-size:38px;font-weight:600;letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1.1}
    .task{font-size:10.5px;color:rgba(255,255,255,.66);max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .row{display:flex;gap:6px;margin-top:4px}
    button{width:30px;height:26px;border-radius:7px;border:0;background:rgba(255,255,255,.14);color:#fff;display:grid;place-items:center;cursor:pointer}
    button:hover{background:rgba(255,255,255,.24)}
    svg{width:14px;height:14px}
  `;
  doc.head.append(style);

  const wrap = doc.createElement("div");
  wrap.className = "pip";
  wrap.innerHTML = `
    <div class="label"></div>
    <div class="time">--:--</div>
    <div class="task"></div>
    <div class="row"></div>`;
  doc.body.append(wrap);

  const labelEl = wrap.querySelector(".label");
  const timeEl = wrap.querySelector(".time");
  const taskEl = wrap.querySelector(".task");
  const row = wrap.querySelector(".row");

  const playButton = doc.createElement("button");
  playButton.innerHTML = icon("pause");
  playButton.addEventListener("click", () => {
    timer.toggle();
    updatePip();
    renderAll();
  });
  row.append(playButton);

  const endButton = doc.createElement("button");
  endButton.innerHTML = icon("x");
  endButton.title = "End session";
  endButton.addEventListener("click", () => {
    timer.endSession();
    updatePip();
    renderAll();
  });
  row.append(endButton);

  function updatePip() {
    if (!pipWindow) return;
    const snap = timer.snapshot();
    if (snap.mode === "stopwatch") timeEl.textContent = fmtClock(Math.floor(snap.elapsed));
    else timeEl.textContent = fmtClock(Math.ceil(Math.max(0, snap.remaining)));

    labelEl.textContent = snap.isBreak ? "BREAK" : "FOCUS";
    playButton.innerHTML = icon(snap.running ? "pause" : "play");

    const task = state.settings.showPipTask && state.settings.taskMode ? timer.currentTaskLabel() : "";
    const label = state.settings.focusLabel || "";
    taskEl.textContent = task || label || "Cofus";
  }

  updatePip();
  timer.on("tick", updatePip);

  pipWindow.addEventListener("pagehide", () => {
    pipWindow = null;
  });
}

/* ---------- wake lock ---------- */

async function setWakeLock(enabled) {
  const status = $("#wakeStatus");
  try {
    if (enabled) {
      if (!("wakeLock" in navigator)) {
        if (status) status.textContent = "Status: Not supported in this browser";
        toast("Wake Lock is not supported in this browser.", { iconName: "monitor" });
        return;
      }
      wakeLock = await navigator.wakeLock.request("screen");
      if (status) status.textContent = "Status: Active";
      wakeLock.addEventListener("release", () => {
        if (status) status.textContent = "Status: Inactive";
      });
      document.addEventListener("visibilitychange", reacquireWakeLock);
    } else if (wakeLock) {
      await wakeLock.release();
      wakeLock = null;
      if (status) status.textContent = "Status: Inactive";
    }
  } catch {
    if (status) status.textContent = "Status: Blocked by the browser";
  }
}

async function reacquireWakeLock() {
  if (!document.hidden && state.settings.preventSleep && !wakeLock) {
    try {
      wakeLock = await navigator.wakeLock.request("screen");
    } catch {
      /* ignore */
    }
  }
}


/* Warm the cache for the scenes this user actually has selected, so switching
   to ambient shows the photo at once. Other scenes load when picked. */
/* ---------- device profile ---------- */

/* A modest phone pays for every blurred layer and filter the compositor has to
   run per frame. The surfaces keep their colour, border and shadow; only the
   expensive backdrop work is dropped. */
function applyDeviceProfile() {
  const root = document.documentElement;
  const cores = navigator.hardwareConcurrency || 8;
  const memory = typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : 8;
  if (cores <= 4 || memory <= 4) root.dataset.perf = "low";

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sync = () => {
    root.dataset.motion = motion.matches ? "reduced" : "full";
  };
  sync();
  motion.addEventListener?.("change", sync);
}

function preloadScenes() {
  const seen = new Set();
  for (const mode of ["home", "focus", "ambient"]) {
    const theme = getTheme(state.themes[mode]);
    if (!theme.photo || seen.has(theme.photo)) continue;
    seen.add(theme.photo);
    const img = new Image();
    img.decoding = "async";
    img.src = new URL(theme.photo, document.baseURI).href;
  }
}

/* ---------- go ---------- */

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}

// expose a couple of helpers for debugging in the console
window.cofus = { state, timer, audio, renderAll, stats: { aggregate }, db: { allSegments } };
