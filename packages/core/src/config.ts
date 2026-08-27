/**
 * Shared configuration types and defaults.
 *
 * The `PilotConfig` is the single source of truth for runtime behaviour that
 * crosses package boundaries (e.g. base URL, default timeout, fetch impl).
 * Packages consume it via dependency injection — nothing reads a global.
 */

import type { Headers, HttpMethod } from './types.js';

/** A fetch-compatible function signature. Matches the global `fetch` shape. */
export type FetchLike = typeof fetch;

/** Retry strategy configuration. */
export interface RetryConfig {
  /** Number of retry attempts after the initial failure. Default: 0. */
  retries?: number;
  /** Base delay in ms between retries. Default: 1000. */
  delay?: number;
  /** Multiplier applied to delay after each retry. Default: 2. */
  backoffFactor?: number;
  /** Maximum delay cap in ms. Default: 30000. */
  maxDelay?: number;
  /**
   * Predicate deciding whether a failed attempt should be retried.
   * Defaults to retrying on network errors, timeouts, and 5xx responses.
   */
  shouldRetry?: (attempt: number, error: unknown) => boolean;
}

/** Cache behaviour configuration. */
export interface CacheConfig {
  /** Time in ms during which a cached entry is considered fresh. Default: 0 (always stale). */
  staleTime?: number;
  /** Time in ms after which an unused cache entry is garbage-collected. Default: 300000 (5 min). */
  gcTime?: number;
  /** Disable caching entirely. Default: false. */
  enabled?: boolean;
}

/** The core NextPilot runtime configuration. */
export interface PilotConfig {
  /** Base URL prepended to relative request paths. */
  baseUrl?: string;
  /** Default headers applied to every request. */
  headers?: Headers;
  /** Default request timeout in ms. Default: 30000. */
  timeout?: number;
  /** Default retry configuration. */
  retry?: RetryConfig;
  /** Default cache configuration. */
  cache?: CacheConfig;
  /** Fetch implementation. Defaults to the global `fetch`. */
  fetch?: FetchLike;
  /** Credentials mode forwarded to fetch. Default: 'same-origin'. */
  credentials?: 'omit' | 'same-origin' | 'include';
}

/** Sensible defaults applied when a config field is omitted. */
export const defaultConfig = {
  timeout: 30_000,
  credentials: 'same-origin' as const,
  retry: {
    retries: 0,
    delay: 1_000,
    backoffFactor: 2,
    maxDelay: 30_000,
  },
  cache: {
    staleTime: 0,
    gcTime: 5 * 60_000,
    enabled: true,
  },
};

/** Merge a partial config with defaults, preserving explicit `undefined`-free values. */
export function resolveConfig(config?: PilotConfig): {
  baseUrl?: string;
  headers: Headers;
  timeout: number;
  credentials: 'omit' | 'same-origin' | 'include';
  fetch: FetchLike;
  retry: Required<RetryConfig>;
  cache: Required<CacheConfig>;
} {
  const cfg = config ?? {};
  const r = cfg.retry;
  const c = cfg.cache;
  return {
    baseUrl: cfg.baseUrl,
    headers: { ...cfg.headers },
    timeout: cfg.timeout ?? defaultConfig.timeout,
    credentials: cfg.credentials ?? defaultConfig.credentials,
    fetch: cfg.fetch ?? getDefaultFetch(),
    retry: {
      retries: r?.retries ?? defaultConfig.retry.retries,
      delay: r?.delay ?? defaultConfig.retry.delay,
      backoffFactor: r?.backoffFactor ?? defaultConfig.retry.backoffFactor,
      maxDelay: r?.maxDelay ?? defaultConfig.retry.maxDelay,
      shouldRetry: r?.shouldRetry ?? defaultShouldRetry,
    },
    cache: {
      staleTime: c?.staleTime ?? defaultConfig.cache.staleTime,
      gcTime: c?.gcTime ?? defaultConfig.cache.gcTime,
      enabled: c?.enabled ?? defaultConfig.cache.enabled,
    },
  };
}

/** Default retry predicate: network errors, timeouts, and 5xx responses. */
export function defaultShouldRetry(_attempt: number, error: unknown): boolean {
  if (!error) return false;
  const e = error as { code?: string; status?: number };
  if (e.code === 'TIMEOUT' || e.code === 'NETWORK') return true;
  if (e.code === 'ABORTED') return false;
  return typeof e.status === 'number' && e.status >= 500 && e.status < 600;
}

function getDefaultFetch(): FetchLike {
  if (typeof fetch === 'function') return fetch;
  throw new Error(
    'NextPilot: No global `fetch` is available. Provide a `fetch` implementation in your PilotConfig.',
  );
}

/** HTTP method helpers used by the API package. */
export const METHODS: ReadonlyArray<HttpMethod> = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
