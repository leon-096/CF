/* ============================================================
   Cofus — theme catalog (96 themes across 7 categories)
   ============================================================ */

import { clamp, pick } from "./util.js";

export const THEME_CATEGORIES = [
  "All",
  "Gradients & Colors",
  "Abstract",
  "Scenic",
  "Nature",
  "Urban",
  "Interior",
  "Animated",
];

/**
 * t(name, category, colors, opts)
 * colors: [primary, secondary, warm accent, deep accent]
 * opts: { variant, animate, photo, photoFocus, photoPhone }
 * photo: a sharp backdrop shown in ambient mode instead of the soft gradient.
 * photoFocus: background-position for that photo on wide viewports.
 * photoPhone: background-position used on phones, where the scene is zoomed in
 * so the foreground sits above the dock instead of being squeezed into the last
 * strip of screen. Scenes whose subject is off-centre set their own x.
 */
const t = (name, cat, colors, opts = {}) => ({
  id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  name,
  cat,
  colors,
  variant: opts.variant || "mesh",
  animate: opts.variant === "aurora" || !!opts.animate,
  photo: opts.photo || null,
  photoFocus: opts.photoFocus || "50% 50%",
  photoPhone: opts.photoPhone || "50% 78%",
});

/* Sharp photographic backdrops used by ambient mode. WebP at q70 keeps the
   scenes crisp at half the bytes of the JPEGs they replaced. */
const SCENE = (name) => `assets/ambient/${name}.webp`;
const FOREST_SCENE = SCENE("deep-forest");
const RETREAT_SCENE = SCENE("forest-retreat");
const WISDOM_SCENE = SCENE("wisdom-forest");
const COUNTRYSIDE_MORNING_SCENE = SCENE("countryside-morning");
const COUNTRYSIDE_NIGHT_SCENE = SCENE("countryside-night");
const REEF_SCENE = SCENE("underwater-reef");
const SAFARI_SCENE = SCENE("safari-sunset");
const LAKE_SCENE = SCENE("lake-path");
const FALL_PARK_SCENE = SCENE("fall-park");

export const THEMES = [
  /* ---------- Gradients & Colors (24) ---------- */
  t("Thermal", "Gradients & Colors", ["#8a4bff", "#d8499a", "#ffb27a", "#4a1f8f"]),
  t("Cotton", "Gradients & Colors", ["#a8c8ff", "#f5b8d8", "#c3a8ff", "#6a7ab8"]),
  t("Autumn", "Gradients & Colors", ["#e07a3f", "#c0392b", "#f2b544", "#7a3b1f"]),
  t("Horizon", "Gradients & Colors", ["#ff9d6c", "#7b5cff", "#ffd6a5", "#3b2a6b"]),
  t("Popsicle", "Gradients & Colors", ["#ff5f8f", "#7ce0ff", "#b78cff", "#ffd166"]),
  t("Dusk", "Gradients & Colors", ["#6b5b95", "#b06ab3", "#f5a97f", "#2c2444"]),
  t("Deep Sea", "Gradients & Colors", ["#0f4c81", "#1b8fa8", "#3ecfc0", "#0a2a4a"]),
  t("Ember", "Gradients & Colors", ["#ff6b35", "#c1121f", "#ffb703", "#3a1008"]),
  t("Ribbon", "Gradients & Colors", ["#ff7eb3", "#8e6bff", "#67e8f9", "#3a1f6b"]),
  t("Dune", "Gradients & Colors", ["#d9a066", "#a9714b", "#f2d6a2", "#4a2f1c"]),
  t("Aura Twilight", "Gradients & Colors", ["#8e7bff", "#ff8bd0", "#5b3bd6", "#2a1a4a"]),
  t("Peach Aura Heart", "Gradients & Colors", ["#ffb3a7", "#ff7a9c", "#ffe0b2", "#7a2b46"]),
  t("Light Pink Heart", "Gradients & Colors", ["#ffd1dc", "#ff8fb1", "#ffe8f0", "#8a3a58"], { variant: "radial" }),
  t("Flare", "Gradients & Colors", ["#ff5f6d", "#ffc371", "#ff2d95", "#7a1230"]),
  t("Minimalist Black", "Gradients & Colors", ["#2b2b2b", "#111111", "#4a4a4a", "#050505"], { variant: "linear" }),
  t("Minimalist White", "Gradients & Colors", ["#b0aca6", "#d5d1c9", "#8a8680", "#3a3835"], { variant: "linear" }),
  t("Blue Flare", "Gradients & Colors", ["#1e6bff", "#22d3ee", "#3b3bff", "#0a1a4a"]),
  t("Pink Flare", "Gradients & Colors", ["#ff3d9a", "#ff85c0", "#ffd1e8", "#5a0f35"]),
  t("Rainbow Flare", "Gradients & Colors", ["#ff3d5a", "#ffd23f", "#3ddc97", "#3d7bff"]),
  t("Dark Flare", "Gradients & Colors", ["#6b1f5a", "#b0215a", "#ff7a5c", "#3a0f2e"]),
  t("Heat Map", "Gradients & Colors", ["#ff2d2d", "#ff8f1f", "#ffe03d", "#4a0a0a"]),
  t("Dark Purple Heart", "Gradients & Colors", ["#5b2a86", "#38175a", "#8a5bd6", "#150a24"], { variant: "radial" }),
  t("Light Purple Heart", "Gradients & Colors", ["#c4a8ff", "#e0d0ff", "#a97bff", "#4a2a7a"], { variant: "radial" }),
  t("Grainy Gradient", "Gradients & Colors", ["#6d5bff", "#ff6ba8", "#ffd36b", "#241b3d"], { variant: "grainy" }),

  /* ---------- Abstract (12) ---------- */
  t("Fleur", "Abstract", ["#e86bb5", "#8b5cf6", "#f6c7e5", "#2a1533"]),
  t("Ripple", "Abstract", ["#4fc3f7", "#7c4dff", "#b3e5fc", "#101b3a"]),
  t("Pink Ripple", "Abstract", ["#ff6fa5", "#ff9ec4", "#ffd0e3", "#4a1030"]),
  t("Rainbow Road", "Abstract", ["#ff4d6d", "#ffd166", "#4cc9f0", "#7209b7"]),
  t("Sonar", "Abstract", ["#00e5ff", "#0066ff", "#a0f0ff", "#04122e"]),
  t("Prism", "Abstract", ["#ff5db1", "#5dd6ff", "#8affc1", "#1a1035"]),
  t("Cirrus", "Abstract", ["#b8d8ff", "#e0c8ff", "#9fb8ff", "#2a2350"]),
  t("Pink Silk", "Abstract", ["#ff9ab5", "#e06ba8", "#ffd6e6", "#3d1430"]),
  t("Sunburst", "Abstract", ["#ffb703", "#fb8500", "#ffd670", "#4a2400"], { variant: "radial" }),
  t("Dove", "Abstract", ["#cfd8e3", "#a8b8cc", "#eef2f7", "#2a3240"]),
  t("Lavender", "Abstract", ["#b39ddb", "#9f7aea", "#e0d0ff", "#2c1a4a"]),
  t("CRT", "Abstract", ["#39ff88", "#0fffcf", "#0a3a2a", "#03140f"], { variant: "linear" }),

  /* ---------- Scenic (24) ---------- */
  t("Lofi Clouds", "Scenic", ["#8ea8ff", "#c3b6ff", "#ffd0c0", "#2a2350"]),
  t("Dusk Peak", "Scenic", ["#ff8c69", "#5b4b8a", "#ffc48a", "#1f1836"]),
  t("Tuscan Village", "Scenic", ["#e8a45c", "#c96f4a", "#f5d6a0", "#3a2118"]),
  t("Cotton Candy Sky", "Scenic", ["#ffa8d8", "#a8d8ff", "#ffe0c0", "#3a2450"]),
  t("Morning Sakura", "Scenic", ["#ffc2d8", "#ff9ec4", "#ffe6f0", "#4a1a33"]),
  t("Superbloom", "Scenic", ["#ff8fb1", "#ffd166", "#8bd17c", "#2a1a3d"]),
  t("Winter Cabin", "Scenic", ["#9fc3e0", "#e0eefa", "#6b8fb3", "#16233a"]),
  t("Minimalist Desert", "Scenic", ["#e6c9a8", "#d9a97f", "#f5e5d0", "#3a2a1a"], { variant: "linear" }),
  t("Fuji Convenience", "Scenic", ["#7aa7ff", "#ff9a9e", "#e0f0ff", "#1a2340"]),
  t("Dune Night", "Scenic", ["#3a4a7a", "#5f6fa8", "#c9a06a", "#0a0f22"]),
  t("Austrian Alps", "Scenic", ["#a8d8c8", "#7fb8a8", "#e0f5ec", "#142a26"]),
  t("Tropical River", "Scenic", ["#2ec4b6", "#3a86ff", "#a8ffcf", "#052a2a"]),
  t("Lavender Field", "Scenic", ["#b39ddb", "#e0b3ff", "#ffd6f0", "#2a1a45"]),
  t("Western Town", "Scenic", ["#d98e5a", "#a8553a", "#f5c98a", "#2a1408"]),
  t("Capri Summer", "Scenic", ["#4cc9f0", "#ffd166", "#a8e6ff", "#0a2a45"]),
  t("Golden Gate Fog", "Scenic", ["#c96f4a", "#e8a45c", "#b0c4d8", "#1f1a2a"]),
  t("Dune Sunrise", "Scenic", ["#ffb27a", "#e07a3f", "#ffd6a0", "#3a1f12"]),
  t("Outer Space", "Scenic", ["#2a1a5a", "#5b3bd6", "#8a5cff", "#0a0a1a"], { variant: "aurora" }),
  t("Sakura Street", "Scenic", ["#ffb3d1", "#ff7aa8", "#ffd6e8", "#3a1030"]),
  t("Beach Sunset", "Scenic", ["#ff8c69", "#ffc371", "#5b6bbf", "#2a1a3a"]),
  t("Coastal Breeze", "Scenic", ["#7fd8e8", "#a8e6cf", "#e0f7fa", "#0f2a33"]),
  t("Lake Como Path", "Scenic", ["#7aa88f", "#a8d8c0", "#e0f0e8", "#132a24"], {
    photo: LAKE_SCENE,
    photoFocus: "64% 55%",
    photoPhone: "62% 82%",
  }),
  t("Cofus Hollow", "Scenic", ["#5b3bd6", "#d8499a", "#ffb27a", "#1a0b2e"]),
  t("Fall Central Park", "Scenic", ["#ff9a3c", "#c1440e", "#ffd166", "#2a1206"], { photo: FALL_PARK_SCENE }),

  /* ---------- Nature (7) ---------- */
  t("Countryside Morning", "Nature", ["#a8d8a0", "#f5d6a0", "#c8e6c9", "#1a2a1a"], { photo: COUNTRYSIDE_MORNING_SCENE }),
  t("Toto Forest", "Nature", ["#2d6a4f", "#40916c", "#95d5b2", "#0a1f16"], { photo: FOREST_SCENE }),
  t("Forest Retreat", "Nature", ["#3a5a40", "#588157", "#a3b18a", "#101a12"], { photo: RETREAT_SCENE }),
  t("Countryside Night", "Nature", ["#2a3a4a", "#4a6b7a", "#8fb0c0", "#0a0f16"], { photo: COUNTRYSIDE_NIGHT_SCENE }),
  t("Underwater Reef", "Nature", ["#0a6e8a", "#2ec4b6", "#6ad4e8", "#02141f"], { photo: REEF_SCENE }),
  t("Safari Sunset", "Nature", ["#e07a3f", "#ffc371", "#a8553a", "#2a1408"], { photo: SAFARI_SCENE }),
  t("Wisdom Forest", "Nature", ["#4a6b4f", "#7a9b6f", "#c8d8a8", "#0f1a12"], { photo: WISDOM_SCENE }),

  /* ---------- Urban (7) ---------- */
  t("Lofi Cafe", "Urban", ["#a8896b", "#d9b08c", "#7a5c4a", "#1f1712"]),
  t("Eras", "Urban", ["#9f7aea", "#f5a97f", "#c3b6ff", "#1a1230"]),
  t("Rainy NYC Evening", "Urban", ["#3a4a6b", "#6b7aa8", "#ffb27a", "#0a0f1f"]),
  t("Sunshine Plaza", "Urban", ["#ffd166", "#ff9a3c", "#ffe8b0", "#3a2408"]),
  t("Brooklyn Bridge", "Urban", ["#6b7a8a", "#a8b8c8", "#ffb27a", "#121a24"]),
  t("Cafe Jenesais", "Urban", ["#c96f4a", "#e8b08a", "#f5d6b8", "#241208"]),
  t("Holiday Street", "Urban", ["#e63946", "#2a9d8f", "#ffd166", "#1a0a0a"]),

  /* ---------- Interior (15) ---------- */
  t("Butterfly Conservatory", "Interior", ["#7ac74f", "#ffd166", "#a8e6cf", "#12240f"]),
  t("Cozy Fireplace", "Interior", ["#c1440e", "#e07a3f", "#ffb27a", "#1a0a06"]),
  t("Cozy Kitchen", "Interior", ["#d9a066", "#f5d6a0", "#a9714b", "#241a10"]),
  t("Tokyo Commute", "Interior", ["#5b3bd6", "#ff5f8f", "#4cc9f0", "#120a24"]),
  t("Arcade", "Interior", ["#ff2d95", "#00e5ff", "#ffd166", "#0a0618"]),
  t("Cozy Cabin", "Interior", ["#8a6b4a", "#c9a06a", "#3a2a1f", "#140d08"]),
  t("Sakura Bedroom", "Interior", ["#ffc2d8", "#ff9ec4", "#ffe6e0", "#3a1a28"]),
  t("Seoul Night Cafe", "Interior", ["#2a3a6b", "#ff6b8a", "#ffc48a", "#0a0f22"]),
  t("Dark Academia", "Interior", ["#5a4a3a", "#8a6b4a", "#c9a06a", "#100c08"]),
  t("Lofi Bedroom", "Interior", ["#6b5b8a", "#ffb3c6", "#a89bd6", "#141024"]),
  t("Aquarium Tunnel", "Interior", ["#0a5a8a", "#2ec4b6", "#8ae0ff", "#02121f"]),
  t("First Class", "Interior", ["#3a3a5a", "#6b6b8a", "#d9c9a0", "#0a0a14"]),
  t("Morning Library", "Interior", ["#b08a5a", "#e0c090", "#8a6b4a", "#1a1208"]),
  t("Lush Bedroom", "Interior", ["#4a6b5a", "#8ab89a", "#c8e0d0", "#0c1a14"]),
  t("Driver's Seat", "Interior", ["#3a4a6b", "#ff9a3c", "#4cc9f0", "#060a14"]),

  /* ---------- Animated (7) ---------- */
  t("Lava Lamp", "Animated", ["#ff5f6d", "#ffc371", "#8a2be2", "#1a0a24"], { animate: true }),
  t("Cofus Violet", "Animated", ["#8a4bff", "#d8499a", "#ffb27a", "#150a24"], { animate: true }),
  t("Pastel Lofi", "Animated", ["#b8c0ff", "#ffc8dd", "#bde0fe", "#1a1a33"], { animate: true }),
  t("Sakura", "Animated", ["#ffb3d1", "#ff8fb1", "#ffe0f0", "#2a0f22"], { animate: true }),
  t("Rainy Lofi Cafe", "Animated", ["#6b7aa8", "#a8b8d8", "#ffb27a", "#0a0f1a"], { animate: true }),
  t("Aurora Drift", "Animated", ["#2ec4b6", "#5b3bd6", "#a8ffcf", "#06101a"], { variant: "aurora" }),
  t("Starfield", "Animated", ["#1a1a4a", "#8a5cff", "#4cc9f0", "#04040f"], { animate: true }),
];

export const THEME_BY_ID = new Map(THEMES.map((theme) => [theme.id, theme]));
export const DEFAULT_THEME_ID = "thermal";

/* ---------- colour helpers ---------- */

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function rgbToCss({ r, g, b }) {
  return `rgb(${r}, ${g}, ${b})`;
}

function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const adjust = (c) =>
    clamp(Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount), 0, 255);
  return { r: adjust(r), g: adjust(g), b: adjust(b) };
}

export function themeVars(theme) {
  const c = theme.colors;
  const bg = shade(c[0], -0.82);
  const bg2 = shade(c[1], -0.74);
  return [
    `--t-c1:${c[0]}`,
    `--t-c2:${c[1]}`,
    `--t-c3:${c[2]}`,
    `--t-c4:${c[3]}`,
    `--t-bg:${rgbToCss(bg)}`,
    `--t-bg2:${rgbToCss(bg2)}`,
    `--t-tone-alpha:${toneVeil(theme).toFixed(3)}`,
    `--t-photo:${theme.photoFocus}`,
    `--t-photo-phone:${theme.photoPhone}`,
  ].join(";");
}

/* ---------- legibility ---------- */

const channelToLinear = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = ({ r, g, b }) =>
  0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);

/** Luminance at or below this keeps white copy above 4.5:1. */
const TEXT_BACKDROP_LIMIT = 0.18;
const VEIL_LUMINANCE = 0.004;

/**
 * How bright the backdrop gets where the copy sits. Full-bleed variants paint
 * their light colours straight through the middle; the blob variants keep a
 * dark base, so only their own background matters.
 */
function backdropLuminance(theme) {
  const colors = theme.colors.map(hexToRgb);
  switch (theme.variant) {
    case "linear":
      return luminance(colors[1]);
    case "radial":
      return luminance(colors[0]);
    case "mesh":
    case "grainy":
      return luminance(shade(theme.colors[0], -0.82));
    default:
      return Math.max(...colors.map(luminance));
  }
}

/**
 * Opacity of a dark veil over the theme, 0 for themes that are already deep
 * enough. Sized from the theme's own brightness so pale themes stay readable
 * without touching the dark ones.
 */
export function toneVeil(theme) {
  const l = backdropLuminance(theme);
  if (l <= TEXT_BACKDROP_LIMIT) return 0;
  return clamp((l - TEXT_BACKDROP_LIMIT) / (l - VEIL_LUMINANCE), 0, 0.88);
}

/** Inline style string for a preview swatch (used in tiles / previews). */
export function swatchStyle(theme) {
  const c = theme.colors;
  const bg = shade(c[0], -0.82);
  const bg2 = shade(c[1], -0.74);
  return [
    `--s-c1:${c[0]}`,
    `--s-c2:${c[1]}`,
    `--s-c3:${c[2]}`,
    `--s-c4:${c[3]}`,
    `--s-bg:${rgbToCss(bg)}`,
    `--s-bg2:${rgbToCss(bg2)}`,
  ].join(";");
}

export function getTheme(id) {
  return THEME_BY_ID.get(id) || THEME_BY_ID.get(DEFAULT_THEME_ID);
}

export function themesInCategory(category) {
  if (!category || category === "All") return THEMES;
  return THEMES.filter((theme) => theme.cat === category);
}

export function randomTheme(category = "All", excludeId = null) {
  let pool = themesInCategory(category);
  if (pool.length > 1 && excludeId) pool = pool.filter((theme) => theme.id !== excludeId);
  return pick(pool.length ? pool : THEMES);
}

export const THEME_COUNTS = THEME_CATEGORIES.reduce((acc, cat) => {
  acc[cat] = cat === "All" ? THEMES.length : THEMES.filter((theme) => theme.cat === cat).length;
  return acc;
}, {});
