/**
 * Small LRU cache whose entries expire after `ttlMs`.
 *
 * `getOrCreate` caches the pending promise, so concurrent callers share one
 * computation; a computation that fails is evicted instead of cached.
 */
export class TtlCache {
  #entries = new Map();
  #ttlMs;
  #maxEntries;

  constructor({ ttlMs, maxEntries = 100 }) {
    this.#ttlMs = ttlMs;
    this.#maxEntries = maxEntries;
  }

  get(key) {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;

    this.#entries.delete(key);
    if (entry.expiresAt <= Date.now()) return undefined;

    this.#entries.set(key, entry); // re-insert to mark as most recently used
    return entry.value;
  }

  set(key, value) {
    this.#entries.delete(key);
    this.#entries.set(key, { value, expiresAt: Date.now() + this.#ttlMs });

    for (const oldestKey of this.#entries.keys()) {
      if (this.#entries.size <= this.#maxEntries) break;
      this.#entries.delete(oldestKey);
    }
    return value;
  }

  getOrCreate(key, create) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;

    const pending = (async () => create())();
    this.set(key, pending);
    pending.catch(() => {
      if (this.#entries.get(key)?.value === pending) this.#entries.delete(key);
    });
    return pending;
  }
}
