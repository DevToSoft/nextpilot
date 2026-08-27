
import { PilotCache } from '../src/cache.js';

describe('PilotCache', () => {
  let cache: PilotCache;

  beforeEach(() => {
    cache = new PilotCache();
  });

  it('stores and retrieves data', () => {
    cache.set('k', { a: 1 });
    expect(cache.getSnapshot('k')).toEqual({ a: 1 });
    expect(cache.has('k')).toBe(true);
  });

  it('isFresh respects staleTime', () => {
    cache.set('k', 'v', { staleTime: 1000 });
    expect(cache.isFresh('k', 1000)).toBe(true);
    // Force an old createdAt by overwriting the entry's timestamp.
    const entry = cache.getEntry('k')!;
    entry.createdAt = Date.now() - 2000;
    expect(cache.isFresh('k', 1000)).toBe(false);
  });

  it('notifies per-key subscribers on set and invalidate', () => {
    const listener = jest.fn();
    cache.subscribe('k', listener);
    cache.set('k', 'v');
    expect(listener).toHaveBeenCalledTimes(1);
    cache.invalidate('k');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('unsubscribe stops notifications', () => {
    const listener = jest.fn();
    const unsub = cache.subscribe('k', listener);
    cache.set('k', 'v');
    listener.mockClear();
    unsub();
    cache.set('k', 'v2');
    expect(listener).not.toHaveBeenCalled();
  });

  it('invalidatePrefix removes matching keys', () => {
    cache.set('users:1', 'a');
    cache.set('users:2', 'b');
    cache.set('posts:1', 'c');
    const removed = cache.invalidatePrefix('users:');
    expect(removed.sort()).toEqual(['users:1', 'users:2']);
    expect(cache.has('users:1')).toBe(false);
    expect(cache.has('posts:1')).toBe(true);
  });

  it('clear removes everything', () => {
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.clear().sort()).toEqual(['a', 'b']);
    expect(cache.stats().size).toBe(0);
  });

  it('global listeners receive affected keys', () => {
    const global = jest.fn();
    cache.subscribeAll(global);
    cache.set('k', 'v');
    expect(global).toHaveBeenCalledWith(['k']);
  });

  it('garbage-collects entries after gcTime (when no subscribers)', () => {
    jest.useFakeTimers();
    try {
      cache.set('k', 'v', { gcTime: 1000 });
      expect(cache.has('k')).toBe(true);
      jest.advanceTimersByTime(1001);
      expect(cache.has('k')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not garbage-collect entries with active subscribers', () => {
    jest.useFakeTimers();
    try {
      const listener = jest.fn();
      cache.subscribe('k', listener);
      cache.set('k', 'v', { gcTime: 1000 });
      jest.advanceTimersByTime(1001);
      // Subscriber present → rescheduled, not evicted.
      expect(cache.has('k')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
