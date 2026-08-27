/**
 * In-memory cache engine for NextPilot.
 *
 * Framework-agnostic: no React dependency. The React layer subscribes via
 * `subscribe()` / `subscribeAll()` and reads snapshots via `getSnapshot()`.
 *
 * Design notes:
 * - Entries track `createdAt` so staleness is computed against `staleTime`.
 * - Unused entries are garbage-collected after `gcTime` via a timer that is
 *   reset whenever the entry is read or refreshed.
 * - Invalidation notifies per-key and global listeners so subscribers can
 *   re-render and refetch as appropriate.
 */

import type { TimeoutHandle } from '@nextpilot/core/internal';

export interface CacheEntry<TData = unknown> {
  data: TData;
  createdAt: number;
  /** Timer that will evict this entry after gcTime of inactivity. */
  gcTimeout?: TimeoutHandle;
  /** Per-key listeners, fired when this entry changes or is removed. */
  listeners: Set<() => void>;
}

export interface CacheSetOptions {
  staleTime?: number;
  gcTime?: number;
}

export interface CacheStats {
  size: number;
  keys: string[];
}

type GlobalListener = (keys: string[]) => void;

const DEFAULT_STALE_TIME = 0;
const DEFAULT_GC_TIME = 5 * 60_000;

export class PilotCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly globalListeners = new Set<GlobalListener>();

  /** Returns the cached data for a key, or undefined if absent. */
  getSnapshot<TData = unknown>(key: string): TData | undefined {
    return this.entries.get(key)?.data as TData | undefined;
  }

  /** Returns the full entry (including createdAt) for staleness checks. */
  getEntry<TData = unknown>(key: string): CacheEntry<TData> | undefined {
    return this.entries.get(key) as CacheEntry<TData> | undefined;
  }

  /** True when an entry exists and has not exceeded its staleTime. */
  isFresh(key: string, staleTime: number = DEFAULT_STALE_TIME): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    return Date.now() - entry.createdAt < staleTime;
  }

  /** True when an entry exists (regardless of staleness). */
  has(key: string): boolean {
    return this.entries.has(key);
  }

  /**
   * Store data for a key, (re)starting the gc timer and notifying listeners.
   */
  set<TData>(
    key: string,
    data: TData,
    options: CacheSetOptions = {},
  ): void {
    const gcTime = options.gcTime ?? DEFAULT_GC_TIME;
    const existing = this.entries.get(key);
    if (existing) {
      clearTimeout(existing.gcTimeout);
      existing.data = data;
      existing.createdAt = Date.now();
      existing.gcTimeout = this.scheduleGc(key, gcTime);
      this.notifyKey(key);
      this.notifyGlobal([key]);
      return;
    }
    const entry: CacheEntry<TData> = {
      data,
      createdAt: Date.now(),
      listeners: new Set(),
      gcTimeout: this.scheduleGc(key, gcTime),
    };
    this.entries.set(key, entry as CacheEntry<unknown>);
    this.notifyKey(key);
    this.notifyGlobal([key]);
  }

  /** Remove a single entry, notifying listeners. Returns true if removed. */
  invalidate(key: string): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    clearTimeout(entry.gcTimeout);
    // Notify listeners BEFORE clearing them, so subscribers can react.
    this.notifyKey(key);
    this.notifyGlobal([key]);
    entry.listeners.clear();
    this.entries.delete(key);
    return true;
  }

  /** Remove entries matching a prefix. Returns the list of removed keys. */
  invalidatePrefix(prefix: string): string[] {
    const removed: string[] = [];
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        removed.push(key);
      }
    }
    for (const key of removed) this.invalidate(key);
    return removed;
  }

  /** Remove all entries. */
  clear(): string[] {
    const keys = [...this.entries.keys()];
    for (const key of keys) this.invalidate(key);
    return keys;
  }

  /** Subscribe to changes for a specific key. Returns an unsubscribe fn. */
  subscribe(key: string, listener: () => void): () => void {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { data: undefined, createdAt: 0, listeners: new Set() };
      this.entries.set(key, entry);
    }
    entry.listeners.add(listener);
    return () => {
      entry?.listeners.delete(listener);
    };
  }

  /** Subscribe to all changes. Listener receives the affected keys. */
  subscribeAll(listener: GlobalListener): () => void {
    this.globalListeners.add(listener);
    return () => {
      this.globalListeners.delete(listener);
    };
  }

  /** Snapshot of current cache state, useful for DevTools/tests. */
  stats(): CacheStats {
    return { size: this.entries.size, keys: [...this.entries.keys()] };
  }

  private scheduleGc(key: string, gcTime: number): TimeoutHandle | undefined {
    if (gcTime === Infinity || gcTime <= 0) return undefined;
    return setTimeout(() => {
      const entry = this.entries.get(key);
      if (!entry) return;
      // Don't evict if there are active subscribers (e.g. mounted components).
      if (entry.listeners.size > 0) {
        entry.gcTimeout = this.scheduleGc(key, gcTime);
        return;
      }
      entry.listeners.clear();
      this.entries.delete(key);
      this.notifyKey(key);
      this.notifyGlobal([key]);
    }, gcTime);
  }

  private notifyKey(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    for (const listener of entry.listeners) {
      try {
        listener();
      } catch {
        /* listeners must not throw the cache */
      }
    }
  }

  private notifyGlobal(keys: string[]): void {
    for (const listener of this.globalListeners) {
      try {
        listener(keys);
      } catch {
        /* ignore */
      }
    }
  }
}

/** Create a standalone PilotCache instance. */
export function createPilotCache(): PilotCache {
  return new PilotCache();
}
