/** In-memory sliding window. Suitable for the current single-process deployment. */
const store = globalThis as unknown as { rateWindows?: Map<string, number[]> };
const windows = (store.rateWindows ??= new Map<string, number[]>());

function recent(key: string, windowMs: number, now: number) {
  const hits = (windows.get(key) ?? []).filter((time) => now - time < windowMs);
  if (hits.length) windows.set(key, hits);
  else windows.delete(key);
  return hits;
}

/** Seconds to wait before the key may act again, or 0 if it may act now. */
export function retryAfter(key: string, limit: number, windowMs: number, now = Date.now()) {
  const hits = recent(key, windowMs, now);
  return hits.length < limit ? 0 : Math.max(1, Math.ceil((hits[hits.length - limit] + windowMs - now) / 1000));
}

export function recordHit(key: string, windowMs: number, now = Date.now()) {
  windows.set(key, [...recent(key, windowMs, now), now]);
}

export function clearHits(key: string) {
  windows.delete(key);
}
