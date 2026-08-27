/**
 * @jest-environment ./tests/jsdom-env.ts
 */

/**
 * React hooks rendering tests: usePilotQuery and usePilotMutation.
 * Uses jsdom + @testing-library/react.
 */

import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import React, { useState } from 'react';
import { PilotProvider, usePilotQuery, usePilotMutation } from '../src/react.js';
import type { FetchLike, PilotConfig } from '@nextpilot/core';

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

function makeWrapper(fetch: FetchLike, config?: Partial<PilotConfig>) {
  return ({ children }: { children: React.ReactNode }) => (
    <PilotProvider config={{ fetch, ...config }}>{children}</PilotProvider>
  );
}

const baseRetry = { retries: 0, delay: 1, backoffFactor: 2, maxDelay: 10, shouldRetry: () => false };

describe('usePilotQuery — rendering', () => {
  it('renders loading then data', async () => {
    const fetch = mockFetch(() => json([{ id: 1, name: 'Ada' }]));
    const wrapper = makeWrapper(fetch, { retry: baseRetry });

    function Comp() {
      const { data, loading } = usePilotQuery<{ id: number; name: string }[]>('/api/users');
      return (
        <div>
          {loading && <p>Loading</p>}
          {data && <ul>{data.map((u) => <li key={u.id}>{u.name}</li>)}</ul>}
        </div>
      );
    }

    render(<Comp />, { wrapper });
    expect(screen.getByText('Loading')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Ada')).toBeTruthy());
  });

  it('renders error on failure', async () => {
    const fetch = mockFetch(() => json({ error: 'nope' }, 500));
    const wrapper = makeWrapper(fetch, { retry: baseRetry });

    function Comp() {
      const { error, loading } = usePilotQuery('/api/users');
      return (
        <div>
          {loading && <p>Loading</p>}
          {error && <p role="alert">{error.message}</p>}
        </div>
      );
    }

    render(<Comp />, { wrapper });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('500');
  });

  it('does not fetch when enabled is false', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const wrapper = makeWrapper(fetch, { retry: baseRetry });

    function Comp() {
      const { data, idle } = usePilotQuery('/api/users', { enabled: false });
      return (
        <div>
          {idle && <p>Idle</p>}
          {data && <p>Data</p>}
        </div>
      );
    }

    render(<Comp />, { wrapper });
    expect(screen.getByText('Idle')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refresh() forces a refetch', async () => {
    let version = 0;
    const fetch = mockFetch(async () => {
      version++;
      return json({ v: version });
    });
    const wrapper = makeWrapper(fetch, { retry: baseRetry, cache: { staleTime: 60000 } });

    function Comp() {
      const { data, refresh } = usePilotQuery<{ v: number }>('/api');
      return (
        <div>
          <span>{data?.v ?? 'none'}</span>
          <button onClick={() => refresh()}>Refresh</button>
        </div>
      );
    }

    render(<Comp />, { wrapper });
    await waitFor(() => expect(screen.getByText('1')).toBeTruthy());
    fireEvent.click(screen.getByText('Refresh'));
    await waitFor(() => expect(screen.getByText('2')).toBeTruthy());
  });

  it('deduplicates concurrent hooks for the same key', async () => {
    const fetch = mockFetch(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return json({ ok: true });
    });
    const wrapper = makeWrapper(fetch, { retry: baseRetry });

    function Comp() {
      usePilotQuery('/api/users');
      const { data } = usePilotQuery('/api/users');
      return <div>{data ? 'loaded' : 'loading'}</div>;
    }

    render(<Comp />, { wrapper });
    await waitFor(() => expect(screen.getByText('loaded')).toBeTruthy());
    // Both hooks share one request
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('returns cached data on re-mount (cache survives unmount)', async () => {
    const fetch = mockFetch(() => json({ ok: true }));
    const wrapper = makeWrapper(fetch, {
      retry: baseRetry,
      cache: { staleTime: 60000, gcTime: 60000 },
    });

    function Comp() {
      const { data } = usePilotQuery<{ ok: boolean }>('/api');
      return <div>{data ? 'yes' : 'no'}</div>;
    }

    const { unmount } = render(<Comp />, { wrapper });
    await waitFor(() => expect(screen.getByText('yes')).toBeTruthy());
    unmount();

    // Wait a bit to ensure unmount cleanup is done
    await new Promise((r) => setTimeout(r, 10));

    // Re-mount — data should appear from cache (possibly after a quick refetch)
    render(<Comp />, { wrapper });
    await waitFor(() => expect(screen.getByText('yes')).toBeTruthy());
    // At most 2 fetches (initial + one refetch on remount), not more
    const calls = (fetch as unknown as ReturnType<typeof jest.fn>).mock.calls.length;
    expect(calls).toBeLessThanOrEqual(2);
  });
});

describe('usePilotMutation — rendering', () => {
  it('mutates and updates loading state', async () => {
    const fetch = mockFetch((_url, init) => {
      const body = JSON.parse(init?.body as string);
      return json({ id: 99, ...body });
    });
    const wrapper = makeWrapper(fetch, { retry: baseRetry });

    function Comp() {
      const { mutate, loading, data } = usePilotMutation<{ id: number; name: string }>('/api/users');
      return (
        <div>
          <button onClick={() => mutate({ name: 'John' })} disabled={loading}>
            {loading ? 'Creating' : 'Create'}
          </button>
          {data && <p>Created #{data.id}</p>}
        </div>
      );
    }

    render(<Comp />, { wrapper });
    fireEvent.click(screen.getByText('Create'));
    expect(screen.getByText('Creating')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Created #99')).toBeTruthy());
  });

  it('shows error on mutation failure', async () => {
    const fetch = mockFetch(() => json({ error: 'bad' }, 422));
    const wrapper = makeWrapper(fetch, { retry: baseRetry });

    function Comp() {
      const { mutate, error } = usePilotMutation('/api/users');
      return (
        <div>
          <button onClick={() => mutate({}).catch(() => {})}>Create</button>
          {error && <p role="alert">{error.message}</p>}
        </div>
      );
    }

    render(<Comp />, { wrapper });
    fireEvent.click(screen.getByText('Create'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  });

  it('invalidates cache on success (query refetches)', async () => {
    let count = 0;
    const fetch = mockFetch((_url, init) => {
      if (init?.method === 'POST') {
        count++;
        return json({ id: count });
      }
      // GET
      return json({ count });
    });
    const wrapper = makeWrapper(fetch, { retry: baseRetry, cache: { staleTime: 60000 } });

    function Comp() {
      const { data } = usePilotQuery<{ count: number }>('/api/users');
      const { mutate } = usePilotMutation('/api/users', {
        invalidatePrefixes: ['GET /api/users'],
      });
      return (
        <div>
          <span data-testid="count">{data?.count ?? 'none'}</span>
          <button onClick={() => mutate({})}>Add</button>
        </div>
      );
    }

    render(<Comp />, { wrapper });
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('0'));

    fireEvent.click(screen.getByText('Add'));
    // After mutation, cache invalidated → query refetches → count increments
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('1'));
  });

  it('reset() clears state', async () => {
    const fetch = mockFetch(() => json({ id: 1 }));
    const wrapper = makeWrapper(fetch, { retry: baseRetry });

    function Comp() {
      const { mutate, data, reset } = usePilotMutation<{ id: number }>('/api/users');
      return (
        <div>
          <button onClick={() => mutate({})}>Create</button>
          <button onClick={reset}>Reset</button>
          {data && <p>Has data</p>}
        </div>
      );
    }

    render(<Comp />, { wrapper });
    fireEvent.click(screen.getByText('Create'));
    await waitFor(() => expect(screen.getByText('Has data')).toBeTruthy());
    fireEvent.click(screen.getByText('Reset'));
    expect(screen.queryByText('Has data')).toBeNull();
  });
});

describe('usePilotClient — context', () => {
  it('throws when used outside PilotProvider', () => {
    function Comp() {
      usePilotQuery('/api');
      return <div>nope</div>;
    }

    // Suppress error output for this test
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Comp />)).toThrow(/PilotProvider/);
    spy.mockRestore();
  });
});
