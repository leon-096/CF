/* ============================================================
   Cofus — settings drawer
   Sections: Themes, Clock, Focus Timer, Stats, Quotes, Extras, About
   ============================================================ */

import { $, $$, el, fmtDuration, fmtTimeOfDay, clamp, debounce, dayKey } from "../util.js";
import { icon } from "../icons.js";
import { state, commit, setSetting, persist, DEFAULT_SETTINGS } from "../store.js";
import { THEMES, THEME_CATEGORIES, THEME_COUNTS, getTheme, swatchStyle, randomTheme, DEFAULT_THEME_ID } from "../themes.js";
import { ALARMS, audio, SOUNDS } from "../audio.js";
import { TIMER_MODES, snapshot as timerSnapshot, setMode, syncDurations, durationFor } from "../timer.js";
import * as timer from "../timer.js";
import { RANGES, aggregate, invalidateStats, displayStreak, streakIsAlive } from "../stats.js";
import { QUOTES, QUOTE_CATEGORIES, quotePool, quoteForToday } from "../quotes.js";
import { applyTheme, renderAll, ensureQuotes, refreshQuote } from "./views.js";
import { toast, confirmDialog, promptDialog, modal } from "./overlays.js";
import { openPanel, closePanel } from "./panels.js";
import { clearStats, allSegments } from "../db.js";
import { storage } from "../util.js";

const SECTIONS = [
  { id: "themes", label: "Themes", icon: "layout" },
  { id: "clock", label: "Clock", icon: "clock" },
  { id: "timer", label: "Focus Timer", icon: "target" },
  { id: "stats", label: "Stats", icon: "chart" },
  { id: "quotes", label: "Quotes", icon: "quote" },
  { id: "extras", label: "Extras", icon: "sliders" },
  { id: "about", label: "About", icon: "info" },
];

const FONTS = ["Poppins", "Space Grotesk", "JetBrains Mono", "Playfair", "Inter", "System"];

let drawer = null;
let overlay = null;
let activeSection = "themes";
let open = false;
let statsToken = 0;
let customCategory = "All";
let lastScroll = 0;

export function initSettings() {
  drawer = $("#settingsDrawer");
  overlay = $("#panelOverlay");

  $("#openSettings").addEventListener("click", () => {
    if (open) closeSettings();
    else openSettings();
  });

  document.addEventListener("keydown", (event) => {
    if (!open) return;
    if (event.key === "Escape") closeSettings();
  });
}

export function isSettingsOpen() {
  return open;
}

export function openSettings(section = null) {
  if (!drawer) return;
  closePanel();
  open = true;
  const shortcut = state.settings.settingsShortcut;
  if (section) activeSection = section;
  else if (shortcut && shortcut !== "recent" && SECTIONS.some((s) => s.id === shortcut)) {
    activeSection = shortcut;
  } else if (state.ui.lastSettingsTab) {
    activeSection = state.ui.lastSettingsTab;
  }

  drawer.hidden = false;
  overlay.hidden = false;
  overlay.onclick = () => closeSettings();
  renderSettings();
  drawer.focus?.();
}

export function closeSettings() {
  if (!drawer) return;
  open = false;
  drawer.hidden = true;
  drawer.innerHTML = "";
  overlay.hidden = true;
  overlay.onclick = null;
  if (state.ui.lastSettingsTab) commit();
}

export function goToSettingsSection(section) {
  if (!open) {
    openSettings(section);
    return;
  }
  activeSection = section;
  state.ui.lastSettingsTab = section;
  renderSettings();
}

/* ---------- small widgets ---------- */

function toggleControl(key, { onChange = null } = {}) {
  const button = el("button", {
    class: "switch",
    type: "button",
    role: "switch",
    "aria-checked": state.settings[key] ? "true" : "false",
    "aria-label": `Toggle ${key}`,
  });
  button.addEventListener("click", () => {
    const next = button.getAttribute("aria-checked") !== "true";
    button.setAttribute("aria-checked", next ? "true" : "false");
          setSetting(key, next);
      applyTheme();
      if (onChange) onChange(next);
      renderAll();
      rerenderKeepScroll();
    });
  return button;
}

function settingRow({ title, desc, control, stacked = false, titleExtra = null }) {
  const row = el("div", { class: `setting-row ${stacked ? "stacked" : ""}`.trim() });
  const text = el("div", { class: "text" });
  const t = el("div", { class: "title" });
  t.append(document.createTextNode(title));
  if (titleExtra) t.append(titleExtra);
  text.append(t);
  if (desc) text.append(el("div", { class: "desc", text: desc }));
  row.append(text);
  if (control) {
    const wrap = el("div", { class: "control" });
    wrap.append(control);
    row.append(wrap);
  }
  return row;
}

function selectControl(key, options, { onChange = null } = {}) {
  const select = el("select", { class: "select", "aria-label": key });
  for (const option of options) {
    const value = typeof option === "string" ? option : option.value;
    const label = typeof option === "string" ? option : option.label;
    select.append(el("option", { value, text: label, selected: String(state.settings[key]) === String(value) }));
  }
  select.addEventListener("change", () => {
    setSetting(key, select.value, { immediate: true });
    applyTheme();
    if (onChange) onChange(select.value);
    renderAll();
    rerenderKeepScroll();
  });
  select.style.minWidth = "150px";
  select.style.height = "34px";
  return select;
}

function numberControl(key, { min = 0, max = 600, unit = "min", onChange = null } = {}) {
  const wrap = el("div", { class: "duration-field" });
  const box = el("div", { class: "wrap" });
  const input = el("input", {
    type: "number",
    min: String(min),
    max: String(max),
    value: String(Math.round(state.settings[key] / 60)),
    "aria-label": key,
  });
  const commitValue = () => {
    const minutes = clamp(Number(input.value) || 0, min, max);
    input.value = String(minutes);
    setSetting(key, minutes * 60, { immediate: true });
    syncDurations();
    renderAll();
    if (onChange) onChange();
  };
  input.addEventListener("change", commitValue);
  input.addEventListener("blur", commitValue);
  box.append(input, el("span", { class: "unit", text: unit }));
  wrap.append(box);
  return wrap;
}

function durationGrid(fields) {
  const grid = el("div", { class: "grid-3" });
  for (const field of fields) {
    const box = el("div", { class: "duration-field" });
    box.append(el("span", { text: field.label }));
    const wrap = el("div", { class: "wrap" });
    const input = el("input", {
      type: "number",
      min: "1",
      max: "600",
      value: String(Math.round(state.settings[field.key] / 60)),
      "aria-label": field.label,
    });
    const commitValue = () => {
      const minutes = clamp(Number(input.value) || 1, 1, 600);
      input.value = String(minutes);
      setSetting(field.key, minutes * 60, { immediate: true });
      syncDurations();
      renderAll();
    };
    input.addEventListener("change", commitValue);
    input.addEventListener("blur", commitValue);
    wrap.append(input, el("span", { class: "unit", text: "mins" }));
    box.append(wrap);
    grid.append(box);
  }
  return grid;
}

function segmented(key, options, { rerender = true } = {}) {
  const wrap = el("div", { class: "segmented" });
  for (const option of options) {
    wrap.append(
      el("button", {
        type: "button",
        text: option.label,
        "aria-pressed": String(state.settings[key]) === String(option.value) ? "true" : "false",
        onclick: () => {
          setSetting(key, option.value, { immediate: true });
          if (rerender) renderSettings();
          renderAll();
        },
      })
    );
  }
  return wrap;
}

/* ---------- render ---------- */

function renderSettings({ keepScroll = false } = {}) {
  if (!open || !drawer) return;
  const currentMain = drawer.querySelector(".drawer-main");
  const scroll = keepScroll ? currentMain?.scrollTop || 0 : 0;
  state.ui.lastSettingsTab = activeSection;
  drawer.innerHTML = "";

  const nav = el("div", { class: "drawer-nav" });
  nav.append(
    el("button", {
      class: "drawer-close",
      type: "button",
      "aria-label": "Close settings",
      html: icon("x"),
      onclick: closeSettings,
    })
  );
  for (const section of SECTIONS) {
    const button = el("button", {
      type: "button",
      "aria-current": activeSection === section.id ? "true" : "false",
      onclick: () => goToSettingsSection(section.id),
    });
    const ic = el("span", { html: icon(section.icon) });
    button.append(ic, el("span", { text: section.label }));
    nav.append(button);
  }
  nav.append(el("div", { class: "nav-spacer" }));
  nav.append(el("div", { class: "nav-foot", text: "Cofus · everything free, no account needed" }));

  const main = el("div", { class: "drawer-main", id: "settingsMain" });
  drawer.append(nav, main);

  const builders = {
    themes: buildThemes,
    clock: buildClock,
    timer: buildTimer,
    stats: buildStats,
    quotes: buildQuotes,
    extras: buildExtras,
    about: buildAbout,
  };
  builders[activeSection](main);

  if (scroll) main.scrollTop = scroll;
  lastScroll = scroll;

  if (activeSection === "stats") loadStats();
}

function rerenderKeepScroll() {
  renderSettings({ keepScroll: true });
}

function header(main, title, sub) {
  main.append(el("h2", { text: title }), el("div", { class: "sub", text: sub }));
}

/* ============================================================
   Themes
   ============================================================ */

function buildThemes(main) {
  header(main, "Themes", "Pick a theme for each mode. Every theme is free.");

  const modeTab = state.ui.themeModeTab || "focus";
  const tabs = el("div", { class: "theme-tabs", role: "tablist" });
  for (const mode of ["home", "focus", "ambient"]) {
    tabs.append(
      el("button", {
        type: "button",
        role: "tab",
        text: mode[0].toUpperCase() + mode.slice(1),
        "aria-selected": modeTab === mode ? "true" : "false",
        onclick: () => {
          state.ui.themeModeTab = mode;
          renderSettings();
        },
      })
    );
  }
  main.append(tabs);

  const themeId = state.themes[modeTab];
  const theme = getTheme(themeId);
  const preview = el("div", { class: "theme-preview" });
  const swatch = el("div", { class: "swatch" });
  if (themeId === "custom" && state.customTheme) {
    swatch.dataset.custom = "true";
    swatch.style.setProperty("--s-image", `url("${state.customTheme.dataUrl}")`);
  } else {
    swatch.setAttribute("style", swatchStyle(theme));
    swatch.dataset.variant = theme.variant;
  }
  preview.append(swatch);
  preview.append(el("div", { class: "pv-clock", text: "12:30" }));
  preview.append(
    el("div", {
      class: "pv-name",
      text: themeId === "custom" ? state.customTheme?.name || "Custom" : theme.name,
    })
  );
  main.append(preview);

  const previewActions = el("div", {
    style: { display: "flex", gap: "8px", flexWrap: "wrap" },
  });

  const applyAll = el("button", {
    class: "btn ghost",
    type: "button",
    text: "Apply to all modes",
    onclick: () => {
      state.themes = { home: themeId, focus: themeId, ambient: themeId };
      commit({ immediate: true });
      applyTheme();
      renderSettings();
    },
  });

  const shuffle = el("button", {
    class: "btn ghost",
    type: "button",
    html: `${icon("shuffle")}<span>Randomize</span>`,
    onclick: () => {
      const next = randomTheme("All", themeId);
      state.themes[modeTab] = next.id;
      if (modeTab === state.ui.dashboardMode) applyTheme();
      commit({ immediate: true });
      rerenderKeepScroll();
    },
  });

  previewActions.append(applyAll, shuffle);
  main.append(previewActions);

  // custom background
  const customCard = el("div", { class: "card", style: { marginTop: "16px" } });
  customCard.append(
    el("div", { class: "card-head", text: "Custom Background" }),
    el("div", {
      class: "card-sub",
      text: "Upload your own image. JPG, PNG or WEBP, max 5MB, at least 800px wide. Stored only in this browser.",
    })
  );

  const drop = el("label", { class: "dropzone" });
  drop.innerHTML = `<span class="big">Drop file here or browse</span><small>JPG, PNG, WEBP · max 5MB · min 800px</small>`;
  const fileInput = el("input", { type: "file", accept: "image/jpeg,image/png,image/webp", style: { display: "none" } });
  fileInput.addEventListener("change", () => handleThemeUpload(fileInput.files[0], modeTab));
  drop.append(fileInput);
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    drop.classList.remove("over");
    handleThemeUpload(event.dataTransfer.files[0], modeTab);
  });
  customCard.append(drop);

  if (state.customTheme) {
    customCard.append(
      el("div", {
        style: { display: "flex", gap: "8px", marginTop: "10px", alignItems: "center" },
      }, [
        el("span", { class: "field-hint", text: state.customTheme.name || "Custom image" }),
        el("button", {
          class: "btn sm danger",
          type: "button",
          text: "Remove",
          onclick: () => {
            state.customTheme = null;
            for (const mode of ["home", "focus", "ambient"]) {
              if (state.themes[mode] === "custom") state.themes[mode] = DEFAULT_THEME_ID;
            }
            commit({ immediate: true });
            applyTheme();
            renderAll();
            renderSettings();
          },
        }),
      ])
    );
  }
  main.append(customCard);

  // library
  const library = el("div", { class: "card", style: { marginTop: "12px" } });
  library.append(el("div", { class: "card-head", text: "Theme Library" }));

  const cats = el("div", { class: "theme-cat-tabs" });
  for (const cat of THEME_CATEGORIES) {
    const count = THEME_COUNTS[cat] || 0;
    cats.append(
      el("button", {
        class: "chip",
        type: "button",
        text: cat === "All" ? `All (${count})` : `${cat} (${count})`,
        "aria-pressed": customCategory === cat ? "true" : "false",
        onclick: () => {
          customCategory = cat;
          rerenderKeepScroll();
        },
      })
    );
  }
  library.append(cats);

  const grid = el("div", { class: "theme-grid" });
  const themes = customCategory === "All" ? THEMES : THEMES.filter((item) => item.cat === customCategory);

  for (const item of themes) {
    const tile = el("button", {
      class: "theme-tile",
      type: "button",
      "aria-pressed": themeId === item.id ? "true" : "false",
      title: `${item.name} — ${item.cat}`,
      onclick: () => {
        state.themes[modeTab] = item.id;
        commit({ immediate: true });
        if (modeTab === state.ui.dashboardMode) applyTheme();
        renderAll();
        rerenderKeepScroll();
      },
    });
    const sw = el("div", { class: "swatch" });
    sw.setAttribute("style", swatchStyle(item));
    sw.dataset.variant = item.variant;
    if (item.animate) sw.dataset.animate = "true";
    tile.append(sw, el("span", { class: "tn", text: item.name }));
    grid.append(tile);
  }
  library.append(grid);
  main.append(library);
}

async function handleThemeUpload(file, mode) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    toast("Please use a JPG, PNG or WEBP image.", { iconName: "info" });
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast("That image is larger than 5MB.", { iconName: "info" });
    return;
  }

  const dataUrl = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
  if (!dataUrl) return;

  const image = await loadImage(dataUrl);
  if (!image) {
    toast("That image could not be read.", { iconName: "info" });
    return;
  }
  if (Math.min(image.naturalWidth, image.naturalHeight) < 800) {
    toast("Images need to be at least 800px on the shortest side.", { iconName: "info" });
    return;
  }

  // Downscale so it fits comfortably in local storage.
  const maxSide = 1920;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  let out = canvas.toDataURL("image/jpeg", 0.82);

  if (out.length > 3_500_000) {
    out = canvas.toDataURL("image/jpeg", 0.6);
  }
  if (out.length > 4_500_000) {
    toast("That image is too detailed to store. Try a smaller one.", { iconName: "info" });
    return;
  }

  state.customTheme = { dataUrl: out, name: file.name };
  state.themes[mode] = "custom";
  commit({ immediate: true });
  if (mode === state.ui.dashboardMode) applyTheme();
  renderAll();
  renderSettings();
  toast("Custom background applied.", { iconName: "sparkles" });
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/* ============================================================
   Clock
   ============================================================ */

function buildClock(main) {
  header(main, "Clock", "How time and your greeting appear on the Home dashboard.");

  const card = el("div", { class: "card" });

  card.append(
    settingRow({
      title: "Time format",
      desc: "12-hour or 24-hour clock.",
      control: segmented("clockFormat", [
        { label: "12-hour", value: "12" },
        { label: "24-hour", value: "24" },
      ]),
    }),
    settingRow({
      title: "Show seconds",
      desc: "Add seconds to the Home clock.",
      control: toggleControl("showClockSeconds"),
    }),
    settingRow({
      title: "Show date",
      desc: "Display the weekday and date under the clock.",
      control: toggleControl("showClockDate"),
    }),
    settingRow({
      title: "Clock font",
      desc: "Typeface used for the Home clock.",
      control: selectControl("clockFont", FONTS),
    })
  );

  main.append(card);

  const greetingCard = el("div", { class: "card" });
  greetingCard.append(el("div", { class: "card-head", text: "Greeting" }));
  greetingCard.append(
    settingRow({
      title: "Show greeting",
      desc: "A friendly line above the clock on Home.",
      control: toggleControl("showGreeting"),
    })
  );

  const nameRow = el("div", { class: "setting-row stacked" });
  const nameField = el("div", { class: "field" });
  nameField.append(el("label", { text: "Dashboard display name" }));
  const nameInput = el("input", {
    class: "input",
    type: "text",
    value: state.settings.displayName || "",
    placeholder: "Cofus User",
    maxlength: "40",
  });
  nameInput.addEventListener("input", () => {
    setSetting("displayName", nameInput.value);
    renderAll();
  });
  nameInput.addEventListener("blur", () => commit({ immediate: true }));
  nameField.append(nameInput);
  nameRow.append(nameField);
  greetingCard.append(nameRow);

  const preview = el("div", {
    class: "card-sub",
    style: { marginTop: "12px", marginBottom: "0" },
    text: `Preview: ${fmtTimeOfDay(new Date(), {
      h24: state.settings.clockFormat === "24",
      seconds: state.settings.showClockSeconds,
    })}`,
  });
  greetingCard.append(preview);
  main.append(greetingCard);
}

/* ============================================================
   Focus Timer
   ============================================================ */

function buildTimer(main) {
  header(main, "Focus Timer", "Customize your timer to match your workflow. Nothing here is locked.");

  const snap = timerSnapshot();

  /* mode */
  const modeCard = el("div", { class: "card" });
  modeCard.append(el("div", { class: "card-head", text: "Timer mode" }));
  const modeSelect = el("select", { class: "select", "aria-label": "Timer mode" });
  for (const mode of TIMER_MODES) {
    modeSelect.append(
      el("option", { value: mode.id, text: mode.name, selected: state.settings.timerMode === mode.id })
    );
  }
  modeSelect.addEventListener("change", () => {
    setMode(modeSelect.value);
    renderAll();
    renderSettings();
  });
  modeCard.append(modeSelect);
  modeCard.append(
    el("div", {
      class: "field-hint",
      style: { marginTop: "8px" },
      text: "Changing mode resets the current timer. Your logged focus time is kept.",
    })
  );
  main.append(modeCard);

  /* lengths */
  const lengths = el("div", { class: "card" });
  lengths.append(el("div", { class: "card-head", text: "Timer Lengths" }));
  lengths.append(el("div", { class: "card-sub", text: "Pomodoro cycle lengths." }));
  lengths.append(
    durationGrid([
      { key: "pomodoroDuration", label: "Focus" },
      { key: "shortBreakDuration", label: "Short Break" },
      { key: "longBreakDuration", label: "Long Break" },
    ])
  );
  lengths.append(
    el("div", { class: "card-section-title", style: { marginTop: "16px" }, text: "Other modes" })
  );
  lengths.append(
    durationGrid([
      { key: "countdownDuration", label: "Countdown" },
      { key: "animedoroFocus", label: "Animedoro focus" },
      { key: "animedoroBreak", label: "Animedoro break" },
    ])
  );
  lengths.append(
    el("div", { style: { height: "10px" } })
  );
  lengths.append(
    durationGrid([
      { key: "mode5217Focus", label: "52/17 focus" },
      { key: "mode5217Break", label: "52/17 break" },
      { key: "taskBreakLength", label: "Task break" },
    ])
  );
  main.append(lengths);

  /* tallies */
  const tallies = el("div", { class: "card" });
  tallies.append(el("div", { class: "card-head", text: "Timer Tallies" }));
  tallies.append(el("div", { class: "card-sub", text: "Each tally represents one completed focus timer." }));
  const tallyCount = el("div", { class: "duration-field" });
  tallyCount.append(el("span", { text: "Tallies per cycle" }));
  const tallyWrap = el("div", { class: "wrap" });
  const tallyInput = el("input", {
    type: "number",
    min: "1",
    max: "12",
    value: String(state.settings.tallyTarget),
    "aria-label": "Tallies per cycle",
  });
  tallyInput.addEventListener("change", () => {
    setSetting("tallyTarget", clamp(Number(tallyInput.value) || 4, 1, 12), { immediate: true });
    renderAll();
    rerenderKeepScroll();
  });
  tallyWrap.append(tallyInput, el("span", { class: "unit", text: "tallies" }));
  tallyCount.append(tallyWrap);
  tallies.append(tallyCount);
  tallies.append(
    settingRow({
      title: "Tally style",
      desc: "How the tally row is drawn under the segment tabs.",
      control: selectControl("tallyStyle", [
        { label: "Dots", value: "dots" },
        { label: "Bars", value: "bars" },
        { label: "Numbers", value: "numbers" },
      ]),
    })
  );
  main.append(tallies);

  /* sound */
  const soundCard = el("div", { class: "card" });
  soundCard.append(el("div", { class: "card-head", text: "Sound & alerts" }));
  soundCard.append(
    settingRow({
      title: "Play sounds",
      desc: "Play an alert when a segment finishes.",
      control: toggleControl("playSound"),
    })
  );

  const alarmRow = el("div", { class: "setting-row" });
  alarmRow.append(el("div", { class: "text" }, [el("div", { class: "title", text: "Alert sound" })]));
  const alarmWrap = el("div", { class: "control", style: { display: "flex", gap: "6px", alignItems: "center" } });
  const alarmSelect = el("select", { class: "select", "aria-label": "Alert sound" });
  for (const alarm of ALARMS) {
    alarmSelect.append(el("option", { value: alarm.id, text: alarm.name, selected: state.settings.alertSound === alarm.id }));
  }
  alarmSelect.addEventListener("change", () => {
    setSetting("alertSound", alarmSelect.value, { immediate: true });
    audio.playAlarm(alarmSelect.value, state.settings.alertVolume);
  });
  alarmWrap.append(
    alarmSelect,
    el("button", {
      class: "btn sm ghost",
      type: "button",
      text: "Test",
      onclick: () => audio.playAlarm(state.settings.alertSound, state.settings.alertVolume),
    })
  );
  alarmRow.append(alarmWrap);
  soundCard.append(alarmRow);

  const volumeRow = el("div", { class: "setting-row" });
  volumeRow.append(el("div", { class: "text" }, [el("div", { class: "title", text: "Alert volume" })]));
  const volumeWrap = el("div", { class: "control", style: { width: "150px" } });
  const volumeRange = el("input", {
    class: "range",
    type: "range",
    min: "0",
    max: "100",
    value: String(Math.round(state.settings.alertVolume * 100)),
    "aria-label": "Alert volume",
  });
  volumeRange.addEventListener("input", () => setSetting("alertVolume", Number(volumeRange.value) / 100));
  volumeRange.addEventListener("change", () => audio.playAlarm(state.settings.alertSound, state.settings.alertVolume));
  volumeWrap.append(volumeRange);
  volumeRow.append(volumeWrap);
  soundCard.append(volumeRow);
  main.append(soundCard);

  /* flow */
  const flow = el("div", { class: "card" });
  flow.append(el("div", { class: "card-head", text: "Flow" }));
  flow.append(
    settingRow({
      title: "Continuous timer",
      desc: "Automatically start the next segment when one ends.",
      control: toggleControl("continuousTimer"),
    }),
    settingRow({
      title: "Celebrate",
      desc: "Confetti and today's focus total when a focus timer completes.",
      control: toggleControl("celebrate"),
    }),
    settingRow({
      title: "Show browser notification",
      desc: "A desktop notification when a focus segment ends.",
      control: toggleControl("showNotification", {
        onChange: async (enabled) => {
          if (!enabled) return;
          try {
            const permission = await Notification.requestPermission();
            if (permission !== "granted") {
              toast("Notifications are blocked for this site.", { iconName: "bell" });
            }
          } catch {
            toast("This browser does not allow notifications.", { iconName: "bell" });
          }
        },
      }),
    })
  );
  main.append(flow);

  /* tasks integration */
  const taskCard = el("div", { class: "card" });
  taskCard.append(el("div", { class: "card-head", text: "Tasks" }));
  taskCard.append(
    settingRow({
      title: "Task ETA mode",
      desc: "Run the timer from the current task's estimate instead of a fixed length.",
      control: toggleControl("taskMode", { onChange: () => timer.syncDurations() }),
    }),
    settingRow({
      title: "Show task progress",
      desc: "Show subtask progress on the timer.",
      control: toggleControl("taskProgress"),
    }),
    settingRow({
      title: "Break after finishing a task",
      desc: "Jump to a short break when the current task is checked off.",
      control: toggleControl("taskBreak"),
    }),
    settingRow({
      title: "Auto-start task breaks",
      desc: "Start the break automatically when a task is completed.",
      control: toggleControl("taskAutoBreak"),
    }),
    settingRow({
      title: "Show task count",
      desc: "Show how many tasks are left in the Tasks panel.",
      control: toggleControl("showTaskCount"),
    }),
    settingRow({
      title: "Hide tasks",
      desc: "Hide the task list and banner while focusing.",
      control: toggleControl("hideTasks"),
    })
  );
  main.append(taskCard);

  /* display */
  const display = el("div", { class: "card" });
  display.append(el("div", { class: "card-head", text: "Timer display" }));
  display.append(el("div", { class: "card-sub", text: "Choose how the time remaining is displayed." }));

  const styleGrid = el("div", { class: "style-grid" });
  const STYLES = [
    { id: "default", name: "Default", preview: '<span class="style-prev-text">25:00</span>' },
    {
      id: "flip",
      name: "Flip Clock",
      preview: '<span class="style-prev-flip"><i>2</i><i>5</i></span>',
    },
    { id: "progressbar", name: "Progress Bar", preview: '<span class="style-prev-bar"></span>' },
    { id: "gauge", name: "Gauge", preview: '<span class="style-prev-gauge"></span>' },
    {
      id: "dotmatrix",
      name: "Dot Matrix",
      preview:
        '<span class="style-prev-matrix">' +
        Array.from({ length: 35 })
          .map((_, index) => `<i class="${[1, 3, 5, 7, 9, 13, 17, 20, 21, 22, 23, 24, 27, 31, 33].includes(index) ? "on" : ""}"></i>`)
          .join("") +
        "</span>",
    },
    { id: "pie", name: "Pie", preview: '<span class="style-prev-pie"></span>' },
  ];

  for (const style of STYLES) {
    const card = el("button", {
      class: "style-card",
      type: "button",
      "aria-pressed": state.settings.timerStyle === style.id ? "true" : "false",
      onclick: () => {
        setSetting("timerStyle", style.id, { immediate: true });
        renderAll();
        rerenderKeepScroll();
      },
    });
    card.innerHTML = `<span class="preview">${style.preview}</span><span class="name">${style.name}</span>`;
    styleGrid.append(card);
  }
  display.append(styleGrid);

  display.append(
    settingRow({
      title: "Show numeric timer",
      desc: "Display the digits alongside the chosen style.",
      control: toggleControl("showNumericTimer"),
    }),
    settingRow({
      title: "Timer font",
      desc: "Typeface for the timer digits.",
      control: selectControl("timerFont", FONTS),
    }),
    settingRow({
      title: "Flip clock theme",
      desc: "Card colour when the Flip Clock style is active.",
      control: selectControl("flipTimerTheme", [
        { label: "Black", value: "black" },
        { label: "White", value: "white" },
        { label: "Accent", value: "accent" },
      ]),
    }),
    settingRow({
      title: "Show progress bar",
      desc: "A thin progress line under the default timer.",
      control: toggleControl("showProgress"),
    }),
    settingRow({
      title: "Show task in picture-in-picture",
      desc: "Include the current task in the floating mini window.",
      control: toggleControl("showPipTask"),
    })
  );
  main.append(display);
}

/* ============================================================
   Stats
   ============================================================ */

function buildStats(main) {
  header(main, "Focus Stats", "Refine your workflow with insights into your productivity patterns.");

  const tabs = el("div", { class: "stat-tabs" });
  for (const range of RANGES) {
    tabs.append(
      el("button", {
        type: "button",
        text: range.label,
        "aria-pressed": state.ui.statsRange === range.key ? "true" : "false",
        onclick: () => {
          state.ui.statsRange = range.key;
          rerenderKeepScroll();
        },
      })
    );
  }
  main.append(tabs);

  const grid = el("div", { class: "stat-grid", id: "statGrid" });
  const cards = [
    { key: "streak", label: "Current Streak" },
    { key: "focus", label: "Focus Time" },
    { key: "score", label: "Focus Score" },
    { key: "tasks", label: "Tasks Completed" },
    { key: "timers", label: "Timers" },
    { key: "breaks", label: "Break Time" },
  ];
  for (const card of cards) {
    const node = el("div", { class: "stat-card", dataset: { stat: card.key } });
    node.append(el("div", { class: "label", text: card.label }));
    node.append(el("div", { class: "value", text: "—" }));
    node.append(el("div", { class: "meta", text: "" }));
    grid.append(node);
  }
  main.append(grid);

  const chart = el("div", { class: "stat-chart" });
  chart.innerHTML = `
    <div class="stat-chart-head"><span class="t">Focus time</span><span class="v" id="chartTotal">—</span></div>
    <div class="chart-bars" id="chartBars"></div>`;
  main.append(chart);

  const note = el("div", {
    class: "card-sub",
    style: { marginTop: "12px", marginBottom: "0" },
    text: "Focus Score blends focus time against a two hour day with completed focus timers. Progress is saved in this browser only.",
  });
  main.append(note);

  const tools = el("div", { class: "card", style: { marginTop: "12px" } });
  tools.append(el("div", { class: "card-head", text: "Your data" }));
  tools.append(
    settingRow({
      title: "Export CSV",
      desc: "Every logged focus and break segment, ready for a spreadsheet.",
      control: el("button", {
        class: "btn sm ghost",
        type: "button",
        text: "Export CSV",
        onclick: exportStatsCsv,
      }),
    })
  );
  main.append(tools);
}

async function exportStatsCsv() {
  const rows = (await allSegments()).slice().sort((a, b) => a.ts - b.ts);
  const header = "date,time,type,timer_mode,minutes,task";
  const lines = rows.map((row) => {
    const when = new Date(row.ts);
    const minutes = Math.round((row.duration / 60) * 100) / 100;
    return [
      when.toISOString().slice(0, 10),
      when.toTimeString().slice(0, 8),
      row.type,
      row.timerMode || "",
      minutes,
      String(row.taskId || "").replace(/,/g, " "),
    ].join(",");
  });
  const csv = [header, ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cofus-focus-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(`Exported ${lines.length} segments.`, { iconName: "chart" });
}

async function loadStats() {
  const token = ++statsToken;
  const range = state.ui.statsRange || "today";
  let data;
  try {
    data = await aggregate(range, { force: true });
  } catch {
    data = null;
  }
  if (token !== statsToken || activeSection !== "stats") return;

  const grid = $("#statGrid");
  if (!grid) return;

  const setCard = (key, value, meta) => {
    const card = grid.querySelector(`[data-stat="${key}"]`);
    if (!card) return;
    card.querySelector(".value").innerHTML = value;
    card.querySelector(".meta").textContent = meta || "";
  };

  if (!data) {
    setCard("focus", "—", "Stats unavailable");
    return;
  }

  const streakDays = displayStreak();
  const best = state.streaks.best || streakDays;
  setCard(
    "streak",
    `${streakDays}<small>${streakDays === 1 ? "day" : "days"}</small>`,
    `Longest: ${best} ${best === 1 ? "day" : "days"}`
  );
  setCard("focus", fmtDuration(data.focusSeconds), `${data.days} active ${data.days === 1 ? "day" : "days"}`);
  setCard("score", `${data.score}`, `Yesterday: ${data.yesterdayScore}`);
  setCard("tasks", String(data.tasksCompleted), data.tasksCompleted === 1 ? "task" : "tasks");
  setCard("timers", String(data.timers), data.timers === 1 ? "timer" : "timers");
  setCard("breaks", fmtDuration(data.breakSeconds), "Rest counts too");

  const bars = $("#chartBars");
  const total = $("#chartTotal");
  if (bars) {
    bars.innerHTML = "";
    const max = Math.max(1, ...data.buckets.map((bucket) => bucket.seconds));
    for (const bucket of data.buckets.slice(-31)) {
      const bar = el("div", { class: "chart-bar" });
      const inner = el("div", { class: "bar" });
      inner.style.height = `${Math.max(2, (bucket.seconds / max) * 100)}%`;
      inner.title = `${bucket.label}: ${fmtDuration(bucket.seconds)}`;
      bar.append(inner, el("div", { class: "bl", text: bucket.label }));
      bars.append(bar);
    }
    const totalSeconds = data.buckets.reduce((sum, bucket) => sum + bucket.seconds, 0);
    if (total) total.textContent = fmtDuration(totalSeconds);
  }
}

/* ============================================================
   Quotes
   ============================================================ */

function buildQuotes(main) {
  header(main, "Quotes", "Pick a quote to keep you motivated through the day.");

  const card = el("div", { class: "card" });
  card.append(
    settingRow({
      title: "Category",
      desc: "Filter the rotation by theme.",
      control: selectControl("quoteCategory", QUOTE_CATEGORIES, {
        onChange: () => {
          refreshQuote();
        },
      }),
    })
  );

  const quote = quoteForToday(state.settings.quoteCategory, 0);
  const preview = el("div", { class: "quote-preview" });
  preview.append(el("div", { class: "qc", text: quote.tags.join(" · ") }));
  preview.append(el("div", { text: `“${quote.content}”` }));
  if (quote.author) preview.append(el("div", { class: "qa", text: `— ${quote.author}` }));
  card.append(preview);

  card.append(
    el("button", {
      class: "btn ghost",
      type: "button",
      html: `${icon("shuffle")}<span>Show another quote</span>`,
      onclick: () => {
        const pool = quotePool(state.settings.quoteCategory);
        const next = pool[Math.floor(Math.random() * pool.length)];
        state.quotes.home = next;
        state.quotes.focus = next;
        state.quotes.nextAt = Date.now() + 86_400_000;
        commit({ immediate: true });
        renderAll();
        renderSettings();
      },
    })
  );

  card.append(
    settingRow({
      title: "Show quotes in Focus Mode",
      desc: "Quote in the top-right while focusing.",
      control: toggleControl("showQuoteFocus", { onChange: () => { refreshQuote(); } }),
    }),
    settingRow({
      title: "Show quotes in Home",
      desc: "Quote in the top-right of the Home dashboard.",
      control: toggleControl("showQuoteHome", { onChange: () => { refreshQuote(); } }),
    })
  );

  main.append(card);

  const count = QUOTE_CATEGORIES.reduce((acc, category) => {
    acc[category] = category === "All" ? QUOTES.length : QUOTES.filter((q) => q.tags.includes(category)).length;
    return acc;
  }, {});
  main.append(
    el("div", {
      class: "card-sub",
      text: `${QUOTES.length} quotes in the library: ${count.Motivational} motivational, ${count.Inspirational} inspirational, ${count["Self Care"]} self care, ${count.Gratitude} gratitude.`,
    })
  );
}

/* ============================================================
   Extras
   ============================================================ */

function buildExtras(main) {
  header(main, "Extras", "Supercharge your experience with these advanced settings.");

  const identity = el("div", { class: "card" });
  identity.append(el("div", { class: "card-head", text: "Dashboard Display Name" }));
  identity.append(el("div", { class: "card-sub", text: "Update the name that appears in the Home greeting." }));
  const nameInput = el("input", {
    class: "input",
    type: "text",
    value: state.settings.displayName || "",
    placeholder: "Cofus User",
    maxlength: "40",
  });
  nameInput.addEventListener("input", () => {
    setSetting("displayName", nameInput.value);
    renderAll();
  });
  nameInput.addEventListener("blur", () => commit({ immediate: true }));
  identity.append(nameInput);
  main.append(identity);

  const perf = el("div", { class: "card" });
  perf.append(el("div", { class: "card-head", text: "Performance & display" }));
  perf.append(el("div", { class: "card-sub", text: "Tweaks for smoother running and a cleaner screen." }));
  perf.append(
    settingRow({
      title: "Disable animated themes",
      desc: "Recommended for older devices, especially if you see lag or timer interruptions.",
      control: toggleControl("disableAnimations"),
    }),
    settingRow({
      title: "Clear mode",
      desc: "Hide extra UI when the pointer has not moved for a few seconds.",
      control: toggleControl("clearMode"),
    }),
    settingRow({
      title: "Prevent sleep",
      desc: "Keep the screen awake while Cofus is open. Uses the Wake Lock API.",
      control: toggleControl("preventSleep", {
        onChange: (enabled) => document.dispatchEvent(new CustomEvent("cofus:wakelock", { detail: enabled })),
      }),
    }),
    settingRow({
      title: "Show streaks",
      desc: "Show the streak counter on the Home dashboard.",
      control: toggleControl("showStreaks", { onChange: () => renderAll() }),
    })
  );
  perf.append(
    el("div", { class: "card-sub", id: "wakeStatus", style: { marginTop: "6px", marginBottom: "0" }, text: `Status: ${state.settings.preventSleep ? "Requested" : "Inactive"}` })
  );
  main.append(perf);

  const defaults = el("div", { class: "card" });
  defaults.append(
    settingRow({
      title: "Default Settings Shortcut",
      desc: "Choose which tab opens when you open the Settings panel.",
      control: selectControl("settingsShortcut", [
        { label: "Recently opened", value: "recent" },
        { label: "Stats", value: "stats" },
        { label: "Focus Timer", value: "timer" },
        { label: "Themes", value: "themes" },
        { label: "Clock", value: "clock" },
        { label: "Quotes", value: "quotes" },
        { label: "Extras", value: "extras" },
        { label: "About", value: "about" },
      ]),
    })
  );
  main.append(defaults);

  const randomize = el("div", { class: "card" });
  randomize.append(el("div", { class: "card-head", text: "Theme Randomizer" }));
  randomize.append(el("div", { class: "card-sub", text: "Show a different, random theme each time you load Cofus." }));
  randomize.append(
    settingRow({
      title: "Randomizer",
      desc: "Randomize on every load, or only within a category.",
      control: selectControl("themeRandomizer", [
        { label: "Disabled", value: "off" },
        { label: "All themes", value: "all" },
        { label: "One category", value: "category" },
      ]),
    })
  );

  if (state.settings.themeRandomizer === "category") {
    randomize.append(
      settingRow({
        title: "Category",
        desc: "Themes drawn from this category.",
        control: selectControl("themeRandomizerCategory", THEME_CATEGORIES.filter((c) => c !== "All")),
      })
    );
  }

  randomize.append(
    el("button", {
      class: "btn ghost",
      type: "button",
      html: `${icon("shuffle")}<span>Randomize now</span>`,
      onclick: () => {
        const category = state.settings.themeRandomizer === "category" ? state.settings.themeRandomizerCategory : "All";
        const mode = state.ui.dashboardMode;
        const next = randomTheme(category, state.themes[mode]);
        state.themes[mode] = next.id;
        commit({ immediate: true });
        applyTheme();
        renderAll();
        renderSettings();
        toast(`Theme: ${next.name}`, { iconName: "sparkles", timeout: 2600 });
      },
    })
  );
  main.append(randomize);

  const data = el("div", { class: "card" });
  data.append(el("div", { class: "card-head", text: "Your data" }));
  data.append(
    el("div", {
      class: "card-sub",
      text: "Everything lives in this browser: settings, tasks, notes, themes and focus stats. Export a copy before clearing site data.",
    })
  );
  const actions = el("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } });
  actions.append(
    el("button", {
      class: "btn sm ghost",
      type: "button",
      html: `${icon("download")}<span>Export</span>`,
      onclick: exportData,
    }),
    el("button", {
      class: "btn sm ghost",
      type: "button",
      html: `${icon("upload")}<span>Import</span>`,
      onclick: importData,
    }),
    el("button", {
      class: "btn sm danger",
      type: "button",
      html: `${icon("trash")}<span>Reset all</span>`,
      onclick: resetAll,
    })
  );
  data.append(actions);
  main.append(data);
}

function exportData() {
  const payload = {
    app: "Cofus",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: Object.fromEntries(storage.keys().map((key) => [key, storage.get(key, null)])),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cofus-${dayKey()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast("Exported your Cofus data.", { iconName: "download" });
}

function importData() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json";
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !parsed.data) throw new Error("bad file");
      const ok = await confirmDialog({
        title: "Import data?",
        message: "This replaces your current settings, tasks, notes and themes in this browser.",
        confirmLabel: "Import",
      });
      if (!ok) return;
      for (const [key, value] of Object.entries(parsed.data)) storage.set(key, value);
      window.location.reload();
    } catch {
      toast("That file is not a Cofus export.", { iconName: "info" });
    }
  });
  input.click();
}

async function resetAll() {
  const ok = await confirmDialog({
    title: "Reset everything?",
    message: "Settings, tasks, notes, themes, streaks and focus history stored in this browser will be removed.",
    confirmLabel: "Reset all data",
    danger: true,
  });
  if (!ok) return;
  storage.clearAll();
  try {
    await clearStats();
  } catch {
    /* ignore */
  }
  invalidateStats();
  window.location.reload();
}

/* ============================================================
   About
   ============================================================ */

function buildAbout(main) {
  header(main, "About Cofus", "A calm focus dashboard. Everything is free, forever, and nothing leaves your browser.");

  const shortcuts = [
    { keys: ["Space"], label: "Start / pause timer" },
    { keys: ["R"], label: "Reset timer" },
    { keys: ["S"], label: "Skip break" },
    { keys: ["1"], label: "Focus mode" },
    { keys: ["2"], label: "Home mode" },
    { keys: ["3"], label: "Ambient mode" },
    { keys: ["T"], label: "Tasks panel" },
    { keys: ["M"], label: "Music panel" },
    { keys: ["N"], label: "Notepad" },
    { keys: [","], label: "Settings" },
    { keys: ["F"], label: "Fullscreen" },
    { keys: ["Esc"], label: "Close panels" },
  ];

  const card = el("div", { class: "card" });
  card.append(el("div", { class: "card-head", text: "Keyboard shortcuts" }));
  const list = el("div", { class: "shortcut-list" });
  for (const shortcut of shortcuts) {
    const row = el("div", { class: "shortcut-row" });
    row.append(el("span", { text: shortcut.label }));
    const keys = el("div", { class: "keys" });
    for (const key of shortcut.keys) keys.append(el("span", { class: "kbd", text: key }));
    row.append(keys);
    list.append(row);
  }
  card.append(list);
  main.append(card);

  const info = el("div", { class: "card" });
  info.append(el("div", { class: "card-head", text: "How it works" }));
  const bullets = [
    "Your settings, tasks, notes and themes are stored in this browser's local storage; focus history lives in IndexedDB.",
    "Soundscapes and alarms are generated live with the Web Audio API. No audio files, no downloads.",
    "A running timer keeps counting across reloads, tab suspends and mode switches.",
    "There is no account, no server and no tracking. Export your data from Extras if you want a backup.",
  ];
  for (const bullet of bullets) {
    info.append(el("div", { class: "card-sub", style: { marginBottom: "8px" }, text: `• ${bullet}` }));
  }
  main.append(info);

  const credits = el("div", { class: "card" });
  credits.append(el("div", { class: "card-head", text: "Credits" }));
  credits.append(
    el("div", { class: "card-sub", text: "Built with plain HTML, CSS and JavaScript. Fonts by Google Fonts. Design inspired by Flocus." })
  );
  credits.append(el("div", { class: "field-hint", text: "Cofus · version 1.0" }));
  main.append(credits);
}

/* ---------- live refresh hooks ---------- */

export function refreshSettings() {
  if (open) renderSettings();
}

export function handleKeyShortcut(event) {
  if (!open) return false;
  if (event.key === "Escape") {
    closeSettings();
    return true;
  }
  return false;
}
