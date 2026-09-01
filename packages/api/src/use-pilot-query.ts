/**
 * usePilotQuery — declarative, cached, deduplicated data fetching.
 *
 * Behavior:
 *  - Returns `data` from cache reactively (via useSyncExternalStore).
 *  - Tracks `loading` and `error` for the active request.
 *  - Re-fetches when the path or key-relevant options change.
 *  - Supports stale-while-revalidate via the underlying PilotClient.
 *  - Supports `enabled: false` to skip fetching.
 *  - `refresh()` forces a network request bypassing freshness.
 */

'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { toPilotError, type PilotError } from '@nextpilot/core';
import { usePilotClient } from './react-context.js';
import type { QueryOptions } from './client.js';

export interface UsePilotQueryOptions<TData = unknown> extends QueryOptions<TData> {
  /** When false, the hook will not fetch. Default: true. */
  enabled?: boolean;
  /** Refetch on mount even if the cache entry is fresh. Default: false. */
  refetchOnMount?: boolean;
}

export interface UsePilotQueryResult<TData = unknown> {
  data: TData | undefined;
  loading: boolean;
  error: PilotError | undefined;
  /** Force a network refetch bypassing cache freshness. */
  refresh: () => Promise<void>;
  /** True when the hook is not enabled or has no path. */
  idle: boolean;
}

export function usePilotQuery<TData = unknown>(
  path: string | null | undefined,
  options: UsePilotQueryOptions<TData> = {},
): UsePilotQueryResult<TData> {
  const client = usePilotClient();
  const enabled = options.enabled !== false && path != null;

  // Stable cache key for subscription + effect deps.
  const cacheKey = useMemo(() => {
    if (!path) return false;
    return client.buildCacheKey(path, options as QueryOptions<TData>);
  }, [client, path, options.query, options.method, options.cacheKey, options.cache]);

  // Reactive cache subscription.
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (cacheKey === false) return () => {};
      return client.cache.subscribe(cacheKey, onChange);
    },
    [client, cacheKey],
  );

  const getSnapshot = useCallback(() => {
    if (cacheKey === false) return undefined;
    return client.cache.getSnapshot<TData>(cacheKey);
  }, [client, cacheKey]);

  const data = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  // Loading / error state for the active request.
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<PilotError | undefined>(undefined);
  const requestIdRef = useRef(0);

  // Keep a ref to the latest options so effects/callbacks always read the
  // current values without re-running on every render (avoids stale closures
  // and infinite loops from unstable object references).
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // Serialize options for the effect dependency array without the `enabled`/`refetchOnMount` flags.
  const {
    enabled: _enabled,
    refetchOnMount: _refetchOnMount,
    ...fetchOptions
  } = options;
  const fetchOptionsKey = useMemo(() => JSON.stringify(stabilize(fetchOptions)), [fetchOptions]);
  const refetchOnMount = options.refetchOnMount === true;

  useEffect(() => {
    if (!enabled || !path) {
      setLoading(false);
      return;
    }
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(undefined);

    let active = true;
    client
      .query<TData>(path, {
        ...(optionsRef.current as QueryOptions<TData>),
        force: refetchOnMount,
      })
      .then(() => {
        if (active && requestId === requestIdRef.current) setLoading(false);
      })
      .catch((err: unknown) => {
        if (active && requestId === requestIdRef.current) {
          setLoading(false);
          setError(toPilotError(err));
        }
      });

    return () => {
      active = false;
    };
  }, [client, path, enabled, cacheKey, fetchOptionsKey, refetchOnMount]);

  // Refetch when the cache entry is invalidated (removed) while the hook is mounted.
  const prevDataRef = useRef<TData | undefined>(data);
  useEffect(() => {
    if (!enabled || !path || cacheKey === false) return;
    const hadData = prevDataRef.current !== undefined;
    const nowNoData = data === undefined;
    prevDataRef.current = data;

    if (hadData && nowNoData) {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError(undefined);
      let active = true;
      client
        .query<TData>(path, { ...(optionsRef.current as QueryOptions<TData>), force: true })
        .then(() => {
          if (active && requestId === requestIdRef.current) setLoading(false);
        })
        .catch((err: unknown) => {
          if (active && requestId === requestIdRef.current) {
            setLoading(false);
            setError(toPilotError(err));
          }
        });
      return () => {
        active = false;
      };
    }
  }, [data]);

  const refresh = useCallback(async () => {
    if (!path) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(undefined);
    try {
      await client.query<TData>(path, { ...(optionsRef.current as QueryOptions<TData>), force: true });
      if (requestId === requestIdRef.current) setLoading(false);
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setError(toPilotError(err));
      }
    }
  }, [client, path, fetchOptionsKey]);

  return {
    data,
    loading,
    error,
    refresh,
    idle: !enabled,
  };
}

/** Reduce an options object to a stable, JSON-serializable representation. */
function stabilize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (typeof value === 'function') return '[fn]';
  if (Array.isArray(value)) return value.map(stabilize);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = stabilize(v);
  }
  return out;
}
