// Failure handling for ASahaay: timeouts, a saved copy of the FAQs,
// and a queue that keeps feedback votes until they can be sent.

// Demo switch: add ?simulate=outage (Supabase fails) or ?simulate=slow (Supabase never answers) to the URL.
export const SIMULATE =
  typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("simulate") : null;

export const FAQ_TIMEOUT_MS = 5000;
const FAQ_CACHE_KEY = "asahaay.faqCache.v1";
const QUEUE_KEY = "asahaay.pendingFeedback.v1";
const MAX_QUEUE = 50;

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // private mode or blocked storage: everything still works, just without saving
  }
}

function readJson(storage, key, fallback) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: ignore */
  }
}

// Rejects with code "TIMEOUT" if the promise (or Supabase query) takes longer than `ms`.
export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`Timed out after ${ms} ms`), { code: "TIMEOUT" })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---- Saved copy of the FAQs (used when Supabase is unreachable) ----
export function saveFaqCache(faqs, storage = browserStorage()) {
  writeJson(storage, FAQ_CACHE_KEY, { savedAt: new Date().toISOString(), faqs });
}

export function loadFaqCache(storage = browserStorage()) {
  const cache = readJson(storage, FAQ_CACHE_KEY, null);
  return Array.isArray(cache?.faqs) && cache.faqs.length ? cache : null;
}

// ---- Feedback queue (votes that could not be sent yet) ----
export function queueFeedback(row, storage = browserStorage()) {
  const queue = readJson(storage, QUEUE_KEY, []);
  queue.push(row);
  const trimmed = queue.slice(-MAX_QUEUE);
  writeJson(storage, QUEUE_KEY, trimmed);
  return trimmed.length;
}

export function pendingFeedback(storage = browserStorage()) {
  return readJson(storage, QUEUE_KEY, []);
}

// Send queued votes with `insert(row) -> Promise<{ error }>`; keep the ones that still fail.
// Each row carries its own id, so a retry of an already-saved vote ("23505" duplicate) counts as sent.
export async function flushFeedback(insert, storage = browserStorage()) {
  const queue = readJson(storage, QUEUE_KEY, []);
  if (!queue.length) return { sent: 0, left: 0 };
  const left = [];
  let sent = 0;
  for (const row of queue) {
    let error;
    try {
      ({ error } = await insert(row));
    } catch (e) {
      error = e;
    }
    if (!error || error.code === "23505") sent++;
    else left.push(row);
  }
  writeJson(storage, QUEUE_KEY, left);
  return { sent, left: left.length };
}
