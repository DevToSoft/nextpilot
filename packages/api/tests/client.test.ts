
import { createPilotClient } from '../src/client.js';
import { PilotError, PilotErrorCode, type FetchLike } from '@nextpilot/core';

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

describe('PilotClient — query', () => {
  it('fetches and caches data', async () => {
    const fetch = mockFetch(() => json({ id: 1 }));
    const client = createPilotClient({ config: { fetch, retry: baseRetry, cache: { staleTime: 1000 } } });

    const a = await client.query('/api/1');
    expect(a).toEqual({ id: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);

    // Fresh cache hit — no second fetch.
    const b = await client.query('/api/1');
    expect(b).toEqual({ id: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent requests for the same key', async () => {
    const fetch = mockFetch(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return json({ ok: true });
    });
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    const [a, b, c] = await Promise.all([
      client.query('/api'),
      client.query('/api'),
      client.query('/api'),
    ]);
    expect([a, b, c]).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('returns stale data immediately and refetches in the background (SWR)', async () => {
    let version = 0;
    const fetch = mockFetch(async () => {
      version++;
      await new Promise((r) => setTimeout(r, 10));
      return json({ v: version });
    });
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 0, gcTime: 60000 } },
    });

    // Prime the cache.
    const first = await client.query('/api');
    expect(first).toEqual({ v: 1 });

    // Stale read returns old data immediately and triggers background refetch.
    const stale = await client.query('/api');
    expect(stale).toEqual({ v: 1 });

    // Wait for background refetch to update the cache.
    await new Promise((r) => setTimeout(r, 50));
    expect(client.cache.getSnapshot('GET /api')).toEqual({ v: 2 });
  });

  it('force bypasses freshness and refetches', async () => {
    const fetch = mockFetch(() => json({ n: Date.now() }));
    const client = createPilotClient({ config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } } });

    const first = await client.query('/api');
    expect(fetch).toHaveBeenCalledTimes(1);

    const forced = await client.query('/api', { force: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(forced).not.toBe(first);
  });

  it('propagates errors as PilotError', async () => {
    const fetch = mockFetch(() => json({}, 500));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });
    await expect(client.query('/api')).rejects.toBeInstanceOf(PilotError);
  });

  it('supports top-level staleTime override', async () => {
    const fetch = mockFetch(() => json({ n: 1 }));
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 0 } },
    });

    await client.query('/api', { staleTime: 60_000 });
    // With a large top-level staleTime, the second call is a fresh cache hit.
    await client.query('/api', { staleTime: 60_000 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('PilotClient — mutate', () => {
  it('performs a POST and returns the response', async () => {
    let captured: RequestInit | undefined;
    const fetch = mockFetch((_u, init) => {
      captured = init;
      return json({ id: 99 });
    });
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    const result = await client.mutate('/api/users', { name: 'John' });
    expect(result).toEqual({ id: 99 });
    expect(captured?.method).toBe('POST');
    expect(captured?.body).toBe(JSON.stringify({ name: 'John' }));
  });

  it('supports custom methods (PUT/PATCH/DELETE)', async () => {
    let method = '';
    const fetch = mockFetch((_u, init) => {
      method = init?.method ?? '';
      return json({});
    });
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });
    await client.mutate('/api/users/1', { name: 'x' }, { method: 'PUT' });
    expect(method).toBe('PUT');
  });

  it('invalidates cache keys on success', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    await client.query('/api/users');
    expect(client.cache.has('GET /api/users')).toBe(true);

    await client.mutate('/api/users', { name: 'x' }, { invalidateKeys: ['GET /api/users'] });
    expect(client.cache.has('GET /api/users')).toBe(false);
  });

  it('invalidates by prefix on success', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    await client.query('/api/users');
    await client.query('/api/users/1');
    await client.mutate('/api/users', {}, { invalidatePrefixes: ['GET /api/users'] });
    expect(client.cache.has('GET /api/users')).toBe(false);
    expect(client.cache.has('GET /api/users/1')).toBe(false);
  });
});

describe('PilotClient — cache control', () => {
  it('invalidate and clear work as expected', async () => {
    const fetch = mockFetch(() => json({}));
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });
    await client.query('/a');
    await client.query('/b');
    client.invalidate('GET /a');
    expect(client.cache.has('GET /a')).toBe(false);
    client.clearCache();
    expect(client.cache.stats().size).toBe(0);
  });
});
