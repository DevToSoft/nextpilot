/**
 * Integration tests: multiple subsystems working together.
 * - API + cache + dedup full flow
 * - Mutation + invalidation + refetch
 * - SWR (stale-while-revalidate) end-to-end
 * - Concurrent dedup with error sharing
 * - Cache GC with active subscribers
 */

import { createPilotClient } from '../src/client.js';
import type { FetchLike } from '@nextpilot/core';

function mockFetch(responder: (url: string, init?: RequestInit) => Response): FetchLike {
  return jest.fn(async (url: string | URL | Request, init?: RequestInit) =>
    responder(typeof url === 'string' ? url : url.toString(), init),
  ) as unknown as FetchLike;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const baseRetry = { retries: 0, delay: 1, backoffFactor: 2, maxDelay: 10, shouldRetry: () => false };

describe('Integration: query → cache → dedup', () => {
  it('full flow: fetch → cache hit → invalidate → refetch', async () => {
    let calls = 0;
    const fetch = mockFetch(() => {
      calls++;
      return json({ count: calls });
    });
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } },
    });

    // 1. Initial fetch
    const r1 = await client.query('/api');
    expect(r1).toEqual({ count: 1 });
    expect(calls).toBe(1);

    // 2. Cache hit (fresh) — no fetch
    const r2 = await client.query('/api');
    expect(r2).toEqual({ count: 1 });
    expect(calls).toBe(1);

    // 3. Invalidate → refetch
    client.invalidate('GET /api');
    const r3 = await client.query('/api');
    expect(r3).toEqual({ count: 2 });
    expect(calls).toBe(2);
  });

  it('dedup: 5 concurrent requests = 1 network call', async () => {
    let calls = 0;
    const fetch = mockFetch(async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 20));
      return json({ ok: true });
    });
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    const results = await Promise.all([
      client.query('/api'),
      client.query('/api'),
      client.query('/api'),
      client.query('/api'),
      client.query('/api'),
    ]);

    expect(results).toHaveLength(5);
    expect(calls).toBe(1);
  });

  it('dedup: error is shared across all concurrent callers', async () => {
    let calls = 0;
    const fetch = mockFetch(async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return json({}, 500);
    });
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    const results = await Promise.allSettled([
      client.query('/api'),
      client.query('/api'),
      client.query('/api'),
    ]);

    expect(calls).toBe(1);
    expect(results.every((r) => r.status === 'rejected')).toBe(true);
  });
});

describe('Integration: mutation → invalidation → refetch', () => {
  it('POST invalidates prefix, next query refetches', async () => {
    let version = 0;
    const fetch = mockFetch((_url, init) => {
      if (init?.method === 'POST') {
        version++;
        return json({ ok: true });
      }
      return json({ v: version });
    });
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } },
    });

    // Prime cache
    const r1 = await client.query('/api/users');
    expect(r1).toEqual({ v: 0 });

    // Mutate with invalidation
    await client.mutate('/api/users', { name: 'x' }, {
      invalidatePrefixes: ['GET /api/users'],
    });

    // Next query refetches
    const r2 = await client.query('/api/users');
    expect(r2).toEqual({ v: 1 });
  });

  it('setCache writes directly without network', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    await client.mutate('/api/users', {}, {
      setCache: [{ key: 'GET /api/users', data: { injected: true } }],
    });

    // Cache has the injected data
    expect(client.cache.getSnapshot('GET /api/users')).toEqual({ injected: true });
  });

  it('DELETE invalidates specific key', async () => {
    const fetch = mockFetch((_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return json([{ id: 1 }]);
    });
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } },
    });

    await client.query('/api/users');
    expect(client.cache.has('GET /api/users')).toBe(true);

    await client.mutate('/api/users/1', undefined, {
      method: 'DELETE',
      invalidateKeys: ['GET /api/users'],
    });
    expect(client.cache.has('GET /api/users')).toBe(false);
  });
});

describe('Integration: stale-while-revalidate', () => {
  it('returns stale immediately, refetches in background, cache updates', async () => {
    let version = 0;
    const fetch = mockFetch(async () => {
      version++;
      await new Promise((r) => setTimeout(r, 20));
      return json({ v: version });
    });
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 0, gcTime: 60000 } },
    });

    // Prime
    const r1 = await client.query('/api');
    expect(r1).toEqual({ v: 1 });

    // Stale read — returns v1 immediately, refetches in bg
    const r2 = await client.query('/api');
    expect(r2).toEqual({ v: 1 }); // stale

    // Wait for bg refetch
    await new Promise((r) => setTimeout(r, 60));
    expect(client.cache.getSnapshot('GET /api')).toEqual({ v: 2 });
  });

  it('SWR with force bypasses stale return and waits for fresh', async () => {
    let version = 0;
    const fetch = mockFetch(async () => {
      version++;
      await new Promise((r) => setTimeout(r, 20));
      return json({ v: version });
    });
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 0, gcTime: 60000 } },
    });

    await client.query('/api'); // v1
    const r2 = await client.query('/api', { force: true });
    expect(r2).toEqual({ v: 2 }); // fresh, not stale
  });
});

describe('Integration: prefetch', () => {
  it('prefetch warms cache without returning data', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } },
    });

    await client.prefetch('/api/users');
    expect(client.cache.has('GET /api/users')).toBe(true);
    expect(client.cache.getSnapshot('GET /api/users')).toEqual({ ok: true });
  });

  it('prefetch failure is silent', async () => {
    const fetch = mockFetch(() => json({}, 500));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    // Should not throw
    await client.prefetch('/api');
    expect(client.cache.has('GET /api')).toBe(false);
  });
});

describe('Integration: cache lifecycle', () => {
  it('clearCache wipes everything', async () => {
    const fetch = mockFetch(() => json({}));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    await client.query('/a');
    await client.query('/b');
    expect(client.cache.stats().size).toBeGreaterThanOrEqual(2);

    client.clearCache();
    expect(client.cache.stats().size).toBe(0);
  });

  it('invalidatePrefix removes matching but leaves others', async () => {
    const fetch = mockFetch(() => json({}));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    await client.query('/users');
    await client.query('/users/1');
    await client.query('/posts');

    const removed = client.invalidatePrefix('GET /users');
    expect(removed.sort()).toEqual(['GET /users', 'GET /users/1']);
    expect(client.cache.has('GET /posts')).toBe(true);
  });
});
