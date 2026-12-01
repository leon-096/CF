/* ============================================================
   Cofus — dashboard views, theme application, timer rendering
   ============================================================ */

import { $, el, fmtClock, fmtTimeOfDay, fmtDuration, pad2, dayKey, MONTHS, greetingFor, clamp } from "../util.js";
import { icon } from "../icons.js";
import { state, commit, setSetting } from "../store.js";
import { getTheme, themeVars, toneVeil } from "../themes.js";
import { SOUND_BY_ID } from "../audio.js";
import * as timer from "../timer.js";
import { displayStreak } from "../stats.js";
import { quoteForToday, quotePool, msUntilNextMidnight } from "../quotes.js";
import { promptDialog } from "./overlays.js";

const refs = {};
let currentStyle = null;
let lastTimerText = "";
let lastFrame = 0;
let clockHandle = 0;

/* ---------- init ---------- */

export function initViews() {
  refs.app = $("#app");
  refs.themeLayer = $("#themeLayer");
  refs.brand = $("#brand");
  refs.quoteHome = $("#quoteHome");
  refs.viewHome = $("#viewHome");
  refs.viewFocus = $("#viewFocus");
  refs.viewAmbient = $("#viewAmbient");
  refs.homeGreeting = $("#homeGreeting");
  refs.homeClock = $("#homeClock");
  refs.homeDate = $("#homeDate");
  refs.focusLabelBtn = $("#focusLabelBtn");
  refs.focusLabelText = $("#focusLabelText");
  refs.focusLabelIcon = $("#focusLabelIcon");
  refs.modeTabs = $("#modeTabs");
  refs.tallies = $("#tallies");
  refs.timerSlot = $("#timerSlot");
  refs.controls = $("#controls");
  refs.endSession = $("#endSession");
  refs.miniTimer = $("#miniTimer");
  refs.miniLabel = $("#miniLabel");
  refs.miniTime = $("#miniTime");
  refs.miniPlay = $("#miniPlay");
  refs.miniEnd = $("#miniEnd");
  refs.dock = $("#dock");
  refs.rail = $("#rail");
  refs.streakBtn = $("#streakBtn");
  refs.streakCount = $("#streakCount");
  refs.settingsBtn = $("#openSettings");
  refs.fullscreenBtn = $("#fullscreenBtn");

  // the mesh gradient is painted by a sibling surface, created once
  if (refs.themeLayer && !refs.themeLayer.querySelector(".theme-surface")) {
    refs.themeLayer.append(el("div", { class: "theme-surface" }));
  }

  refs.focusLabelIcon.innerHTML = icon("note");
  refs.settingsBtn.innerHTML = icon("gear");
  refs.fullscreenBtn.innerHTML = icon("fullscreen");
  refs.miniEnd.textContent = "END SESSION";

  const railIcons = { tasks: "tasks", music: "music", notepad: "note" };
  for (const button of refs.rail.querySelectorAll("[data-panel]")) {
    button.innerHTML = icon(railIcons[button.dataset.panel] || "sparkles");
  }

  const modeIcons = { ambient: "cloud", home: "home", focus: "bulb" };
  for (const button of document.querySelectorAll(".mode-btn[data-mode]")) {
    button.innerHTML = icon(modeIcons[button.dataset.mode] || "bulb");
  }
  refs.modeButtons = Array.from(document.querySelectorAll(".mode-btn[data-mode]"));

  // events
  refs.brand.addEventListener("click", () => setDashboardMode("focus"));
  refs.focusLabelBtn.addEventListener("click", editFocusLabel);
  refs.modeTabs.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-phase]");
    if (!button || button.disabled) return;
    timer.setPhase(button.dataset.phase);
    renderAll();
  });
  refs.controls.addEventListener("click", onControlClick);
  refs.endSession.addEventListener("click", () => {
    timer.endSession();
    renderAll();
  });
  refs.miniPlay.addEventListener("click", () => {
    timer.toggle();
    renderAll();
  });
  refs.miniEnd.addEventListener("click", () => {
    timer.endSession();
    renderAll();
  });
  refs.modeButtons.forEach((button) => {
    button.addEventListener("click", () => setDashboardMode(button.dataset.mode));
  });

  startClock();
}

/* ---------- theme ---------- */

export function applyTheme() {
  const mode = state.ui.dashboardMode;
  const themeId = state.themes[mode] || "thermal";
  const layer = refs.themeLayer;
  if (!layer) return;

  const useCustom = themeId === "custom" && state.customTheme && state.customTheme.dataUrl;
  const theme = useCustom ? null : getTheme(themeId);

  // Ambient mode shows the real scene when a theme ships one, so nature themes
  // are sharp instead of a soft wash.
  const scene = !useCustom && mode === "ambient" && theme.photo ? theme.photo : null;

  if (useCustom) {
    layer.setAttribute("data-variant", "mesh");
    layer.setAttribute("data-animate", "false");
    layer.style.cssText = themeVars(getTheme("thermal"));
    layer.style.setProperty("--theme-image", `url("${state.customTheme.dataUrl}")`);
  } else {
    layer.style.cssText = themeVars(theme);
    layer.style.removeProperty("--theme-image");
    layer.setAttribute("data-variant", theme.variant);
    layer.setAttribute("data-animate", theme.animate ? "true" : "false");
    if (scene) {
      // Custom properties resolve relative URLs against the stylesheet that
      // consumes them, so hand over an absolute one. Framing (desktop focus and
      // the phone crop) lives in CSS via --t-photo / --t-photo-phone.
      layer.style.setProperty("--theme-image", `url("${new URL(scene, document.baseURI).href}")`);
    }
  }
  layer.setAttribute("data-photo", scene ? "true" : "false");
  // Pale themes get a dark veil (sized by their own brightness) so white copy
  // keeps its contrast on both phone and laptop. Ambient mode has no copy over
  // the backdrop, so it only takes half of it — otherwise a bright theme turns
  // into a black rectangle there.
  const veil = useCustom || scene ? 0 : toneVeil(theme);
  const tone = veil > 0.01 ? "light" : "base";
  layer.setAttribute("data-tone", tone);
  // the shell needs the same flag: it decides whether the wordmark gets its
  // backing, which no selector on the layer alone can reach
  refs.app.dataset.tone = tone;
  if (veil > 0.01 && mode === "ambient") {
    layer.style.setProperty("--t-tone-alpha", (veil * 0.5).toFixed(3));
  }

  refs.app.dataset.animated = state.settings.disableAnimations ? "false" : "true";
  refs.app.dataset.theme = useCustom ? "custom" : theme.id;

  const font = state.settings.timerFont || "Poppins";
  document.documentElement.style.setProperty("--timer-font", fontCss(font));
  const clockFont = state.settings.clockFont || "Poppins";
  document.documentElement.style.setProperty("--font-clock", fontCss(clockFont));
}

function fontCss(name) {
  const map = {
    Poppins: `"Poppins", system-ui, sans-serif`,
    "Space Grotesk": `"Space Grotesk", system-ui, sans-serif`,
    "JetBrains Mono": `"JetBrains Mono", ui-monospace, monospace`,
    Playfair: `"Playfair Display", Georgia, serif`,
    Inter: `"Inter", system-ui, sans-serif`,
    System: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
  };
  return map[name] || map.Poppins;
}

/* ---------- mode switching ---------- */

export function setDashboardMode(mode, { silent = false } = {}) {
  if (!["home", "focus", "ambient"].includes(mode)) return;
  state.ui.dashboardMode = mode;
  state.settings.dashboardMode = mode;
  applyTheme();
  renderAll();
  if (!silent) commit();
}

/* ---------- quotes ---------- */

export function ensureQuotes() {
  const now = Date.now();
  const settings = state.settings;
  const q = state.quotes;

  if (!q.nextAt || q.nextAt < now) {
    q.home = quoteForToday(settings.quoteCategory, 0);
    q.focus = quoteForToday(settings.quoteCategory, 3);
    q.nextAt = now + msUntilNextMidnight();
    commit();
  }
  return q;
}

export function refreshQuote() {
  state.quotes.nextAt = 0;
  ensureQuotes();
  renderAll();
}

function quoteFor(surface) {
  const quotes = ensureQuotes();
  const settings = state.settings;
  if (surface === "focus" && !settings.showQuoteFocus) return null;
  if (surface === "home" && !settings.showQuoteHome) return null;
  const quote = surface === "focus" ? quotes.focus : quotes.home;
  if (!quote) return null;
  const pool = quotePool(settings.quoteCategory);
  const valid = pool.some((item) => item.content === quote.content);
  if (!valid) {
    return quoteForToday(settings.quoteCategory, surface === "focus" ? 3 : 0);
  }
  return quote;
}

export function renderQuote() {
  const mode = state.ui.dashboardMode;
  const quote = mode === "home" ? quoteFor("home") : quoteFor("focus");
  if (!quote || mode === "ambient") {
    refs.quoteHome.hidden = true;
    return;
  }
  refs.quoteHome.hidden = false;
  refs.quoteHome.textContent = `“${quote.content}”`;
}

/* ---------- render all ---------- */

export function renderAll() {
  const mode = state.ui.dashboardMode;
  refs.app.dataset.view = mode;

  refs.viewHome.hidden = mode !== "home";
  refs.viewFocus.hidden = mode !== "focus";
  refs.viewAmbient.hidden = mode !== "ambient";

  refs.modeButtons.forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.mode === mode ? "true" : "false");
  });

  refs.streakCount.textContent = String(displayStreak());
  refs.streakBtn.hidden = !state.settings.showStreaks;

  renderQuote();
  renderFocusLabel();
  renderModeTabs();
  renderTallies();
  renderControls();
  renderMini();
  if (mode === "home") renderHome();
  applyTheme();
  forceTimerMount();
}

function renderHome() {
  const settings = state.settings;
  const name = settings.displayName && settings.displayName.trim() ? settings.displayName.trim() : "Cofus User";
  refs.homeGreeting.textContent = settings.showGreeting ? greetingFor(name) : "";
  refs.homeGreeting.hidden = !settings.showGreeting;

  const now = new Date();
  refs.homeClock.textContent = fmtTimeOfDay(now, {
    h24: settings.clockFormat === "24",
    seconds: settings.showClockSeconds,
  });
  refs.homeDate.hidden = !settings.showClockDate;
  refs.homeDate.textContent = `${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][now.getDay()]}, ${
    MONTHS[now.getMonth()]
  } ${now.getDate()}`;
}

/* ---------- focus label ---------- */

function renderFocusLabel() {
  const settings = state.settings;
  const task = state.tasks.find((item) => item.id === state.ui.selectedTaskId);
  let text = "What do you want to focus on?";
  let empty = true;

  if (settings.taskMode && task && (task.text || task.emoji)) {
    text = `${task.emoji ? task.emoji + " " : ""}${task.text || "Untitled task"}`;
    empty = false;
  } else if (settings.focusLabel && settings.focusLabel.trim()) {
    text = settings.focusLabel.trim();
    empty = false;
  }

  refs.focusLabelText.textContent = text;
  refs.focusLabelBtn.classList.toggle("is-empty", empty);
  refs.focusLabelBtn.title = "Click to change what you're focusing on";
}

async function editFocusLabel() {
  if (state.settings.taskMode && state.ui.selectedTaskId) {
    const task = state.tasks.find((item) => item.id === state.ui.selectedTaskId);
    if (task) {
      const value = await promptDialog({
        title: "Focusing on",
        message: "Task ETA mode is on. Edit the task name in the Tasks panel, or switch it off in Focus Timer settings.",
        label: "Task name",
        value: task.text,
        placeholder: "Type your priority",
        confirmLabel: "Save",
      });
      if (value != null) {
        task.text = value;
        commit({ immediate: true });
        renderAll();
      }
      return;
    }
  }

  const value = await promptDialog({
    title: "What do you want to focus on?",
    label: "Focus label",
    value: state.settings.focusLabel || "",
    placeholder: "e.g. Finish the physics chapter",
    confirmLabel: "Save",
    maxLength: 90,
  });
  if (value == null) return;
  setSetting("focusLabel", value, { immediate: true });
  renderAll();
}

/* ---------- mode tabs ---------- */

function renderModeTabs() {
  const snap = timer.snapshot();
  const simple = snap.mode === "countdown" || snap.mode === "stopwatch";
  const phases = simple ? ["focus"] : ["focus", "short", "long"];
  const labels = { focus: "FOCUS", short: "SHORT BREAK", long: "LONG BREAK" };

  refs.modeTabs.innerHTML = "";
  for (const phase of phases) {
    const button = el("button", {
      type: "button",
      role: "tab",
      text: labels[phase],
      "aria-selected": snap.phase === phase ? "true" : "false",
      "data-phase": phase,
    });
    refs.modeTabs.append(button);
  }
  refs.modeTabs.hidden = false;
}

/* ---------- tallies ---------- */

function renderTallies() {
  const snap = timer.snapshot();
  const settings = state.settings;
  const show = snap.mode === "pomodoro" || snap.mode === "animedoro" || snap.mode === "5217";
  refs.tallies.hidden = !show;
  if (!show) return;

  const target = snap.tallyTarget;
  const style = settings.tallyStyle || "dots";
  refs.tallies.dataset.style = style;
  refs.tallies.innerHTML = "";

  if (style === "numbers") {
    refs.tallies.append(el("span", { text: `${snap.tallies} / ${target}` }));
    return;
  }

  for (let i = 0; i < target; i++) {
    refs.tallies.append(el("span", { class: `tally ${i < snap.tallies ? "done" : ""}`.trim() }));
  }
}

/* ---------- controls ---------- */

function renderControls() {
  const snap = timer.snapshot();
  refs.controls.innerHTML = "";
  refs.controls.append(
    el("button", {
      class: `icon-btn ${snap.running ? "" : "primary"}`.trim(),
      type: "button",
      "data-act": "toggle",
      "aria-label": snap.running ? "Pause timer" : "Start timer",
      title: snap.running ? "Pause (Space)" : "Start (Space)",
      html: icon(snap.running ? "pause" : "play"),
    })
  );

  if (snap.isBreak && snap.running) {
    refs.controls.append(
      el("button", {
        class: "icon-btn",
        type: "button",
        "data-act": "skip",
        "aria-label": "Skip break",
        title: "Skip break (S)",
        html: icon("skip"),
      })
    );
  }

  refs.controls.append(
    el("button", {
      class: "icon-btn",
      type: "button",
      "data-act": "reset",
      "aria-label": "Reset timer",
      title: "Reset (R)",
      html: icon("reset"),
    })
  );

  refs.controls.append(
    el("button", {
      class: "icon-btn",
      type: "button",
      "data-act": "pip",
      "aria-label": "Picture in picture",
      title: "Picture-in-picture",
      html: icon("pip"),
    })
  );

  const showEnd = snap.running || snap.elapsed > 0.5;
  refs.endSession.hidden = !showEnd;
}

function onControlClick(event) {
  const button = event.target.closest("[data-act]");
  if (!button) return;
  const action = button.dataset.act;

  if (action === "toggle") {
    timer.toggle();
  } else if (action === "reset") {
    openResetDialog();
    return;
  } else if (action === "skip") {
    timer.skip();
  } else if (action === "pip") {
    document.dispatchEvent(new CustomEvent("cofus:pip"));
  }
  renderAll();
}

export function openResetDialog() {
  const snap = timer.snapshot();
  const elapsed = snap.elapsed;
  const detail =
    elapsed > 2 && snap.phase === "focus"
      ? `Full cycle reset also logs the ${fmtDuration(elapsed)} you have focused so far.`
      : "Choose how much of the cycle you want to clear.";

  import("./overlays.js").then(({ modal }) => {
    modal({
      title: "Reset Timer",
      body: `Would you like to reset your current timer, or the full cycle? <br><span style="opacity:.6;font-size:11.5px">${detail}</span>`,
      actions: [
        {
          label: "Reset Current Timer",
          variant: "primary",
          onClick: () => {
            timer.resetCurrent();
            renderAll();
          },
        },
        {
          label: "Reset Full Cycle",
          variant: "danger",
          onClick: () => {
            timer.resetCycle();
            renderAll();
          },
        },
      ],
    });
  });
}

/* ---------- mini timer ---------- */

/* The timer renders at 5 Hz, so anything here that is not already different
   from the previous frame is wasted work: writing .hidden re-invalidates style,
   and innerHTML re-parses the icon's SVG. */
let miniIconState = "";

function renderMini() {
  const snap = timer.snapshot();
  const mode = state.ui.dashboardMode;
  const show = mode === "ambient" && (snap.running || snap.elapsed > 0.5);
  if (refs.miniTimer.hidden !== !show) refs.miniTimer.hidden = !show;
  if (!show) return;

  const label = snap.isBreak ? "BREAK" : "FOCUS";
  if (refs.miniLabel.textContent !== label) refs.miniLabel.textContent = label;

  const iconState = snap.running ? "pause" : "play";
  if (miniIconState !== iconState) {
    miniIconState = iconState;
    refs.miniPlay.innerHTML = icon(iconState);
    refs.miniPlay.setAttribute("aria-label", snap.running ? "Pause timer" : "Start timer");
  }

  const time = timerText(snap);
  if (refs.miniTime.textContent !== time) refs.miniTime.textContent = time;
}

/* ---------- timer rendering ---------- */

function timerText(snap) {
  if (snap.mode === "stopwatch") return fmtClock(Math.floor(snap.elapsed));
  return fmtClock(Math.ceil(Math.max(0, snap.remaining) - 0.0001));
}

export function forceTimerMount() {
  currentStyle = null;
  renderTimerNow(true);
}

function timeString(snap) {
  return timerText(snap);
}

export function renderTimerNow(force = false) {
  const snap = timer.snapshot();
  const style = state.settings.timerStyle || "default";
  const label = timeString(snap);

  if (force || style !== currentStyle) {
    currentStyle = style;
    mountTimer(style, snap, label);
    // leave this empty so the first update paints the time into the fresh markup
    lastTimerText = "";
  }

  updateTimer(style, snap, label);

  // tab title (only when it actually changes)
  const title = snap.running ? `${label} · ${snap.isBreak ? "Break" : "Focus"} — Cofus` : "Cofus";
  if (document.title !== title) document.title = title;

  renderMini();
  const endHidden = !(snap.running || snap.elapsed > 0.5);
  if (refs.endSession.hidden !== endHidden) refs.endSession.hidden = endHidden;
}

/* --- default --- */

const DIGIT_BITS = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};

function digitsHtml(text) {
  return text
    .split("")
    .map((char) => (char === ":" ? '<span class="colon">:</span>' : char))
    .join("");
}

function mountTimer(style, snap, text) {
  const slot = refs.timerSlot;
  slot.innerHTML = "";
  slot.dataset.style = style;
  slot.dataset.numeric = state.settings.showNumericTimer ? "true" : "false";

  if (style === "flip") {
    const clock = el("div", { class: "flip-clock", "data-flip-theme": state.settings.flipTimerTheme || "black" });
    clock.innerHTML = flipMarkup(text);
    slot.append(clock);
    return;
  }

  if (style === "progressbar") {
    const wrap = el("div", { class: "timer-progressbar" });
    wrap.innerHTML = `<div class="digits"></div><div class="progress-track"><div class="progress-fill"></div></div>`;
    // set the digits at mount time, otherwise the first update sees unchanged text
    wrap.querySelector(".digits").textContent = text;
    slot.append(wrap);
    return;
  }

  if (style === "gauge") {
    const wrap = el("div", { class: "timer-gauge" });
    wrap.innerHTML = `
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="gauge-bg" cx="50" cy="50" r="46"></circle>
        <circle class="gauge-fill" cx="50" cy="50" r="46" stroke-dasharray="289.03" stroke-dashoffset="289.03"></circle>
      </svg>
      <div class="gauge-text"></div>`;
    slot.append(wrap);
    return;
  }

  if (style === "dotmatrix") {
    const wrap = el("div", { class: "timer-dotmatrix" });
    wrap.innerHTML = matrixMarkup(text);
    slot.append(wrap);
    return;
  }

  if (style === "pie") {
    const wrap = el("div", { class: "timer-pie" });
    wrap.innerHTML = `
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="pie-bg" cx="50" cy="50" r="46"></circle>
        <path class="pie-fill" d=""></path>
        <circle class="pie-hub" cx="50" cy="50" r="27"></circle>
      </svg>
      <div class="pie-text"></div>`;
    slot.append(wrap);
    return;
  }

  // default
  const digits = el("div", { class: "timer-digits" });
  digits.innerHTML = digitsHtml(text);
  slot.append(digits);

  if (state.settings.showProgress) {
    slot.append(el("div", { class: "timer-default-progress" }, [el("span")]));
  }
}

function updateTimer(style, snap, text) {
  const slot = refs.timerSlot;

  if (style === "default") {
    const digits = slot.querySelector(".timer-digits");
    if (!digits) return;
    if (lastTimerText !== text) {
      digits.innerHTML = digitsHtml(text);
      lastTimerText = text;
    }
    const fill = slot.querySelector(".timer-default-progress > span");
    if (fill) fill.style.width = `${(snap.progress * 100).toFixed(2)}%`;
    return;
  }

  if (style === "flip") {
    const clock = slot.querySelector(".flip-clock");
    if (!clock) return;
    const groups = clock.querySelectorAll(".flip-group");
    const parts = text.split(":");
    if (groups.length !== parts.length) {
      clock.innerHTML = flipMarkup(text);
    } else {
      parts.forEach((part, gi) => {
        const cards = groups[gi].querySelectorAll(".flip-card span");
        part.split("").forEach((digit, di) => {
          const card = cards[di];
          if (card && card.textContent !== digit) {
            card.textContent = digit;
            card.parentElement.classList.remove("flip-in");
            void card.parentElement.offsetWidth;
            card.parentElement.classList.add("flip-in");
          }
        });
      });
    }
    lastTimerText = text;
    return;
  }

  if (style === "progressbar") {
    const digits = slot.querySelector(".digits");
    const fill = slot.querySelector(".progress-fill");
    if (digits && lastTimerText !== text) {
      digits.textContent = text;
      lastTimerText = text;
    }
    if (fill) fill.style.width = `${(snap.progress * 100).toFixed(2)}%`;
    return;
  }

  if (style === "gauge") {
    const fill = slot.querySelector(".gauge-fill");
    const label = slot.querySelector(".gauge-text");
    if (label && lastTimerText !== text) {
      label.textContent = text;
      lastTimerText = text;
    }
    if (fill) {
      const circumference = 289.03;
      fill.style.strokeDashoffset = String(circumference * (1 - snap.progress));
    }
    return;
  }

  if (style === "dotmatrix") {
    const wrap = slot.querySelector(".timer-dotmatrix");
    if (!wrap) return;
    const digits = wrap.querySelectorAll(".matrix-digit");
    const parts = text.split(":");
    if (digits.length !== parts.join("").length) {
      wrap.innerHTML = matrixMarkup(text);
    } else {
      let index = 0;
      for (const part of parts) {
        for (const char of part) {
          const grid = digits[index++];
          const bits = DIGIT_BITS[char];
          if (!grid || !bits) continue;
          const dots = grid.querySelectorAll(".matrix-dot");
          let d = 0;
          for (let row = 0; row < 7; row++) {
            for (let col = 0; col < 5; col++) {
              const dot = dots[d++];
              if (!dot) continue;
              const on = bits[row][col] === "1";
              if (dot.classList.contains("on") !== on) dot.classList.toggle("on", on);
            }
          }
        }
      }
    }
    lastTimerText = text;
    return;
  }

  if (style === "pie") {
    const path = slot.querySelector(".pie-fill");
    const label = slot.querySelector(".pie-text");
    if (label && lastTimerText !== text) {
      label.textContent = text;
      lastTimerText = text;
    }
    if (path) path.setAttribute("d", piePath(snap.progress));
    return;
  }
}

function flipMarkup(text) {
  const parts = text.split(":");
  return parts
    .map(
      (part) => `<div class="flip-group">${part
        .split("")
        .map((digit) => `<div class="flip-card"><span>${digit}</span></div>`)
        .join("")}</div>`
    )
    .join('<div class="flip-colon">:</div>');
}

function matrixMarkup(text) {
  const parts = text.split(":");
  return parts
    .map((part) =>
      part
        .split("")
        .map((digit) => {
          const bits = DIGIT_BITS[digit] || DIGIT_BITS["0"];
          const dots = bits
            .join("")
            .split("")
            .map((bit) => `<span class="matrix-dot ${bit === "1" ? "on" : ""}"></span>`)
            .join("");
          return `<div class="matrix-digit">${dots}</div>`;
        })
        .join("")
    )
    .join('<div class="matrix-colon"><span></span><span></span></div>');
}

function piePath(progress) {
  const p = clamp(progress, 0, 0.9999);
  if (p <= 0.0005) return "";
  const r = 46;
  const cx = 50;
  const cy = 50;
  const angle = p * Math.PI * 2;
  const x = cx + r * Math.sin(angle);
  const y = cy - r * Math.cos(angle);
  const large = angle > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${large} 1 ${x.toFixed(3)} ${y.toFixed(3)} Z`;
}

/* ---------- clock loop ---------- */

function startClock() {
  if (clockHandle) return;
  const tick = () => {
    clockHandle = setTimeout(tick, 1000);
    const mode = state.ui.dashboardMode;
    if (mode === "home") renderHome();
    if (state.quotes.nextAt && Date.now() > state.quotes.nextAt) {
      state.quotes.nextAt = 0;
      ensureQuotes();
      renderAll();
    }
  };
  tick();
}

/* ---------- timer subscriptions ---------- */

export function bindTimer() {
  timer.on("tick", (snap) => {
    // every progress element animates with a 0.9s CSS transition, so the clock
    // only needs a few updates a second to look continuous; the old 55ms gate
    // re-wrote the DOM ~18 times a second for a value that changes once
    const now = performance.now();
    if (now - lastFrame < 200) return;
    lastFrame = now;
    if (state.ui.dashboardMode === "focus" || state.ui.dashboardMode === "ambient") {
      renderTimerNow();
    }
  });

  timer.on("state", () => {
    renderModeTabs();
    renderTallies();
    renderControls();
    renderTimerNow(true);
  });

  timer.on("phase", () => {
    renderModeTabs();
    renderTallies();
    renderControls();
    renderFocusLabel();
    renderTimerNow(true);
  });
}

export function refreshAll() {
  renderAll();
}
