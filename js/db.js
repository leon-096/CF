/* ============================================================
   Cofus — IndexedDB (focus segments, task completions, assets)
   Falls back to localStorage if IndexedDB is unavailable.
   ============================================================ */

const DB_NAME = "CofusStats";
const DB_VERSION = 1;
const FALLBACK_KEY = "db_fallback";

let dbPromise = null;
let broken = false;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("segments")) {
        const store = db.createObjectStore("segments", { keyPath: "id" });
        store.createIndex("ts", "ts");
      }
      if (!db.objectStoreNames.contains("taskEvents")) {
        const store = db.createObjectStore("taskEvents", { keyPath: "id" });
        store.createIndex("ts", "ts");
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
    request.onblocked = () => reject(new Error("IndexedDB blocked"));
  }).catch((err) => {
    broken = true;
    throw err;
  });
  return dbPromise;
}

/* ---------- localStorage fallback ---------- */

function readFallback() {
  try {
    return JSON.parse(localStorage.getItem("cofus_" + FALLBACK_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeFallback(data) {
  try {
    localStorage.setItem("cofus_" + FALLBACK_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

function fallbackAdd(store, record) {
  const data = readFallback();
  if (!Array.isArray(data[store])) data[store] = [];
  data[store].push(record);
  writeFallback(data);
}

function fallbackAll(store) {
  const data = readFallback();
  return Array.isArray(data[store]) ? data[store] : [];
}

/* ---------- core helpers ---------- */

async function tx(storeName, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    let result;
    try {
      result = fn(store);
    } catch (err) {
      reject(err);
      return;
    }
    transaction.oncomplete = () => resolve(result && result.__request ? result.__request.result : result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("aborted"));
  });
}

function add(storeName, record) {
  if (broken) {
    fallbackAdd(storeName, record);
    return Promise.resolve(record);
  }
  return tx(storeName, "readwrite", (store) => store.add(record)).catch(() => {
    fallbackAdd(storeName, record);
    return record;
  });
}

function all(storeName) {
  if (broken) return Promise.resolve(fallbackAll(storeName));
  return tx(storeName, "readonly", (store) => {
    const request = store.getAll();
    return { __request: request };
  }).catch(() => fallbackAll(storeName));
}

/* ---------- public API ---------- */

export function addSegment({
  ts = Date.now(),
  duration = 0,
  type = "focus",
  timerMode = "pomodoro",
  theme = null,
  taskId = null,
} = {}) {
  const record = {
    id: `${ts}-${Math.random().toString(36).slice(2, 9)}`,
    ts,
    date: new Date(ts).toISOString(),
    duration: Math.max(0, Math.round(duration)),
    type,
    timerMode,
    theme,
    taskId,
  };
  return add("segments", record);
}

export function addTaskEvent({ ts = Date.now(), taskId = null, completed = true } = {}) {
  const record = {
    id: `${ts}-${Math.random().toString(36).slice(2, 9)}`,
    ts,
    date: new Date(ts).toISOString(),
    taskId,
    completed,
  };
  return add("taskEvents", record);
}

export async function allSegments() {
  const rows = await all("segments");
  return Array.isArray(rows) ? rows : [];
}

export async function allTaskEvents() {
  const rows = await all("taskEvents");
  return Array.isArray(rows) ? rows : [];
}

export async function setMeta(key, value) {
  if (broken) return null;
  return tx("meta", "readwrite", (store) => store.put({ key, value })).catch(() => null);
}

export async function getMeta(key) {
  if (broken) return null;
  const row = await tx("meta", "readonly", (store) => {
    const request = store.get(key);
    return { __request: request };
  }).catch(() => null);
  return row ? row.value : null;
}

export async function clearStats() {
  if (broken) {
    const data = readFallback();
    data.segments = [];
    data.taskEvents = [];
    writeFallback(data);
    return;
  }
  await Promise.all([
    tx("segments", "readwrite", (store) => store.clear()).catch(() => {}),
    tx("taskEvents", "readwrite", (store) => store.clear()).catch(() => {}),
  ]);
}

export function isPersistent() {
  return !broken;
}
