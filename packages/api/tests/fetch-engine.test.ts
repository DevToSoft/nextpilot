
import { executeRequest } from '../src/fetch-engine.js';
import { PilotError, PilotErrorCode } from '@nextpilot/core';
import type { FetchLike } from '@nextpilot/core';

/** Build a fetch mock that returns Response objects. */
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

describe('executeRequest — success', () => {
  it('parses JSON responses', async () => {
    const fetch = mockFetch(() => json({ hello: 'world' }));
    const data = await executeRequest('/api', { fetch, retry: baseRetry });
    expect(data).toEqual({ hello: 'world' });
  });

  it('returns undefined for 204 No Content', async () => {
    const fetch = mockFetch(() => new Response(null, { status: 204 }));
    const data = await executeRequest('/api', { fetch, retry: baseRetry });
    expect(data).toBeUndefined();
  });

  it('sends JSON body and content-type for objects', async () => {
    let captured: RequestInit | undefined;
    const fetch = mockFetch((_u, init) => {
      captured = init;
      return json({ ok: true });
    });
    await executeRequest('/api', {
      method: 'POST',
      body: { name: 'John' },
      fetch,
      retry: baseRetry,
    });
    expect(captured?.method).toBe('POST');
    expect(captured?.body).toBe(JSON.stringify({ name: 'John' }));
    const headers = captured?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('appends query params', async () => {
    let capturedUrl = '';
    const fetch = mockFetch((u) => {
      capturedUrl = u;
      return json({});
    });
    await executeRequest('/api', { query: { a: 1, b: 'x' }, fetch, retry: baseRetry });
    expect(capturedUrl).toContain('a=1');
    expect(capturedUrl).toContain('b=x');
  });
});

describe('executeRequest — errors', () => {
  it('classifies non-2xx as PilotError with status and code', async () => {
    const fetch = mockFetch(() => json({ error: 'nope' }, 404));
    await expect(executeRequest('/api', { fetch, retry: baseRetry })).rejects.toMatchObject({
      code: PilotErrorCode.NotFound,
      status: 404,
    });
  });

  it('classifies 401 as Unauthorized', async () => {
    const fetch = mockFetch(() => json({}, 401));
    await expect(executeRequest('/api', { fetch, retry: baseRetry })).rejects.toMatchObject({
      code: PilotErrorCode.Unauthorized,
    });
  });

  it('classifies network failures (TypeError) as Network', async () => {
    const fetch = mockFetch(() => {
      throw new TypeError('failed to fetch');
    });
    await expect(executeRequest('/api', { fetch, retry: baseRetry })).rejects.toMatchObject({
      code: PilotErrorCode.Network,
    });
  });
});

describe('executeRequest — timeout', () => {
  it('aborts and reports Timeout when the request exceeds timeout', async () => {
    const fetch = mockFetch(
      (_u, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    ) as unknown as FetchLike;
    await expect(
      executeRequest('/api', { fetch, retry: baseRetry, timeout: 20 }),
    ).rejects.toMatchObject({ code: PilotErrorCode.Timeout });
  });
});

describe('executeRequest — cancellation', () => {
  it('reports Aborted when the caller signal is already aborted', async () => {
    const fetch = mockFetch(() => json({}));
    const controller = new AbortController();
    controller.abort();
    await expect(
      executeRequest('/api', { fetch, retry: baseRetry, signal: controller.signal }),
    ).rejects.toMatchObject({ code: PilotErrorCode.Aborted });
  });
});

describe('executeRequest — retry', () => {
  it('retries on 5xx according to shouldRetry, then succeeds', async () => {
    let calls = 0;
    const fetch = mockFetch(() => {
      calls++;
      return calls < 3 ? json({}, 503) : json({ ok: true });
    });
    const data = await executeRequest('/api', {
      fetch,
      retry: {
        retries: 3,
        delay: 1,
        backoffFactor: 1,
        maxDelay: 5,
        shouldRetry: (_a, err) => (err as PilotError)?.status === 503,
      },
    });
    expect(calls).toBe(3);
    expect(data).toEqual({ ok: true });
  });

  it('gives up after max retries and throws the last error', async () => {
    let calls = 0;
    const fetch = mockFetch(() => {
      calls++;
      return json({}, 500);
    });
    await expect(
      executeRequest('/api', {
        fetch,
        retry: {
          retries: 2,
          delay: 1,
          backoffFactor: 1,
          maxDelay: 5,
          shouldRetry: () => true,
        },
      }),
    ).rejects.toMatchObject({ code: PilotErrorCode.Http, status: 500 });
    expect(calls).toBe(3); // initial + 2 retries
  });

  it('does not retry when shouldRetry returns false', async () => {
    let calls = 0;
    const fetch = mockFetch(() => {
      calls++;
      return json({}, 500);
    });
    await expect(
      executeRequest('/api', {
        fetch,
        retry: { retries: 5, delay: 1, backoffFactor: 1, maxDelay: 5, shouldRetry: () => false },
      }),
    ).rejects.toMatchObject({ status: 500 });
    expect(calls).toBe(1);
  });
});
