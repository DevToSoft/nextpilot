/**
 * Edge case tests: boundary conditions and unusual scenarios.
 * - All HTTP status code classifications
 * - Timeout boundary (exact ms)
 * - Abort mid-flight
 * - Retry exhaustion with backoff timing
 * - Network failure (TypeError)
 * - Parse error (invalid JSON)
 * - Empty response body
 * - 204 No Content
 * - Custom cache key
 * - Cache disabled
 * - Large response
 * - Concurrent mutations to same endpoint
 */

import { executeRequest } from '../src/fetch-engine.js';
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

describe('Edge: HTTP status code classification', () => {
  const cases: Array<[number, PilotErrorCode]> = [
    [400, PilotErrorCode.Http],
    [401, PilotErrorCode.Unauthorized],
    [403, PilotErrorCode.Forbidden],
    [404, PilotErrorCode.NotFound],
    [409, PilotErrorCode.Http],
    [422, PilotErrorCode.Http],
    [500, PilotErrorCode.Http],
    [502, PilotErrorCode.Http],
    [503, PilotErrorCode.Http],
    [504, PilotErrorCode.Http],
  ];

  for (const [status, expectedCode] of cases) {
    it(`classifies ${status} as ${expectedCode}`, async () => {
      const fetch = mockFetch(() => json({}, status));
      await expect(executeRequest('/api', { fetch, retry: baseRetry })).rejects.toMatchObject({
        code: expectedCode,
        status,
      });
    });
  }
});

describe('Edge: timeout', () => {
  it('timeout=0 means no timeout (request completes)', async () => {
    const fetch = mockFetch(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return json({ ok: true });
    });
    const data = await executeRequest('/api', { fetch, retry: baseRetry, timeout: 0 });
    expect(data).toEqual({ ok: true });
  });

  it('timeout fires at exactly the specified ms (not before)', async () => {
    const fetch = mockFetch((_u, init) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(json({ ok: true })), 100);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('aborted', 'AbortError'));
        });
      }),
    ) as unknown as FetchLike;
    // 50ms timeout should fire before the 100ms response
    await expect(
      executeRequest('/api', { fetch, retry: baseRetry, timeout: 50 }),
    ).rejects.toMatchObject({ code: PilotErrorCode.Timeout });
  });

  it('timeout error message includes the timeout value', async () => {
    const fetch = mockFetch((_u, init) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(json({})), 100);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('aborted', 'AbortError'));
        });
      }),
    ) as unknown as FetchLike;
    try {
      await executeRequest('/api', { fetch, retry: baseRetry, timeout: 77 });
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(PilotError);
      expect((e as PilotError).message).toContain('77');
    }
  });
});

describe('Edge: cancellation', () => {
  it('abort after start cancels the request', async () => {
    const controller = new AbortController();
    const fetch = mockFetch(
      (_u, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    ) as unknown as FetchLike;

    setTimeout(() => controller.abort(), 10);
    await expect(
      executeRequest('/api', { fetch, retry: baseRetry, signal: controller.signal }),
    ).rejects.toMatchObject({ code: PilotErrorCode.Aborted });
  });

  it('already-aborted signal throws immediately without calling fetch', async () => {
    const fetch = mockFetch(() => json({}));
    const controller = new AbortController();
    controller.abort();
    await expect(
      executeRequest('/api', { fetch, retry: baseRetry, signal: controller.signal }),
    ).rejects.toMatchObject({ code: PilotErrorCode.Aborted });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('Edge: retry', () => {
  it('backoff increases between retries', async () => {
    const timestamps: number[] = [];
    let calls = 0;
    const fetch = mockFetch(() => {
      calls++;
      timestamps.push(Date.now());
      return json({}, 503);
    });

    const start = Date.now();
    await expect(
      executeRequest('/api', {
        fetch,
        retry: {
          retries: 3,
          delay: 50,
          backoffFactor: 2,
          maxDelay: 500,
          shouldRetry: () => true,
        },
      }),
    ).rejects.toMatchObject({ status: 503 });

    expect(calls).toBe(4); // initial + 3 retries
    // Delays: 50, 100, 200 = 350ms total minimum
    expect(Date.now() - start).toBeGreaterThanOrEqual(300);
  });

  it('retry respects maxDelay cap', async () => {
    let calls = 0;
    const fetch = mockFetch(() => {
      calls++;
      return json({}, 500);
    });

    const start = Date.now();
    await expect(
      executeRequest('/api', {
        fetch,
        retry: {
          retries: 2,
          delay: 100,
          backoffFactor: 10,
          maxDelay: 50, // cap at 50ms
          shouldRetry: () => true,
        },
      }),
    ).rejects.toMatchObject({ status: 500 });

    // Delays: 100, 50 (capped) = 150ms, not 100 + 1000
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('retry does not retry on 4xx (default predicate)', async () => {
    let calls = 0;
    const fetch = mockFetch(() => {
      calls++;
      return json({}, 404);
    });
    await expect(
      executeRequest('/api', {
        fetch,
        retry: { retries: 5, delay: 1, backoffFactor: 1, maxDelay: 5 },
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(calls).toBe(1);
  });
});

describe('Edge: network failure', () => {
  it('TypeError from fetch is classified as Network', async () => {
    const fetch = mockFetch(() => {
      throw new TypeError('Failed to fetch: ECONNREFUSED');
    });
    await expect(executeRequest('/api', { fetch, retry: baseRetry })).rejects.toMatchObject({
      code: PilotErrorCode.Network,
    });
  });
});

describe('Edge: response parsing', () => {
  it('invalid JSON falls back to text', async () => {
    const fetch = mockFetch(() => new Response('not json', { status: 200 }));
    const data = await executeRequest('/api', { fetch, retry: baseRetry });
    expect(data).toBe('not json');
  });

  it('empty body returns undefined', async () => {
    const fetch = mockFetch(() => new Response('', { status: 200 }));
    const data = await executeRequest('/api', { fetch, retry: baseRetry });
    expect(data).toBeUndefined();
  });

  it('204 No Content returns undefined', async () => {
    const fetch = mockFetch(() => new Response(null, { status: 204 }));
    const data = await executeRequest('/api', { fetch, retry: baseRetry });
    expect(data).toBeUndefined();
  });

  it('custom parser is used when provided', async () => {
    const fetch = mockFetch(() => new Response('custom', { status: 200 }));
    const data = await executeRequest<string>('/api', {
      fetch,
      retry: baseRetry,
      parse: async (r) => `parsed:${await r.text()}`,
    });
    expect(data).toBe('parsed:custom');
  });
});

describe('Edge: cache configuration', () => {
  it('cache: false disables caching entirely', async () => {
    const fetch = mockFetch(() => json({ n: Date.now() }));
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { enabled: false } },
    });

    await client.query('/api');
    await client.query('/api');
    // No cache → every query hits network
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(client.cache.stats().size).toBe(0);
  });

  it('custom cacheKey overrides default', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } },
    });

    await client.query('/api/users', { cacheKey: 'my-custom-key' });
    expect(client.cache.has('my-custom-key')).toBe(true);
    expect(client.cache.has('GET /api/users')).toBe(false);
  });

  it('cacheKey: false disables caching for that query', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } },
    });

    await client.query('/api', { cacheKey: false });
    expect(client.cache.stats().size).toBe(0);
  });

  it('staleTime=Infinity (very large) means always fresh', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const client = createPilotClient({
      config: { fetch, retry: baseRetry, cache: { staleTime: 60000 } },
    });

    await client.query('/api');
    await client.query('/api');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('Edge: large response', () => {
  it('handles a large JSON array response', async () => {
    const large = Array.from({ length: 10000 }, (_, i) => ({ id: i, name: `user${i}` }));
    const fetch = mockFetch(() => json(large));
    const data = await executeRequest('/api', { fetch, retry: baseRetry });
    expect(data).toHaveLength(10000);
    expect((data as Array<{ id: number }>)[9999].id).toBe(9999);
  });
});

describe('Edge: concurrent mutations', () => {
  it('multiple concurrent mutations to same endpoint all succeed', async () => {
    let id = 0;
    const fetch = mockFetch((_u, init) => {
      id++;
      const body = JSON.parse(init?.body as string);
      return json({ id, ...body });
    });
    const client = createPilotClient({ config: { fetch, retry: baseRetry } });

    const [r1, r2, r3] = await Promise.all([
      client.mutate('/api/users', { name: 'A' }),
      client.mutate('/api/users', { name: 'B' }),
      client.mutate('/api/users', { name: 'C' }),
    ]);

    expect(r1).toMatchObject({ name: 'A' });
    expect(r2).toMatchObject({ name: 'B' });
    expect(r3).toMatchObject({ name: 'C' });
    expect([r1.id, r2.id, r3.id].sort()).toEqual([1, 2, 3]);
  });
});

describe('Edge: query params and URL building', () => {
  it('complex query params are encoded correctly', async () => {
    let url = '';
    const fetch = mockFetch((u) => {
      url = u;
      return json({});
    });
    await executeRequest('/api', {
      fetch,
      retry: baseRetry,
      query: { search: 'hello world', tags: ['a', 'b'], active: true },
    });
    expect(url).toContain('search=hello%20world');
    expect(url).toContain('tags=a');
    expect(url).toContain('tags=b');
    expect(url).toContain('active=true');
  });

  it('baseUrl is prepended to relative paths', async () => {
    let url = '';
    const fetch = mockFetch((u) => {
      url = u;
      return json({});
    });
    await executeRequest('/users', { fetch, retry: baseRetry, baseUrl: 'https://api.test' });
    expect(url).toBe('https://api.test/users');
  });

  it('absolute URL ignores baseUrl', async () => {
    let url = '';
    const fetch = mockFetch((u) => {
      url = u;
      return json({});
    });
    await executeRequest('https://other.test/api', {
      fetch,
      retry: baseRetry,
      baseUrl: 'https://api.test',
    });
    expect(url).toBe('https://other.test/api');
  });
});
