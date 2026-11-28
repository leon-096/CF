/* ============================================================
   Cofus — small utilities (DOM, time, ids, storage)
   ============================================================ */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export const lerp = (a, b, t) => a + (b - a) * t;

export const pad2 = (n) => String(Math.floor(n)).padStart(2, "0");

export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "html") node.innerHTML = value;
    else if (key === "text") node.textContent = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "style" && typeof value === "object") Object.assign(node.style, value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in node && key !== "list") {
      node[key] = value;
    } else {
      node.setAttribute(key, value);
    }
  }
  for (const child of [].concat(children)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** seconds -> "MM:SS" (or "H:MM:SS" when >= 1h) */
export function fmtClock(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) return `${hours}:${pad2(mins)}:${pad2(secs)}`;
  return `${pad2(mins)}:${pad2(secs)}`;
}

/** seconds -> "1h 20m" / "12m" / "0s" */
export function fmtDuration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s === 0) return "0s";
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const out = [];
  if (hours) out.push(`${hours}h`);
  if (mins) out.push(`${mins}m`);
  if (!hours && secs) out.push(`${secs}s`);
  return out.join(" ");
}

/** 1500 -> "25:00" for input fields in minutes */
export const toMin = (seconds) => Math.round(seconds / 60);
export const fromMin = (minutes) => clamp(Math.round(Number(minutes) || 0), 0, 600) * 60;

export function fmtTimeOfDay(date, { h24 = false, seconds = false } = {}) {
  let h = date.getHours();
  const m = pad2(date.getMinutes());
  const s = pad2(date.getSeconds());
  let suffix = "";
  if (!h24) {
    suffix = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
  }
  const hh = h24 ? pad2(h) : String(h);
  return `${hh}:${m}${seconds ? `:${s}` : ""}${suffix ? ` ${suffix}` : ""}`;
}

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export const isSameDay = (a, b) => dayKey(a) === dayKey(b);

/** Crockford base32 ULID-style id */
export function uid(prefix = "") {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let time = Date.now();
  let out = "";
  for (let i = 0; i < 10; i++) {
    out = alphabet[time % 32] + out;
    time = Math.floor(time / 32);
  }
  for (let i = 0; i < 16; i++) {
    out += alphabet[Math.floor(Math.random() * 32)];
  }
  return prefix ? `${prefix}-${out}` : out;
}

const PREFIX = "cofus_";

export const storage = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      /* ignore */
    }
  },
  keys() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
    return out;
  },
  clearAll() {
    for (const k of this.keys()) this.remove(k);
  },
};

export function debounce(fn, wait = 200) {
  let t = 0;
  const wrapped = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
  wrapped.flush = (...args) => {
    clearTimeout(t);
    fn(...args);
  };
  return wrapped;
}

export function rafThrottle(fn) {
  let queued = false;
  let lastArgs = null;
  return (...args) => {
    lastArgs = args;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fn(...lastArgs);
    });
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function greetWord(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Burning the midnight oil";
  if (h < 12) return "Good morning";
  if (h < 17) return "Making strides this";
  if (h < 21) return "Winding down this";
  return "Working late this";
}

export const GREETING_TEMPLATES = [
  "Making strides this %day%",
  "Another step forward this %day%",
  "Keeping the momentum this %day%",
  "Glad you're here this %day%",
  "One focus at a time this %day%",
  "Steady progress this %day%",
];

export function greetingFor(name, date = new Date()) {
  const template = GREETING_TEMPLATES[date.getDate() % GREETING_TEMPLATES.length];
  const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][date.getDay()];
  const who = name && name.trim() ? name.trim() : "friend";
  return `${template.replace("%day%", day)}, ${who}?`;
}

export function minutesLeftLabel(seconds) {
  const m = Math.ceil(seconds / 60);
  return `${m} min${m === 1 ? "" : "s"}`;
}

/** Parse a user link into an embeddable URL (YouTube / Spotify / SoundCloud / Apple Music). */
export function toEmbed(url) {
  if (!url) return null;
  let u;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");

  if (host === "youtu.be") {
    const id = u.pathname.slice(1);
    if (id) return { kind: "youtube", src: `https://www.youtube.com/embed/${id}?rel=0` };
  }
  if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
    if (u.pathname === "/playlist") {
      const list = u.searchParams.get("list");
      if (list) return { kind: "youtube", src: `https://www.youtube.com/embed/videoseries?list=${list}&rel=0` };
    }
    const v = u.searchParams.get("v");
    const list = u.searchParams.get("list");
    if (v && list) return { kind: "youtube", src: `https://www.youtube.com/embed/${v}?list=${list}&rel=0` };
    if (v) return { kind: "youtube", src: `https://www.youtube.com/embed/${v}?rel=0` };
    const embedMatch = u.pathname.match(/^\/embed\/([\w-]{6,})/);
    if (embedMatch) return { kind: "youtube", src: `https://www.youtube.com/embed/${embedMatch[1]}?rel=0` };
  }
  if (host === "open.spotify.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length >= 2) {
      return { kind: "spotify", src: `https://open.spotify.com/embed/${parts[0]}/${parts[1]}` };
    }
  }
  if (host === "soundcloud.com" || host === "on.soundcloud.com" || host === "m.soundcloud.com") {
    return {
      kind: "soundcloud",
      src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(u.href)}&color=%237c5cff&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&visual=false`,
    };
  }
  if (host === "music.apple.com") {
    return { kind: "apple", src: `https://embed.music.apple.com${u.pathname}${u.search}` };
  }
  return null;
}

export function parseLinkName(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host.includes("spotify")) return "Spotify playlist";
    if (host.includes("youtu")) return "YouTube";
    if (host.includes("soundcloud")) return "SoundCloud";
    if (host.includes("apple")) return "Apple Music";
    return host;
  } catch {
    return "Link";
  }
}
