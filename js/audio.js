/* ============================================================
   Cofus — Web Audio engine
   Fully synthesized soundscapes, binaural tones and alarms.
   No audio files, nothing to download.
   ============================================================ */

import { clamp, pick } from "./util.js";

export const SOUND_CATEGORIES = ["All", "Focus", "Interior", "Lifestyle", "Nature", "Weather", "Niche"];

export const SOUNDS = [
  /* Focus */
  { id: "white-noise", name: "White Noise", emoji: "🌫️", cat: "Focus", build: whiteNoise },
  { id: "pink-noise", name: "Pink Noise", emoji: "🌸", cat: "Focus", build: pinkNoise },
  { id: "brown-noise", name: "Brown Noise", emoji: "🟤", cat: "Focus", build: brownNoise },
  { id: "keyboard", name: "Keyboard", emoji: "⌨️", cat: "Focus", build: keyboard },
  { id: "exam-hall", name: "Exam Hall", emoji: "🙇", cat: "Focus", build: examHall },

  /* Interior */
  { id: "fireplace", name: "Fireplace", emoji: "🔥", cat: "Interior", build: fireplace },
  { id: "fan-hum", name: "Fan Hum", emoji: "🌀", cat: "Interior", build: fan },
  { id: "cafe", name: "Bustling Café", emoji: "☕️", cat: "Interior", build: cafe },

  /* Lifestyle */
  { id: "train", name: "Commuter Train", emoji: "🚆", cat: "Lifestyle", build: train },
  { id: "airplane", name: "Airplane Cabin", emoji: "🛩️", cat: "Lifestyle", build: airplane },
  { id: "office", name: "Office", emoji: "🏢", cat: "Lifestyle", build: office },

  /* Nature */
  { id: "rain", name: "Rain", emoji: "☔️", cat: "Nature", build: rain },
  { id: "ocean", name: "Ocean Waves", emoji: "🌊", cat: "Nature", build: ocean },
  { id: "waterfall", name: "Waterfall", emoji: "💦", cat: "Nature", build: waterfall },
  { id: "birds", name: "Birds", emoji: "🐦", cat: "Nature", build: birds },
  { id: "wind", name: "Wind", emoji: "🍃", cat: "Nature", build: wind },
  { id: "campfire", name: "Campfire", emoji: "🏕️", cat: "Nature", build: fireplace },

  /* Weather */
  { id: "heavy-rain", name: "Heavy Rain", emoji: "🌧️", cat: "Weather", build: heavyRain },
  { id: "thunderstorm", name: "Thunderstorm", emoji: "⛈️", cat: "Weather", build: thunderstorm },
  { id: "rain-tent", name: "Rain on Tent", emoji: "⛺️", cat: "Weather", build: rainOnTent },

  /* Niche */
  { id: "chimes", name: "Wind Chimes", emoji: "🎐", cat: "Niche", build: chimes },
  { id: "binaural-theta", name: "Theta 4 Hz", emoji: "🧠", cat: "Niche", build: (c, o) => binaural(c, o, 200, 4) },
  { id: "binaural-alpha", name: "Alpha 8 Hz", emoji: "🧠", cat: "Niche", build: (c, o) => binaural(c, o, 200, 8) },
  { id: "binaural-beta", name: "Beta 14 Hz", emoji: "🧠", cat: "Niche", build: (c, o) => binaural(c, o, 200, 14) },
  { id: "binaural-gamma", name: "Gamma 40 Hz", emoji: "🧠", cat: "Niche", build: (c, o) => binaural(c, o, 220, 40) },
];

export const SOUND_BY_ID = new Map(SOUNDS.map((sound) => [sound.id, sound]));

export const ALARMS = [
  { id: "sparkle", name: "Sparkle" },
  { id: "bell", name: "Bell" },
  { id: "chime", name: "Chime" },
  { id: "digital", name: "Digital" },
  { id: "gong", name: "Gong" },
  { id: "birdsong", name: "Birdsong" },
  { id: "pad", name: "Synth Pad" },
];

/* ---------- noise buffers ---------- */

const bufferCache = new Map();

function noiseBuffer(ctx, kind) {
  const key = `${kind}-${ctx.sampleRate}`;
  if (bufferCache.has(key)) return bufferCache.get(key);

  const seconds = 4;
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === "white") {
        data[i] = white * 0.6;
      } else if (kind === "pink") {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
    }
  }
  bufferCache.set(key, buffer);
  return buffer;
}

/* ---------- graph helpers ---------- */

function noise(ctx, kind = "white") {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, kind);
  src.loop = true;
  return src;
}

function filter(ctx, type, frequency, q = 0.7, gainDb = 0) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  node.gain.value = gainDb;
  return node;
}

function gainNode(ctx, value = 1) {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

function lfo(ctx, rate, depth, target, type = "sine") {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = rate;
  const amp = ctx.createGain();
  amp.gain.value = depth;
  osc.connect(amp).connect(target);
  osc.start();
  return osc;
}

/** Schedules fn at random intervals between min/max ms. */
function randomLoop(minMs, maxMs, fn) {
  let timer = 0;
  let stopped = false;
  const run = () => {
    if (stopped) return;
    fn();
    timer = setTimeout(run, minMs + Math.random() * (maxMs - minMs));
  };
  timer = setTimeout(run, 300 + Math.random() * 600);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

function burst(ctx, destination, { duration = 0.08, type = "bandpass", freq = 900, q = 1, level = 0.12 } = {}) {
  const src = noise(ctx, "white");
  const f = filter(ctx, type, freq, q);
  const g = gainNode(ctx, 0);
  const now = ctx.currentTime;
  src.connect(f).connect(g).connect(destination);
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(level, now + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  src.start(now);
  src.stop(now + duration + 0.05);
  src.onended = () => {
    try {
      src.disconnect();
      f.disconnect();
      g.disconnect();
    } catch {
      /* ignore */
    }
  };
}

function tone(ctx, destination, { freq = 440, duration = 0.4, level = 0.12, type = "sine", glide = 0 } = {}) {
  const osc = ctx.createOscillator();
  const g = gainNode(ctx, 0);
  osc.type = type;
  const now = ctx.currentTime;
  osc.frequency.setValueAtTime(freq, now);
  if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + glide), now + duration);
  osc.connect(g).connect(destination);
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(level, now + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.start(now);
  osc.stop(now + duration + 0.05);
  osc.onended = () => {
    try {
      osc.disconnect();
      g.disconnect();
    } catch {
      /* ignore */
    }
  };
}

/* ---------- soundscape builders ----------
   Each returns { stop } and may return { tick } for scheduled texture.
   `out` is the sound's own gain node.
   ------------------------------------------ */

function whiteNoise(ctx, out) {
  const src = noise(ctx, "white");
  const f = filter(ctx, "highpass", 120);
  src.connect(f).connect(out);
  src.start();
  return { stop: () => stopAll([src]) };
}

function pinkNoise(ctx, out) {
  const src = noise(ctx, "pink");
  const f = filter(ctx, "lowpass", 5200);
  src.connect(f).connect(out);
  src.start();
  return { stop: () => stopAll([src]) };
}

function brownNoise(ctx, out) {
  const src = noise(ctx, "brown");
  const f = filter(ctx, "lowpass", 1400);
  src.connect(f).connect(out);
  src.start();
  return { stop: () => stopAll([src]) };
}

function stopAll(nodes) {
  for (const node of nodes) {
    try {
      if (typeof node.stop === "function") node.stop();
      node.disconnect();
    } catch {
      /* ignore */
    }
  }
}

function rainBase(ctx, out, { level = 0.5, brightness = 2800 } = {}) {
  const src = noise(ctx, "white");
  const hp = filter(ctx, "highpass", 400);
  const lp = filter(ctx, "lowpass", brightness);
  const g = gainNode(ctx, level);
  src.connect(hp).connect(lp).connect(g).connect(out);
  src.start();
  return { src, g };
}

function rain(ctx, out) {
  const { src, g } = rainBase(ctx, out, { level: 0.4 });
  const mod = lfo(ctx, 0.06, 0.05, g.gain);
  const drops = randomLoop(90, 320, () =>
    burst(ctx, out, { duration: 0.05, freq: 2400 + Math.random() * 2400, q: 1.6, level: 0.045 })
  );
  return { stop: () => { drops(); stopAll([src, mod]); } };
}

function heavyRain(ctx, out) {
  const { src, g } = rainBase(ctx, out, { level: 0.55, brightness: 1900 });
  const low = noise(ctx, "brown");
  const lowF = filter(ctx, "lowpass", 500);
  const lowG = gainNode(ctx, 0.18);
  low.connect(lowF).connect(lowG).connect(out);
  low.start();
  const drops = randomLoop(40, 140, () =>
    burst(ctx, out, { duration: 0.06, freq: 1200 + Math.random() * 2000, q: 1.2, level: 0.05 })
  );
  return { stop: () => { drops(); stopAll([src, low]); } };
}

function ocean(ctx, out) {
  const src = noise(ctx, "brown");
  const lp = filter(ctx, "lowpass", 900);
  const g = gainNode(ctx, 0.15);
  src.connect(lp).connect(g).connect(out);
  src.start();
  // slow swell
  const swell = lfo(ctx, 0.09, 0.13, g.gain);
  const wash = noise(ctx, "white");
  const wf = filter(ctx, "bandpass", 1400, 0.6);
  const wg = gainNode(ctx, 0.02);
  wash.connect(wf).connect(wg).connect(out);
  wash.start();
  const wSwell = lfo(ctx, 0.09, 0.02, wg.gain);
  return { stop: () => stopAll([src, wash, swell, wSwell]) };
}

function waterfall(ctx, out) {
  const src = noise(ctx, "white");
  const lp = filter(ctx, "lowpass", 1600);
  const hp = filter(ctx, "highpass", 220);
  const g = gainNode(ctx, 0.3);
  src.connect(lp).connect(hp).connect(g).connect(out);
  src.start();
  const body = noise(ctx, "brown");
  const bl = filter(ctx, "lowpass", 420);
  const bg = gainNode(ctx, 0.22);
  body.connect(bl).connect(bg).connect(out);
  body.start();
  return { stop: () => stopAll([src, body]) };
}

function wind(ctx, out) {
  const src = noise(ctx, "brown");
  const lp = filter(ctx, "lowpass", 500, 1.2);
  const g = gainNode(ctx, 0.28);
  src.connect(lp).connect(g).connect(out);
  src.start();
  const sweep = lfo(ctx, 0.05, 320, lp.frequency);
  const swell = lfo(ctx, 0.08, 0.1, g.gain);
  const whistle = noise(ctx, "white");
  const bp = filter(ctx, "bandpass", 800, 6);
  const wg = gainNode(ctx, 0.015);
  whistle.connect(bp).connect(wg).connect(out);
  whistle.start();
  const ws = lfo(ctx, 0.03, 260, bp.frequency);
  return { stop: () => stopAll([src, whistle, sweep, swell, ws]) };
}

function fireplace(ctx, out) {
  const src = noise(ctx, "brown");
  const lp = filter(ctx, "lowpass", 700);
  const g = gainNode(ctx, 0.28);
  src.connect(lp).connect(g).connect(out);
  src.start();
  const crinkle = randomLoop(40, 260, () =>
    burst(ctx, out, {
      duration: 0.03 + Math.random() * 0.05,
      freq: 600 + Math.random() * 2600,
      q: 1.1,
      level: 0.03 + Math.random() * 0.06,
    })
  );
  return { stop: () => { crinkle(); stopAll([src]); } };
}

function fan(ctx, out) {
  const src = noise(ctx, "brown");
  const lp = filter(ctx, "lowpass", 800);
  const g = gainNode(ctx, 0.22);
  src.connect(lp).connect(g).connect(out);
  src.start();
  const hum = ctx.createOscillator();
  hum.type = "sine";
  hum.frequency.value = 92;
  const hg = gainNode(ctx, 0.02);
  hum.connect(hg).connect(out);
  hum.start();
  const wobble = lfo(ctx, 0.7, 0.008, hg.gain);
  return { stop: () => stopAll([src, hum, wobble]) };
}

function cafe(ctx, out) {
  const src = noise(ctx, "pink");
  const bp = filter(ctx, "bandpass", 700, 0.5);
  const g = gainNode(ctx, 0.3);
  src.connect(bp).connect(g).connect(out);
  src.start();
  const flutter = lfo(ctx, 0.3, 0.05, g.gain);
  const talk = randomLoop(220, 900, () =>
    burst(ctx, out, {
      duration: 0.12 + Math.random() * 0.18,
      type: "bandpass",
      freq: 400 + Math.random() * 700,
      q: 2.4,
      level: 0.03,
    })
  );
  const clinks = randomLoop(1800, 5200, () => {
    tone(ctx, out, { freq: 1800 + Math.random() * 1600, duration: 0.18, level: 0.02 });
  });
  return { stop: () => { talk(); clinks(); stopAll([src, flutter]); } };
}

function train(ctx, out) {
  const src = noise(ctx, "brown");
  const lp = filter(ctx, "lowpass", 620);
  const g = gainNode(ctx, 0.3);
  src.connect(lp).connect(g).connect(out);
  src.start();
  const rumble = lfo(ctx, 0.12, 0.04, g.gain);
  const clack = randomLoop(380, 620, () => {
    burst(ctx, out, { duration: 0.05, freq: 900, q: 1.4, level: 0.06 });
    setTimeout(() => burst(ctx, out, { duration: 0.04, freq: 700, q: 1.4, level: 0.045 }), 110);
  });
  return { stop: () => { clack(); stopAll([src, rumble]); } };
}

function airplane(ctx, out) {
  const src = noise(ctx, "brown");
  const bp = filter(ctx, "bandpass", 320, 0.8);
  const g = gainNode(ctx, 0.4);
  src.connect(bp).connect(g).connect(out);
  src.start();
  const hum = ctx.createOscillator();
  hum.type = "sine";
  hum.frequency.value = 74;
  const hg = gainNode(ctx, 0.028);
  hum.connect(hg).connect(out);
  hum.start();
  const airy = noise(ctx, "white");
  const af = filter(ctx, "highpass", 2600);
  const ag = gainNode(ctx, 0.02);
  airy.connect(af).connect(ag).connect(out);
  airy.start();
  return { stop: () => stopAll([src, hum, airy]) };
}

function office(ctx, out) {
  const src = noise(ctx, "pink");
  const lp = filter(ctx, "lowpass", 1200);
  const g = gainNode(ctx, 0.2);
  src.connect(lp).connect(g).connect(out);
  src.start();
  const keys = randomLoop(500, 2600, () =>
    burst(ctx, out, { duration: 0.02, freq: 1800 + Math.random() * 1800, q: 2, level: 0.02 })
  );
  return { stop: () => { keys(); stopAll([src]); } };
}

function keyboard(ctx, out) {
  const keys = randomLoop(90, 420, () =>
    burst(ctx, out, {
      duration: 0.018 + Math.random() * 0.02,
      type: "bandpass",
      freq: 1500 + Math.random() * 2400,
      q: 1.8,
      level: 0.05 + Math.random() * 0.05,
    })
  );
  const thock = randomLoop(200, 900, () =>
    tone(ctx, out, { freq: 130 + Math.random() * 60, duration: 0.05, level: 0.02, type: "triangle" })
  );
  return { stop: () => { keys(); thock(); } };
}

function examHall(ctx, out) {
  const src = noise(ctx, "brown");
  const lp = filter(ctx, "lowpass", 320);
  const g = gainNode(ctx, 0.16);
  src.connect(lp).connect(g).connect(out);
  src.start();
  const papers = randomLoop(1600, 5200, () =>
    burst(ctx, out, { duration: 0.22, type: "bandpass", freq: 1600, q: 0.9, level: 0.02 })
  );
  const cough = randomLoop(9000, 22000, () =>
    burst(ctx, out, { duration: 0.14, type: "bandpass", freq: 520, q: 1.4, level: 0.02 })
  );
  return { stop: () => { papers(); cough(); stopAll([src]); } };
}

function birds(ctx, out) {
  const chirp = () => {
    const base = 1800 + Math.random() * 1600;
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        tone(ctx, out, {
          freq: base + Math.random() * 500,
          duration: 0.07 + Math.random() * 0.07,
          level: 0.035,
          type: "sine",
          glide: 700 + Math.random() * 900,
        });
      }, i * (70 + Math.random() * 90));
    }
  };
  const loop = randomLoop(1200, 4200, chirp);
  return { stop: loop };
}

function chimes(ctx, out) {
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  const loop = randomLoop(600, 2200, () => {
    const notes = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      setTimeout(() => {
        tone(ctx, out, { freq: pick(scale), duration: 2.4, level: 0.035, type: "sine" });
      }, i * 220);
    }
  });
  return { stop: loop };
}

function thunderstorm(ctx, out) {
  const { src } = rainBase(ctx, out, { level: 0.42, brightness: 2100 });
  const thunder = randomLoop(9000, 24000, () => {
    const src2 = noise(ctx, "brown");
    const lp = filter(ctx, "lowpass", 180);
    const g = gainNode(ctx, 0);
    src2.connect(lp).connect(g).connect(out);
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 4.5);
    src2.start(now);
    src2.stop(now + 5);
    src2.onended = () => {
      try {
        src2.disconnect();
      } catch {
        /* ignore */
      }
    };
  });
  return { stop: () => { thunder(); stopAll([src]); } };
}

function rainOnTent(ctx, out) {
  const { src } = rainBase(ctx, out, { level: 0.34, brightness: 3200 });
  const thumps = randomLoop(500, 1800, () => {
    tone(ctx, out, { freq: 90 + Math.random() * 40, duration: 0.14, level: 0.05, type: "sine", glide: -20 });
  });
  const patter = randomLoop(60, 180, () =>
    burst(ctx, out, { duration: 0.04, freq: 2000 + Math.random() * 2000, q: 2, level: 0.03 })
  );
  return { stop: () => { thumps(); patter(); stopAll([src]); } };
}

function binaural(ctx, out, base = 200, beat = 4) {
  const left = ctx.createOscillator();
  const right = ctx.createOscillator();
  left.type = "sine";
  right.type = "sine";
  left.frequency.value = base;
  right.frequency.value = base + beat;

  const merge = ctx.createChannelMerger(2);
  const gl = gainNode(ctx, 0.06);
  const gr = gainNode(ctx, 0.06);
  left.connect(gl).connect(merge, 0, 0);
  right.connect(gr).connect(merge, 0, 1);
  merge.connect(out);
  left.start();
  right.start();
  return { stop: () => stopAll([left, right]) };
}

/* ---------- engine ---------- */

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.playing = new Map(); // id -> { stop }
    this.masterVolume = 1;
    this.volumeMemory = {};
    this.pendingResume = [];
    this.ready = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.masterVolume;
    this.master.connect(this.ctx.destination);
    this.ready = true;
    return this.ctx;
  }

  setMasterVolume(value) {
    this.masterVolume = clamp(value, 0, 1);
    if (this.master) {
      this.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.05);
    }
  }

  isPlaying(id) {
    return this.playing.has(id);
  }

  volumeFor(id) {
    const stored = this.volumeMemory[id];
    return typeof stored === "number" ? stored : 0.5;
  }

  start(id, volume) {
    const sound = SOUND_BY_ID.get(id);
    if (!sound) return false;
    const ctx = this.ensure();
    if (!ctx) return false;
    if (this.playing.has(id)) return true;

    const gain = ctx.createGain();
    const target = typeof volume === "number" ? volume : this.volumeFor(id);
    this.volumeMemory[id] = target;
    gain.gain.value = 0;
    gain.connect(this.master);
    gain.gain.setTargetAtTime(target, ctx.currentTime, 0.25);

    let handle;
    try {
      handle = sound.build(ctx, gain) || {};
    } catch (err) {
      console.warn("[cofus] could not start sound", id, err);
      gain.disconnect();
      return false;
    }
    this.playing.set(id, { gain, stop: handle.stop, sound });
    return true;
  }

  stop(id) {
    const entry = this.playing.get(id);
    if (!entry) return;
    const ctx = this.ctx;
    try {
      entry.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    } catch {
      /* ignore */
    }
    const gainNodeRef = entry.gain;
    setTimeout(() => {
      try {
        if (entry.stop) entry.stop();
        gainNodeRef.disconnect();
      } catch {
        /* ignore */
      }
    }, 260);
    this.playing.delete(id);
  }

  stopAll() {
    for (const id of Array.from(this.playing.keys())) this.stop(id);
  }

  setVolume(id, value) {
    const v = clamp(value, 0, 1);
    this.volumeMemory[id] = v;
    const entry = this.playing.get(id);
    if (entry && this.ctx) {
      entry.gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.08);
    }
  }

  /* ---------- alarms ---------- */

  playAlarm(name = "sparkle", volume = 0.75) {
    const ctx = this.ensure();
    if (!ctx) return;
    const out = ctx.createGain();
    out.gain.value = clamp(volume, 0, 1) * 0.9;
    out.connect(this.master);
    const now = ctx.currentTime;

    const at = (offset, fn) => setTimeout(fn, offset);

    switch (name) {
      case "bell": {
        [880, 1320, 1760].forEach((freq, i) => {
          at(i * 30, () => tone(ctx, out, { freq, duration: 1.6, level: 0.16 - i * 0.04 }));
        });
        break;
      }
      case "chime": {
        [1046.5, 1318.5, 1568].forEach((freq, i) => {
          at(i * 160, () => tone(ctx, out, { freq, duration: 1.1, level: 0.14 }));
        });
        break;
      }
      case "digital": {
        [0, 160, 320, 480].forEach((offset, i) => {
          at(offset, () => tone(ctx, out, { freq: i % 2 ? 1320 : 990, duration: 0.12, level: 0.13, type: "square" }));
        });
        break;
      }
      case "gong": {
        [110, 165, 220, 330].forEach((freq, i) => {
          at(i * 40, () => tone(ctx, out, { freq, duration: 3.2, level: 0.12 - i * 0.015 }));
        });
        break;
      }
      case "birdsong": {
        [0, 140, 280, 700, 840].forEach((offset, i) => {
          at(offset, () =>
            tone(ctx, out, {
              freq: 1900 + Math.random() * 800,
              duration: 0.12,
              level: 0.1,
              glide: 500 + Math.random() * 700,
            })
          );
        });
        break;
      }
      case "pad": {
        const frequencies = [261.63, 329.63, 392, 523.25];
        frequencies.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          osc.connect(g).connect(out);
          g.gain.setValueAtTime(0, now);
          g.gain.linearRampToValueAtTime(0.05, now + 0.4);
          g.gain.setValueAtTime(0.05, now + 1.4);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
          osc.start(now + i * 0.05);
          osc.stop(now + 2.8);
        });
        break;
      }
      case "sparkle":
      default: {
        const scale = [1046.5, 1318.5, 1568, 2093, 2637];
        scale.forEach((freq, i) => {
          at(i * 110, () => tone(ctx, out, { freq, duration: 1.0, level: 0.09 }));
        });
        break;
      }
    }

    setTimeout(() => {
      try {
        out.disconnect();
      } catch {
        /* ignore */
      }
    }, 4200);
  }

  /* ---------- resume after reload (needs a gesture) ---------- */

  queueResume(ids) {
    this.pendingResume = Array.isArray(ids) ? ids.slice() : [];
  }

  resumeQueued() {
    if (!this.pendingResume.length) return;
    const ids = this.pendingResume;
    this.pendingResume = [];
    const ctx = this.ensure();
    if (!ctx) return;
    for (const id of ids) this.start(id, this.volumeFor(id));
  }
}

export const audio = new AudioEngine();
