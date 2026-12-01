/* ============================================================
   Cofus — canvas confetti
   ============================================================ */

import { $, pick } from "../util.js";

const COLORS = ["#a98bff", "#ff7ac0", "#ffd166", "#7ce0ff", "#8affc1", "#ffffff"];

let particles = [];
let raf = 0;
let ctx = null;
let canvas = null;

function ensureCanvas() {
  canvas = canvas || $("#confetti");
  if (!canvas) return null;
  if (!ctx) ctx = canvas.getContext("2d");
  return canvas;
}

function resize() {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawn(count, originY) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (let i = 0; i < count; i++) {
    particles.push({
      x: w * (0.2 + Math.random() * 0.6),
      y: originY != null ? originY : h * (0.34 + Math.random() * 0.1),
      vx: (Math.random() - 0.5) * 6.4,
      vy: -3.2 - Math.random() * 6.6,
      size: 4 + Math.random() * 7,
      color: pick(COLORS),
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.24,
      shape: Math.random() > 0.62 ? "circle" : "rect",
      life: 1,
      decay: 0.0055 + Math.random() * 0.005,
    });
  }
}

function frame() {
  if (!ctx || !canvas) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);

  let alive = 0;
  for (const p of particles) {
    p.vy += 0.17;
    p.vx *= 0.992;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.vr;
    p.life -= p.decay;
    if (p.life <= 0 || p.y > h + 40) continue;
    alive += 1;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === "circle") {
      ctx.beginPath();
      ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.62);
    }
    ctx.restore();
  }

  if (alive > 0) {
    raf = requestAnimationFrame(frame);
  } else {
    cancelAnimationFrame(raf);
    raf = 0;
    canvas.hidden = true;
    ctx.clearRect(0, 0, w, h);
    particles = [];
  }
}

const reducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function celebrate({ count = 130 } = {}) {
  // a full-screen particle field is exactly what this preference asks us to skip
  if (reducedMotion()) return;
  if (!ensureCanvas()) return;
  if (!ctx) return;
  resize();
  canvas.hidden = false;
  spawn(count);
  spawn(Math.round(count * 0.6), window.innerHeight * 0.6);
  if (!raf) raf = requestAnimationFrame(frame);
}

export function stopConfetti() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  particles = [];
  if (canvas && ctx) {
    canvas.hidden = true;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

window.addEventListener("resize", () => {
  if (raf) resize();
});
