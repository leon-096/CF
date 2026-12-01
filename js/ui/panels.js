/* ============================================================
   Cofus — slide-in panels: Tasks, Sounds/Music, Notepad
   ============================================================ */

import { $, $$, el, clamp, toEmbed, parseLinkName, uid } from "../util.js";
import { icon } from "../icons.js";
import { state, commit, addTask, removeTask, duplicateTask, moveTask } from "../store.js";
import { SOUNDS, SOUND_CATEGORIES, audio } from "../audio.js";
import { logTaskCompletion } from "../stats.js";
import { promptDialog, openMenu, toast, confirmDialog } from "./overlays.js";
import { renderAll } from "./views.js";
import * as timer from "../timer.js";

const EMOJIS = [
  "🎯","📚","💻","✍️","🧠","🎨","🎧","🧪","📝","📈","🗂️","🔧","🌱","💡","🧩","☕️",
  "🏃","🧘","🍳","🧹","💬","🎸","📷","🧾","🏗️","🔬","🎬","🌍","💊","🛏️","🧳","🎓",
  "🔥","⭐️","🌈","🍀","🌙","☀️","⚡️","💧","🪴","🐈","🍎","🏆","📦","🗺️","🧵","🪄",
];

let panelHost = null;
let musicHost = null;
let nowPlayingEl = null;
let musicPanelEl = null;
let playerPaused = false;
let openName = null;
let musicTab = "library";
let soundCategory = "All";
let noteSaveTimer = 0;
let musicBodies = null;
let musicTabs = null;

export function initPanels() {
  panelHost = $("#panelHost");
  musicHost = $("#musicHost");
  nowPlayingEl = $("#nowPlaying");
  // both live in the page markup; stand them up here too so a host page that
  // ships an older body still gets a working player
  if (!musicHost && panelHost) {
    musicHost = el("aside", { class: "panel-host music-host", id: "musicHost", "aria-hidden": "true" });
    musicHost.setAttribute("inert", "");
    panelHost.append(musicHost);
  }
  if (!nowPlayingEl) {
    const shell = $(".app") || document.body;
    nowPlayingEl = el("aside", { class: "now-playing", id: "nowPlaying" });
    nowPlayingEl.hidden = true;
    shell.append(nowPlayingEl);
  }
  renderNowPlaying();

  // Panels are not modal: the timer, dock and rail stay usable while a panel is
  // open, so starting a timer never dismisses (and stops) the music player.
  for (const button of $$(".rail-btn")) {
    button.addEventListener("click", () => {
      const name = button.dataset.panel;
      if (openName === name) closePanel();
      else openPanel(name);
    });
  }

  // Escape is handled once in main.js, which already yields to an open modal
  // and to the settings drawer; a second listener here closed the panel behind
  // a confirm dialog as well.

  // players report their real state from their own origin; that is what opens
  // the pause control and what its label follows
  window.addEventListener("message", onPlayerMessage);
}

export function currentPanel() {
  return openName;
}

/* Removing a child of #panelHost unmounts its iframe, which stops playback, so
   the music panel is taken out of the way instead of out of the DOM. */
function clearHost() {
  for (const child of Array.from(panelHost.children)) {
    if (child !== musicHost) child.remove();
  }
}

function syncRail() {
  for (const button of $$(".rail-btn")) {
    button.setAttribute("aria-expanded", button.dataset.panel === openName ? "true" : "false");
  }
}

function showMusicPanel() {
  if (!musicPanelEl) {
    musicPanelEl = buildMusicPanel();
    musicHost.append(musicPanelEl);
  }
  musicHost.dataset.active = "true";
  musicHost.removeAttribute("inert");
  musicHost.setAttribute("aria-hidden", "false");
  openName = "music";
  panelHost.dataset.open = "music";
  syncRail();
  // a reopened panel keeps its player, so ask it where it stands again
  if (playerFrame && playerKind) askPlayerState(playerKind);
  renderNowPlaying();
}

function parkMusic() {
  if (!musicHost) return;
  delete musicHost.dataset.active;
  musicHost.setAttribute("inert", "");
  musicHost.setAttribute("aria-hidden", "true");
}

function destroyMusicPanel() {
  if (musicPanelEl) {
    musicPanelEl.remove();
    musicPanelEl = null;
  }
  musicBodies = null;
  musicTabs = null;
}

function musicIsMounted() {
  return !!(musicPanelEl && state.music.custom.some((item) => item.id === state.music.active));
}

/* Leaving the music panel parks a mounted player so the song keeps going, and
   throws the panel away when it holds nothing to play. */
function leaveMusic() {
  if (!musicIsMounted()) destroyMusicPanel();
  parkMusic();
}

export function openPanel(name) {
  if (!panelHost) return;
  if (name === "music") {
    if (openName !== "music") clearHost();
    showMusicPanel();
    return;
  }
  if (name !== "tasks" && name !== "notepad") return;
  if (openName === "music") leaveMusic();
  openName = name;
  panelHost.dataset.open = name;
  clearHost();
  panelHost.append(name === "tasks" ? buildTasksPanel() : buildNotepadPanel());
  syncRail();
  if (name === "notepad") {
    const area = $("#noteArea");
    if (area) setTimeout(() => area.focus(), 120);
  }
  renderNowPlaying();
}

export function closePanel() {
  if (!openName) return;
  const wasMusic = openName === "music";
  openName = null;
  delete panelHost.dataset.open;
  if (wasMusic) leaveMusic();
  clearHost();
  syncRail();
  renderNowPlaying();
  commit();
}

/* ---------- now playing (panel closed) ---------- */

/* Only players that take a bare postMessage command are listed here, and even
   then the button is drawn only after the player has answered a state probe, so
   a dead control can never be shown. SoundCloud's widget is driven with exactly
   this message shape by its own api.js ({method:"pause"}); YouTube takes the
   iframe API command once the embed has enablejsapi=1. Spotify tracks need
   their iframe-api script and ignore naked commands, so they get Stop only. */
const PAUSE_KINDS = ["youtube", "soundcloud"];

let playerKind = null;
let playerReady = false;
let playerFrame = null;
let playerLive = false; // in a state where pause/resume actually does something
let playerPosition = 0;
let lastProbe = 0;

function playerKindFromOrigin(origin) {
  let host = "";
  try {
    host = new URL(origin).hostname;
  } catch {
    return null;
  }
  if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) return "youtube";
  if (host.endsWith("soundcloud.com")) return "soundcloud";
  return null;
}

/* Both players report state to the parent: YouTube with infoDelivery.playerState,
   SoundCloud with an isPaused reply. Only those reports move the button. */
function onPlayerMessage(event) {
  const kind = playerKindFromOrigin(event.origin);
  if (!kind || kind !== playerKind) return;
  let data = event.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return;
    }
  }
  if (!data || typeof data !== "object") return;
  // -1 unstarted, 0 ended, 5 cued: a pause there does nothing, so no button
  let paused = null;
  let live = null;
  if (kind === "youtube" && data.info && typeof data.info.playerState === "number") {
    const ps = data.info.playerState;
    paused = ps === 2;
    live = ps === 1 || ps === 2 || ps === 3;
  } else if (kind === "soundcloud" && data.method === "isPaused" && typeof data.value === "boolean") {
    paused = data.value;
    live = paused || playerPosition > 0;
  } else if (kind === "soundcloud" && data.method === "getPosition" && typeof data.value === "number") {
    playerPosition = data.value;
    paused = playerPaused;
    live = playerPaused || playerPosition > 0;
  }
  if (paused === null || live === null) return;
  const changed = !playerReady || paused !== playerPaused || live !== playerLive;
  playerReady = true;
  playerPaused = paused;
  playerLive = live;
  if (changed) renderNowPlaying();
}

function askPlayerState(kind = playerKind) {
  if (!playerFrame || !playerFrame.contentWindow || !kind) return;
  const win = playerFrame.contentWindow;
  if (kind === "youtube") {
    win.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
    return;
  }
  win.postMessage(JSON.stringify({ method: "isPaused" }), "*");
  win.postMessage(JSON.stringify({ method: "getPosition" }), "*");
}

/* Armed with the frame itself: the embed is built before its panel is attached,
   so looking it up in musicHost there would find nothing. Until the player
   answers, the pill shows only Stop. */
function armPlayer(frame, kind) {
  playerFrame = frame || null;
  playerKind = kind;
  playerReady = false;
  playerPaused = false;
  playerLive = false;
  playerPosition = 0;
  if (!playerFrame) return;
  const ask = () => askPlayerState(kind);
  playerFrame.addEventListener("load", ask);
  setTimeout(ask, 700);
  setTimeout(ask, 2200);
}

function sendPlayerCommand(kind, play) {
  const frame = playerFrame || (musicHost && musicHost.querySelector("iframe"));
  if (!frame || !frame.contentWindow) return false;
  let message = null;
  if (kind === "youtube") message = JSON.stringify({ event: "command", func: play ? "playVideo" : "pauseVideo", args: [] });
  else if (kind === "spotify") message = JSON.stringify({ command: play ? "play" : "pause" });
  else if (kind === "soundcloud") message = JSON.stringify({ method: play ? "play" : "pause" });
  if (!message) return false;
  frame.contentWindow.postMessage(message, "*");
  return true;
}

function stopMusic() {
  state.music.active = null;
  playerPaused = false;
  playerReady = false;
  playerLive = false;
  playerKind = null;
  playerFrame = null;
  commit({ immediate: true });
  destroyMusicPanel();
  parkMusic();
  if (openName === "music") {
    openName = null;
    delete panelHost.dataset.open;
    syncRail();
  }
  renderNowPlaying();
}

function renderNowPlaying() {
  if (!nowPlayingEl) return;
  const active = state.music.custom.find((item) => item.id === state.music.active);
  // only offer the control while a player is actually mounted in this session
  if (!active || !musicPanelEl || openName === "music") {
    nowPlayingEl.hidden = true;
    nowPlayingEl.replaceChildren();
    return;
  }

  // a player behind a closed panel posts no events of its own, so ask it now
  // and then; the button appears as soon as its answer says the command works
  if (PAUSE_KINDS.includes(active.kind) && !playerLive && playerFrame && Date.now() - lastProbe > 700) {
    lastProbe = Date.now();
    askPlayerState(active.kind);
  }

  const card = el("div", { class: "np-card" });
  const open = el("button", {
    class: "np-open",
    type: "button",
    title: `${active.title} — open the music panel`,
    "aria-label": `Now playing: ${active.title}. Open the music panel.`,
    onclick: () => openPanel("music"),
  });
  open.append(el("span", { class: "np-icon", html: icon("music") }));
  open.append(el("span", { class: "np-title", text: active.title }));
  card.append(open);

  // only once the player has proved it hears us AND is in a state where the
  // command bites, so this is never a dead button
  if (PAUSE_KINDS.includes(active.kind) && playerReady && playerLive) {
    card.append(
      el("button", {
        class: "np-btn",
        type: "button",
        "aria-label": playerPaused ? "Resume the track" : "Pause the track",
        title: playerPaused ? "Resume" : "Pause",
        html: icon(playerPaused ? "play" : "pause"),
        onclick: () => {
          // the label follows the player's own report, never the click
          if (!sendPlayerCommand(active.kind, playerPaused)) return;
          setTimeout(() => askPlayerState(active.kind), 500);
        },
      })
    );
  }

  card.append(
    el("button", {
      class: "np-btn np-stop",
      type: "button",
      "aria-label": "Stop the track",
      title: "Stop",
      html: icon("x"),
      onclick: stopMusic,
    })
  );

  nowPlayingEl.hidden = false;
  nowPlayingEl.replaceChildren(card);
}

/* ---------- phone sheets: swipe the header down to dismiss ---------- */

/* Only the header drags, so the body keeps its own scrolling and the controls
   inside it keep their taps. A short drag springs back; past the threshold, or
   on a quick flick, the sheet slides away and closes. Desktop panels are not
   sheets, so the gesture does nothing there. */
const SHEET_DISMISS_PX = 110;
const SHEET_FLICK_PX_PER_MS = 0.55;
const SHEET_DRAG_START_PX = 6;

function attachSheetSwipe(panel, head) {
  const isSheet = () => window.matchMedia("(max-width: 720px)").matches;
  let drag = null;

  function detach() {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", cancel);
  }

  function reset() {
    panel.style.transition = "";
    panel.style.transform = "";
    panel.style.opacity = "";
  }

  function snapBack() {
    panel.style.transition = "transform 0.24s var(--ease), opacity 0.24s var(--ease)";
    panel.style.transform = "translateY(0px)";
    panel.style.opacity = "";
    setTimeout(reset, 260);
  }

  function dismiss() {
    const height = panel.offsetHeight || 320;
    panel.style.transition = "transform 0.2s ease-out, opacity 0.2s ease-out";
    panel.style.transform = `translateY(${height}px)`;
    panel.style.opacity = "0";
    setTimeout(() => {
      // a parked music panel is reused, so it must not keep the exit transform
      reset();
      if (panel.isConnected) closePanel();
    }, 200);
  }

  function start(event) {
    if (!isSheet() || !event.isPrimary || event.button > 0) return;
    if (event.target.closest("button, a, input, select, textarea, [role='tab']")) return;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      lastY: event.clientY,
      lastTime: performance.now(),
      travel: 0,
      velocity: 0,
      moving: false,
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
  }

  function move(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.y;
    const dx = event.clientX - drag.x;

    if (!drag.moving) {
      if (Math.abs(dy) < SHEET_DRAG_START_PX && Math.abs(dx) < SHEET_DRAG_START_PX) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        // sideways: the user meant to swipe something else
        detach();
        drag = null;
        return;
      }
      drag.moving = true;
      panel.getAnimations().forEach((animation) => animation.cancel());
      panel.style.transition = "none";
    }

    const now = performance.now();
    drag.velocity = (event.clientY - drag.lastY) / Math.max(1, now - drag.lastTime);
    drag.lastY = event.clientY;
    drag.lastTime = now;
    drag.travel = Math.max(0, dy);
    panel.style.transform = `translateY(${drag.travel}px)`;
    panel.style.opacity = String(Math.max(0.4, 1 - drag.travel / (panel.offsetHeight || 320)));
  }

  function finish(event) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const { moving, travel, velocity } = drag;
    detach();
    drag = null;
    if (!moving) return;
    const flicked = travel > 36 && velocity > SHEET_FLICK_PX_PER_MS;
    if (travel > SHEET_DISMISS_PX || flicked) dismiss();
    else snapBack();
  }

  function cancel() {
    if (!drag) return;
    const moving = drag.moving;
    detach();
    drag = null;
    if (moving) snapBack();
  }

  head.addEventListener("pointerdown", start);
}

function panelShell({ title, iconName, body, foot = null, tabs = null }) {
  const panel = el("div", { class: "panel", role: "dialog", "aria-label": title });
  const head = el("div", { class: "panel-head" });
  const iconWrap = el("span", { class: "panel-icon" });
  iconWrap.innerHTML = icon(iconName);
  head.append(iconWrap, el("div", { class: "panel-title", text: title }), el("div", { class: "spacer" }));
  head.append(
    el("button", {
      class: "panel-close",
      type: "button",
      "aria-label": "Close panel",
      html: icon("x"),
      onclick: closePanel,
    })
  );
  panel.append(head);
  attachSheetSwipe(panel, head);
  if (tabs) panel.append(tabs);
  const bodyWrap = el("div", { class: "panel-body" });
  if (typeof body === "string") bodyWrap.innerHTML = body;
  else bodyWrap.append(body);
  panel.append(bodyWrap);
  if (foot) {
    const footWrap = el("div", { class: "panel-foot" });
    footWrap.append(foot);
    panel.append(footWrap);
  }
  return panel;
}

/* ============================================================
   Tasks
   ============================================================ */

function buildTasksPanel() {
  const body = el("div", { class: "task-list", id: "taskList" });
  renderTaskList(body);

  const add = el("button", {
    class: "task-add",
    type: "button",
    html: `${icon("plus")}<span>Add Task</span>`,
    onclick: () => {
      addTask();
      renderTaskList($("#taskList"));
      const inputs = $$(".task-text");
      if (inputs.length) inputs[inputs.length - 1].focus();
    },
  });

  const doneCount = state.tasks.filter((t) => t.done && t.text.trim()).length;
  const totalCount = state.tasks.filter((t) => t.text.trim() || t.subtasks.length).length;
  const foot = el("div", { class: "task-meta" });
  foot.append(
    el("span", { text: totalCount ? `${doneCount} of ${totalCount} done` : "No tasks yet" }),
    el("button", {
      class: "btn sm ghost",
      type: "button",
      text: "Clear completed",
      onclick: () => {
        state.tasks = state.tasks.filter((task) => !task.done || !task.text.trim());
        if (!state.tasks.length) addTask();
        commit({ immediate: true });
        renderTaskList($("#taskList"));
        syncTaskFooter();
        renderAll();
      },
    })
  );

  const wrapper = el("div", {}, []);
  wrapper.append(body, add);

  return panelShell({ title: "Tasks", iconName: "tasks", body: wrapper, foot });
}

function syncTaskFooter() {
  const foot = $(".panel-foot .task-meta");
  if (!foot) return;
  const doneCount = state.tasks.filter((t) => t.done && t.text.trim()).length;
  const totalCount = state.tasks.filter((t) => t.text.trim() || t.subtasks.length).length;
  foot.firstElementChild.textContent = totalCount ? `${doneCount} of ${totalCount} done` : "No tasks yet";
}

function renderTaskList(container) {
  if (!container) return;
  container.innerHTML = "";

  state.tasks.forEach((task, index) => {
    container.append(taskRow(task, index));
  });

  if (!state.tasks.length) {
    container.append(el("div", { class: "task-empty", text: "Add your first task with the button below." }));
  }
}

function taskRow(task, index) {
  const row = el("div", {
    class: `task-row ${task.done ? "done" : ""} ${
      state.ui.selectedTaskId === task.id ? "selected" : ""
    }`.trim(),
    dataset: { id: task.id, index: String(index) },
    draggable: "true",
  });

  const grip = el("button", { class: "task-grip", type: "button", "aria-label": "Reorder task", html: icon("grip") });

  const select = el("button", {
    class: "task-select-btn",
    type: "button",
    "aria-pressed": state.ui.selectedTaskId === task.id ? "true" : "false",
    "aria-label": "Use this task for Task ETA mode",
    title: "Set as current task",
    html: icon("target"),
    onclick: (event) => {
      event.stopPropagation();
      state.ui.selectedTaskId = state.ui.selectedTaskId === task.id ? null : task.id;
      commit({ immediate: true });
      renderTaskList($("#taskList"));
      renderAll();
    },
  });

  const check = el("button", {
    class: "task-check",
    type: "button",
    role: "checkbox",
    "aria-checked": task.done ? "true" : "false",
    "aria-label": "Mark task complete",
    html: icon("check"),
    onclick: async (event) => {
      event.stopPropagation();
      task.done = !task.done;
      check.setAttribute("aria-checked", task.done ? "true" : "false");
      row.classList.toggle("done", task.done);
      await logTaskCompletion(task.id, task.done);
      if (task.done && state.settings.taskMode && state.settings.taskBreak && state.ui.selectedTaskId === task.id) {
        timer.setPhase("short", { autostart: state.settings.continuousTimer });
      }
      commit({ immediate: true });
      syncTaskFooter();
      renderAll();
    },
  });

  const emojiBtn = task.emoji
    ? el("button", {
        class: "task-emoji",
        type: "button",
        "aria-label": "Change task emoji",
        text: task.emoji,
        onclick: (event) => {
          event.stopPropagation();
          openEmojiPicker(task, row);
        },
      })
    : null;

  const main = el("div", { class: "task-main" });
  const line = el("div", { class: "task-line" });

  const input = el("input", {
    class: "task-text",
    type: "text",
    value: task.text,
    placeholder: "Type your priority",
    maxlength: "140",
    "aria-label": "Task name",
  });
  input.addEventListener("input", () => {
    task.text = input.value;
    commit();
    syncTaskFooter();
  });
  input.addEventListener("blur", () => {
    commit({ immediate: true });
    syncTaskFooter();
    renderAll();
  });

  const etaWrap = el("div", { class: "task-eta-wrap" });
  const eta = el("input", {
    class: "task-eta",
    type: "number",
    min: "0",
    max: "480",
    step: "5",
    value: task.eta ? String(task.eta) : "",
    placeholder: "—",
    "aria-label": "Task estimate in minutes",
    title: "Estimated minutes (used by Task ETA mode)",
  });
  eta.addEventListener("input", () => {
    task.eta = clamp(Number(eta.value) || 0, 0, 480);
    commit();
  });
  eta.addEventListener("blur", () => {
    commit({ immediate: true });
    timer.syncDurations();
  });
  etaWrap.append(eta, el("span", { text: "min" }));

  const actions = el("button", {
    class: "task-actions-btn",
    type: "button",
    "aria-label": "Task actions",
    html: icon("kebab"),
    onclick: (event) => {
      event.stopPropagation();
      openMenu(event.currentTarget, [
        {
          label: "Add subtask",
          icon: "sub",
          onClick: () => {
            const sub = { id: uid("sub"), text: "", done: false };
            task.subtasks.push(sub);
            commit({ immediate: true });
            renderTaskList($("#taskList"));
            const list = $(`.task-row[data-id="${task.id}"] .subtasks`);
            if (list) {
              const inputs = list.querySelectorAll("input");
              if (inputs.length) inputs[inputs.length - 1].focus();
            }
          },
        },
        {
          label: state.ui.selectedTaskId === task.id ? "Clear current task" : "Set as current task",
          icon: "target",
          onClick: () => {
            state.ui.selectedTaskId = state.ui.selectedTaskId === task.id ? null : task.id;
            commit({ immediate: true });
            renderTaskList($("#taskList"));
            renderAll();
          },
        },
        {
          label: "Set estimate…",
          icon: "clock",
          onClick: async () => {
            const value = await promptDialog({
              title: "Task estimate",
              message: "Estimated minutes for this task. Used by Task ETA mode.",
              label: "Minutes",
              value: task.eta ? String(task.eta) : "",
              placeholder: "25",
              confirmLabel: "Save",
            });
            if (value == null) return;
            task.eta = clamp(Number(value) || 0, 0, 480);
            commit({ immediate: true });
            renderTaskList($("#taskList"));
            timer.syncDurations();
          },
        },
        {
          label: "Choose emoji",
          icon: "sparkles",
          onClick: () => openEmojiPicker(task, row),
        },
        "-",
        { label: "Duplicate", icon: "copy", onClick: () => { duplicateTask(task.id); renderTaskList($("#taskList")); renderAll(); } },
        {
          label: "Delete task",
          icon: "trash",
          danger: true,
          onClick: () => {
            removeTask(task.id);
            renderTaskList($("#taskList"));
            syncTaskFooter();
            renderAll();
          },
        },
      ]);
    },
  });

  if (emojiBtn) line.append(emojiBtn);
  line.append(input, etaWrap, select, actions);
  main.append(line);

  if (task.subtasks.length) {
    const subs = el("div", { class: "subtasks" });
    task.subtasks.forEach((sub) => subs.append(subtaskRow(task, sub)));
    main.append(subs);
  }

  row.append(grip, check, main);

  // selection by clicking the row background
  row.addEventListener("click", (event) => {
    if (event.target.closest("input, button")) return;
    state.ui.selectedTaskId = state.ui.selectedTaskId === task.id ? null : task.id;
    commit({ immediate: true });
    renderTaskList($("#taskList"));
    renderAll();
  });

  // drag and drop
  row.addEventListener("dragstart", (event) => {
    row.classList.add("dragging");
    event.dataTransfer.setData("text/plain", String(index));
    event.dataTransfer.effectAllowed = "move";
  });
  row.addEventListener("dragend", () => {
    row.classList.remove("dragging");
    $$(".task-row").forEach((node) => node.classList.remove("dragover"));
  });
  row.addEventListener("dragover", (event) => {
    event.preventDefault();
    row.classList.add("dragover");
  });
  row.addEventListener("dragleave", () => row.classList.remove("dragover"));
  row.addEventListener("drop", (event) => {
    event.preventDefault();
    row.classList.remove("dragover");
    const from = Number(event.dataTransfer.getData("text/plain"));
    const to = Number(row.dataset.index);
    if (Number.isNaN(from) || Number.isNaN(to)) return;
    moveTask(from, to);
    renderTaskList($("#taskList"));
    renderAll();
  });

  return row;
}

function subtaskRow(task, sub) {
  const row = el("div", { class: `subtask ${sub.done ? "done" : ""}`.trim() });
  const check = el("button", {
    class: "task-check",
    type: "button",
    role: "checkbox",
    "aria-checked": sub.done ? "true" : "false",
    "aria-label": "Mark subtask complete",
    html: icon("check"),
    onclick: () => {
      sub.done = !sub.done;
      row.classList.toggle("done", sub.done);
      check.setAttribute("aria-checked", sub.done ? "true" : "false");
      commit({ immediate: true });
      if (sub.done) logTaskCompletion(task.id, true);
      renderAll();
    },
  });

  const input = el("input", { type: "text", value: sub.text, placeholder: "Subtask", maxlength: "120", "aria-label": "Subtask" });
  input.addEventListener("input", () => {
    sub.text = input.value;
    commit();
  });
  input.addEventListener("blur", () => commit({ immediate: true }));

  const del = el("button", {
    class: "subtask-del",
    type: "button",
    "aria-label": "Delete subtask",
    html: icon("x"),
    onclick: () => {
      task.subtasks = task.subtasks.filter((item) => item.id !== sub.id);
      commit({ immediate: true });
      renderTaskList($("#taskList"));
    },
  });

  row.append(check, input, del);
  return row;
}

function openEmojiPicker(task, row) {
  const body = el("div", {});
  const grid = el("div", { class: "emoji-grid" });
  for (const emoji of EMOJIS) {
    grid.append(
      el("button", {
        type: "button",
        text: emoji,
        onclick: () => {
          task.emoji = emoji;
          commit({ immediate: true });
          renderTaskList($("#taskList"));
          renderAll();
          closeEmoji();
        },
      })
    );
  }
  body.append(grid);

  import("./overlays.js").then(({ modal }) => {
    const handle = modal({
      title: "Task emoji",
      body,
      actions: [
        {
          label: "Remove emoji",
          variant: "ghost",
          onClick: () => {
            task.emoji = "";
            commit({ immediate: true });
            renderTaskList($("#taskList"));
            renderAll();
          },
        },
        { label: "Done", variant: "primary" },
      ],
    });
    closeEmoji = () => handle && handle.close();
  });
}

let closeEmoji = () => {};

/* ============================================================
   Music + Sounds
   ============================================================ */

const CURATED = [
  { name: "Lofi", query: "lofi hip hop radio beats to relax study to", colors: ["#8a4bff", "#d8499a"] },
  { name: "Rainy Day Lofi", query: "rainy day lofi mix", colors: ["#3a4a6b", "#6b7aa8"] },
  { name: "Paris Café", query: "paris cafe jazz accordion playlist", colors: ["#c96f4a", "#e8b08a"] },
  { name: "Cofus Picks", query: "chill lofi study mix", colors: ["#5b3bd6", "#ffb27a"] },
  { name: "Relaxing Piano", query: "relaxing piano music study", colors: ["#4a6b5a", "#a8d8c0"] },
  { name: "Video Game Music", query: "video game music lofi mix", colors: ["#ff2d95", "#00e5ff"] },
  { name: "Jazzhop", query: "jazzhop mix study", colors: ["#b08a5a", "#e0c090"] },
  { name: "Holiday Lofi", query: "holiday lofi christmas mix", colors: ["#e63946", "#2a9d8f"] },
];

/* All three tabs stay mounted and are only shown/hidden: rebuilding the panel
   would reload the player iframe and cut the music off mid-song. One table
   drives the buttons, the bodies and their order, so adding a tab cannot leave
   the lists out of step. */
const MUSIC_TABS = {
  sounds: { label: "Sounds", render: renderSoundsTab },
  music: { label: "My Music", render: renderMyMusic },
  library: { label: "Playlist Library", render: renderPlaylistLibrary },
};

function showMusicTab(key) {
  musicTab = key;
  state.ui.musicTab = key;
  commit();
  if (!musicBodies) return;
  for (const name of Object.keys(MUSIC_TABS)) {
    musicBodies[name].hidden = name !== key;
    musicTabs[name].setAttribute("aria-selected", name === key ? "true" : "false");
  }
}

function refreshMusicBody(key) {
  const body = musicBodies && musicBodies[key];
  if (!body) return;
  body.replaceChildren();
  MUSIC_TABS[key].render(body);
}

function buildMusicPanel() {
  musicTab = MUSIC_TABS[state.ui.musicTab] ? state.ui.musicTab : "library";

  const tabs = el("div", { class: "panel-tabs", role: "tablist" });
  const body = el("div", {});
  musicTabs = {};
  musicBodies = {};

  for (const [key, tab] of Object.entries(MUSIC_TABS)) {
    const button = el("button", {
      class: "panel-tab",
      type: "button",
      role: "tab",
      text: tab.label,
      "aria-selected": musicTab === key ? "true" : "false",
      onclick: () => showMusicTab(key),
    });
    musicTabs[key] = button;
    tabs.append(button);

    const tabBody = el("div");
    tab.render(tabBody);
    tabBody.hidden = key !== musicTab;
    musicBodies[key] = tabBody;
    body.append(tabBody);
  }

  return panelShell({ title: "Music & Sounds", iconName: "music", body, tabs });
}

function renderSoundsTab(container) {
  const filters = el("div", { class: "sound-filters" });
  for (const cat of SOUND_CATEGORIES) {
    filters.append(
      el("button", {
        class: "chip",
        type: "button",
        text: cat,
        "aria-pressed": soundCategory === cat ? "true" : "false",
        onclick: () => {
          soundCategory = cat;
          state.ui.soundCategory = cat;
          commit();
          refreshMusicBody("sounds");
        },
      })
    );
  }
  container.append(filters);

  const list = el("div", { class: "sound-list" });
  // toggles update in place, so the empty-state hint has to move with them
  const hint = el("div", {
    class: "panel-note center",
    style: { paddingTop: "10px" },
    text: "Tap an emoji to layer a soundscape. Everything can play at once.",
  });
  hint.hidden = state.sounds.active.length > 0;
  const sounds = soundCategory === "All" ? SOUNDS : SOUNDS.filter((s) => s.cat === soundCategory);

  for (const sound of sounds) {
    const active = state.sounds.active.includes(sound.id);
    const row = el("div", { class: `sound-row ${active ? "active" : ""}`.trim() });
    const volume = typeof state.sounds.volumes[sound.id] === "number" ? state.sounds.volumes[sound.id] : 0.45;

    const toggle = el("button", {
      class: "sound-toggle",
      type: "button",
      text: sound.emoji,
      "aria-pressed": active ? "true" : "false",
      "aria-label": `${active ? "Stop" : "Play"} ${sound.name}`,
      title: sound.name,
      onclick: () => {
        toggleSound(sound.id);
        const on = state.sounds.active.includes(sound.id);
        toggle.setAttribute("aria-pressed", on ? "true" : "false");
        toggle.setAttribute("aria-label", `${on ? "Stop" : "Play"} ${sound.name}`);
        row.classList.toggle("active", on);
        hint.hidden = state.sounds.active.length > 0;
      },
    });

    const name = el("span", { class: "sound-name", text: sound.name, title: sound.name });

    const vol = el("div", { class: "sound-vol" });
    const range = el("input", {
      class: "range",
      type: "range",
      min: "0",
      max: "100",
      value: String(Math.round(volume * 100)),
      "aria-label": `${sound.name} volume`,
    });
    range.addEventListener("input", () => {
      const value = Number(range.value) / 100;
      state.sounds.volumes[sound.id] = value;
      audio.volumeMemory[sound.id] = value;
      if (state.sounds.active.includes(sound.id)) audio.setVolume(sound.id, value);
      commit();
    });
    vol.append(range);

    row.append(toggle, name, vol);
    list.append(row);
  }

  container.append(list);

  const master = el("div", { class: "sound-master" });
  const masterIcon = el("span", { class: "label", text: "Volume" });
  const masterRange = el("input", {
    class: "range",
    type: "range",
    min: "0",
    max: "100",
    value: String(Math.round((audio.masterVolume ?? 1) * 100)),
    "aria-label": "Master volume",
  });
  masterRange.addEventListener("input", () => {
    audio.setMasterVolume(Number(masterRange.value) / 100);
    commit();
  });
  master.append(masterIcon, masterRange);
  container.append(master, hint);
}

function toggleSound(id) {
  const active = state.sounds.active.includes(id);
  if (active) {
    audio.stop(id);
    state.sounds.active = state.sounds.active.filter((item) => item !== id);
  } else {
    const volume = typeof state.sounds.volumes[id] === "number" ? state.sounds.volumes[id] : 0.45;
    const ok = audio.start(id, volume);
    if (!ok) {
      toast("Your browser blocked audio. Try clicking again.", { iconName: "volume" });
      return;
    }
    state.sounds.active = [...state.sounds.active, id];
  }
  commit({ immediate: true });
}

function renderPlaylistLibrary(container) {
  container.append(
    el("div", {
      class: "panel-note",
      text: "Curated playlists open on YouTube in a new tab. Paste any link under My Music to embed it right here.",
    })
  );

  const grid = el("div", { class: "playlist-grid" });
  for (const playlist of CURATED) {
    const card = el("button", {
      class: "playlist-card",
      type: "button",
      onclick: () => {
        window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(playlist.query)}`, "_blank", "noopener");
      },
      title: `Open ${playlist.name} on YouTube`,
    });
    card.style.background = `linear-gradient(145deg, ${playlist.colors[0]}, ${playlist.colors[1]})`;
    card.append(el("span", { class: "pl-name", text: playlist.name }));
    card.append(el("span", { class: "pl-tag", text: "YouTube ↗" }));
    grid.append(card);
  }
  container.append(grid);
}

/* YouTube only accepts remote commands once the player is embedded through its
   JS API, which the now-playing pause button relies on. */
function playerSrc(item) {
  if (item.kind !== "youtube" || item.src.includes("enablejsapi=")) return item.src;
  return `${item.src}${item.src.includes("?") ? "&" : "?"}enablejsapi=1`;
}

function renderMyMusic(container) {
  container.append(
    el("div", {
      class: "panel-note",
      text: "No account needed. Paste a YouTube video or playlist, Spotify, SoundCloud or Apple Music link and it plays inline.",
    })
  );

  const row = el("div", { class: "music-link-row" });
  const input = el("input", {
    class: "input",
    type: "url",
    placeholder: "https://youtube.com/…",
    "aria-label": "Paste a music link",
  });
  const addBtn = el("button", {
    class: "btn primary sm",
    type: "button",
    text: "Add",
    onclick: () => {
      const embed = toEmbed(input.value);
      if (!embed) {
        toast("That link is not a YouTube, Spotify, SoundCloud or Apple Music link.", { iconName: "info" });
        return;
      }
      const item = {
        id: uid("pl"),
        url: input.value.trim(),
        src: embed.src,
        kind: embed.kind,
        title: parseLinkName(input.value),
      };
      state.music.custom.unshift(item);
      state.music.active = item.id;
      playerPaused = false;
      commit({ immediate: true });
      refreshMusicBody("music");
    },
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") addBtn.click();
  });
  row.append(input, addBtn);
  container.append(row);

  if (state.music.custom.length) {
    const list = el("div", { class: "custom-pl-list", style: { marginTop: "10px" } });
    for (const item of state.music.custom) {
      const line = el("div", { class: "custom-pl" });
      line.append(el("span", { class: "pl-icon", text: "🎵" }));
      line.append(el("span", { class: "pl-title", text: item.title, title: item.url }));
      line.append(
        el("button", {
          type: "button",
          "aria-label": "Play",
          html: icon("play"),
          onclick: () => {
            state.music.active = item.id;
            playerPaused = false;
            commit({ immediate: true });
            refreshMusicBody("music");
          },
        })
      );
      line.append(
        el("button", {
          type: "button",
          "aria-label": "Remove",
          html: icon("x"),
          onclick: () => {
            state.music.custom = state.music.custom.filter((entry) => entry.id !== item.id);
            if (state.music.active === item.id) state.music.active = null;
            commit({ immediate: true });
            refreshMusicBody("music");
          },
        })
      );
      list.append(line);
    }
    container.append(list);
  }

  const active = state.music.custom.find((item) => item.id === state.music.active);
  if (active) {
    const head = el("div", { class: "music-embed-head" });
    head.append(el("span", { text: active.title }), el("span", { class: "spacer" }));
    const embed = el("div", { class: "music-embed" });
    embed.innerHTML = `<iframe src="${playerSrc(active)}" title="Music player" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    container.append(head, embed);
    armPlayer(embed.querySelector("iframe"), active.kind);
    container.append(
      el("div", {
        class: "panel-note",
        style: { paddingTop: "8px" },
        text: "Some tracks block embedding. If it stays blank, open the link directly.",
      })
    );
  } else {
    container.append(
      el("div", { class: "panel-note center", style: { paddingTop: "16px" }, text: "Add a link above to load a player." })
    );
  }
}

/* ============================================================
   Notepad
   ============================================================ */

function buildNotepadPanel() {
  const wrap = el("div", { class: "notepad-wrap" });
  const stats = el("div", { class: "note-stats" });
  const words = el("span", { text: `${countWords(state.note)} words` });
  const chars = el("span", { text: `${state.note.length} characters` });
  stats.append(words, chars);

  const area = el("textarea", {
    class: "note-area",
    id: "noteArea",
    placeholder: "Captured thoughts, reminders, anything that can wait until after this session.",
    spellcheck: "true",
  });
  area.value = state.note;

  const updateStats = () => {
    words.textContent = `${countWords(area.value)} words`;
    chars.textContent = `${area.value.length} characters`;
  };

  area.addEventListener("input", () => {
    state.note = area.value;
    updateStats();
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => commit(), 350);
  });
  area.addEventListener("blur", () => commit({ immediate: true }));

  const foot = el("div", { class: "task-meta" });
  foot.append(
    el("span", { text: "Autosaved in this browser" }),
    el("button", {
      class: "btn sm ghost",
      type: "button",
      text: "Clear note",
      onclick: async () => {
        const ok = await confirmDialog({
          title: "Clear the note?",
          message: "This removes the note from this browser. It cannot be undone.",
          confirmLabel: "Clear note",
          danger: true,
        });
        if (!ok) return;
        state.note = "";
        area.value = "";
        updateStats();
        commit({ immediate: true });
      },
    })
  );

  wrap.append(stats, area);
  return panelShell({ title: "Notepad", iconName: "note", body: wrap, foot });
}

function countWords(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
