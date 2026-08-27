/**
 * Request deduplication map.
 *
 * When multiple consumers request the same key concurrently, only the first
 * initiates the work; subsequent callers receive the same in-flight promise.
 * The entry is removed once the promise settles (success or failure) so a
 * later request will trigger a fresh fetch.
 *
 * Framework-agnostic and side-effect free aside from the in-memory map.
 */

export class DedupMap {
  private readonly inflight = new Map<string, Promise<unknown>>();

  /** True when a request for the key is currently in flight. */
  has(key: string): boolean {
    return this.inflight.has(key);
  }

  /** The in-flight promise for a key, if any. */
  get<T>(key: string): Promise<T> | undefined {
    return this.inflight.get(key) as Promise<T> | undefined;
  }

  /** Register an in-flight promise for a key. */
  set<T>(key: string, promise: Promise<T>): void {
    this.inflight.set(key, promise);
  }

  /** Remove an in-flight entry (called after settle). */
  delete(key: string): void {
    this.inflight.delete(key);
  }

  /**
   * Run `factory` and dedupe by key. If a request for `key` is already in
   * flight, return that promise instead of calling `factory`.
   *
   * The factory is only invoked when no in-flight promise exists, so it is
   * safe to call `track` from many components simultaneously.
   */
  track<T>(key: string, factory: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    const promise = factory().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }

  /** Remove all in-flight entries. */
  clear(): void {
    this.inflight.clear();
  }

  /** Number of in-flight requests. */
  get size(): number {
    return this.inflight.size;
  }
}

/** Create a standalone DedupMap instance. */
export function createDedupMap(): DedupMap {
  return new DedupMap();
}
