/**
 * PilotClient — the framework-agnostic Smart API client.
 *
 * Combines a resolved PilotConfig with a PilotCache and DedupMap to provide:
 *  - `query()`: cached, deduplicated GET-style requests with stale-while-revalidate
 *  - `mutate()`: uncached mutations with optional cache invalidation
 *  - `prefetch()`: warm the cache without returning data
 *  - `invalidate()` / `invalidatePrefix()`: cache control
 *
 * The React layer (`@nextpilot/api/react`) wraps this client with hooks.
 */

import {
  type CacheConfig,
  type FetchLike,
  type Headers,
  type HttpMethod,
  type PilotConfig,
  type QueryParams,
  type RetryConfig,
  resolveConfig,
} from '@nextpilot/core';
import { type PilotCache, type CacheSetOptions, createPilotCache } from './cache.js';
import { type DedupMap, createDedupMap } from './dedup.js';
import { executeRequest, type FetchRequestOptions } from './fetch-engine.js';

export interface QueryOptions<TData = unknown> {
  method?: HttpMethod;
  headers?: Headers;
  query?: QueryParams;
  signal?: AbortSignal;
  timeout?: number;
  retry?: RetryConfig;
  cache?: CacheConfig | false;
  /** Top-level staleTime convenience override (ms). Overrides cache.staleTime. */
  staleTime?: number;
  /** Top-level gcTime convenience override (ms). Overrides cache.gcTime. */
  gcTime?: number;
  /** Custom cache key. Defaults to `method + url + query`. Set to false to disable caching. */
  cacheKey?: string | false;
  /** Force a network request, bypassing the freshness check (still writes to cache). */
  force?: boolean;
  /** Custom response parser. */
  parse?: (response: Response) => Promise<TData>;
  fetch?: FetchLike;
}

export interface MutateOptions<TData = unknown> {
  method?: HttpMethod;
  headers?: Headers;
  query?: QueryParams;
  signal?: AbortSignal;
  timeout?: number;
  retry?: RetryConfig;
  /** Cache keys to invalidate after a successful mutation. */
  invalidateKeys?: string[];
  /** Cache key prefixes to invalidate after a successful mutation. */
  invalidatePrefixes?: string[];
  /** Cache key → data to write after a successful mutation. */
  setCache?: Array<{ key: string; data: TData; options?: CacheSetOptions }>;
  /** Custom response parser. */
  parse?: (response: Response) => Promise<TData>;
  fetch?: FetchLike;
}

export interface ClientResolvedConfig {
  baseUrl?: string;
  headers: Headers;
  timeout: number;
  credentials: 'omit' | 'same-origin' | 'include';
  fetch: FetchLike;
  retry: Required<RetryConfig>;
  cache: Required<CacheConfig>;
}

export interface PilotClientOptions {
  config?: PilotConfig;
  cache?: PilotCache;
  dedup?: DedupMap;
}

export class PilotClient {
  readonly cache: PilotCache;
  readonly dedup: DedupMap;
  readonly config: ClientResolvedConfig;

  constructor(options: PilotClientOptions = {}) {
    this.config = resolveConfig(options.config) as ClientResolvedConfig;
    this.cache = options.cache ?? createPilotCache();
    this.dedup = options.dedup ?? createDedupMap();
  }

  /**
   * Compute the cache key for a query. Override via `cacheKey`.
   */
  buildCacheKey(path: string, options: QueryOptions): string | false {
    if (options.cacheKey !== undefined) return options.cacheKey;
    const cacheCfg = this.resolveCacheConfig(options.cache, options.staleTime, options.gcTime);
    if (!cacheCfg.enabled) return false;
    const method = options.method ?? 'GET';
    const query = options.query ? JSON.stringify(options.query) : '';
    return `${method} ${path}${query ? `?${query}` : ''}`;
  }

  /**
   * Fetch a resource, using cache + dedup.
   *
   * - If a fresh cache entry exists, returns it without a network request.
   * - If a stale entry exists, returns it immediately AND refetches in the
   *   background (stale-while-revalidate) unless `revalidate` is `false`.
   * - If no entry exists, performs a deduplicated network request.
   */
  async query<TData = unknown>(path: string, options: QueryOptions<TData> = {}): Promise<TData> {
    const key = this.buildCacheKey(path, options);
    const cacheCfg = this.resolveCacheConfig(options.cache, options.staleTime, options.gcTime);

    // Fresh cache hit — no network (unless forced).
    if (!options.force && key !== false && this.cache.isFresh(key, cacheCfg.staleTime)) {
      const cached = this.cache.getSnapshot<TData>(key);
      if (cached !== undefined) return cached;
    }

    // Stale-while-revalidate: return stale data, refetch in background.
    // Skipped when `force` is set (we want the fresh network result).
    const staleData = key !== false ? this.cache.getSnapshot<TData>(key) : undefined;
    const hasStale =
      !options.force && key !== false && this.cache.has(key) && staleData !== undefined;

    const dedupKey = key !== false ? key : `__nocache__:${path}:${Date.now()}`;
    const runFetch = (): Promise<TData> =>
      this.dedup.track(dedupKey, () =>
        executeRequest<TData>(path, this.toFetchRequestOptions(options)),
      );

    if (hasStale) {
      // `key` is narrowed to `string` here because `hasStale` required `key !== false`.
      const cacheKey = key as string;
      // Fire-and-forget background refetch; resolve with stale data now.
      void runFetch()
        .then((data) => {
          this.cache.set(cacheKey, data, this.toCacheSetOptions(cacheCfg));
        })
        .catch(() => {
          /* background refetch errors are surfaced via the next explicit query */
        });
      return staleData as TData;
    }

    const data = await runFetch();
    if (key !== false) {
      this.cache.set(key, data, this.toCacheSetOptions(cacheCfg));
    }
    return data;
  }

  /**
   * Perform a mutation. Mutations are never cached or deduplicated, but they
   * can invalidate or write cache entries on success.
   */
  async mutate<TData = unknown, TBody = unknown>(
    path: string,
    body?: TBody,
    options: MutateOptions<TData> = {},
  ): Promise<TData> {
    const method = options.method ?? 'POST';
    const data = await executeRequest<TData>(path, {
      ...this.toFetchRequestOptions(options),
      method,
      body,
    });

    for (const key of options.invalidateKeys ?? []) {
      this.cache.invalidate(key);
    }
    for (const prefix of options.invalidatePrefixes ?? []) {
      this.cache.invalidatePrefix(prefix);
    }
    for (const entry of options.setCache ?? []) {
      this.cache.set(entry.key, entry.data, entry.options);
    }
    return data;
  }

  /** Warm the cache for a query without returning data. */
  async prefetch<TData = unknown>(path: string, options: QueryOptions<TData> = {}): Promise<void> {
    try {
      await this.query<TData>(path, { ...options, signal: options.signal });
    } catch {
      /* prefetch failures are non-fatal */
    }
  }

  /** Invalidate a single cache key. */
  invalidate(key: string): boolean {
    return this.cache.invalidate(key);
  }

  /** Invalidate all keys matching a prefix. */
  invalidatePrefix(prefix: string): string[] {
    return this.cache.invalidatePrefix(prefix);
  }

  /** Clear the entire cache. */
  clearCache(): string[] {
    return this.cache.clear();
  }

  // --- internals ---

  private resolveCacheConfig(
    override?: CacheConfig | false,
    staleTimeOverride?: number,
    gcTimeOverride?: number,
  ): Required<CacheConfig> {
    if (override === false) return { enabled: false, staleTime: 0, gcTime: 0 };
    return {
      enabled: override?.enabled ?? this.config.cache.enabled,
      staleTime: staleTimeOverride ?? override?.staleTime ?? this.config.cache.staleTime,
      gcTime: gcTimeOverride ?? override?.gcTime ?? this.config.cache.gcTime,
    };
  }

  private toCacheSetOptions(cacheCfg: Required<CacheConfig>): CacheSetOptions {
    return { staleTime: cacheCfg.staleTime, gcTime: cacheCfg.gcTime };
  }

  private toFetchRequestOptions(
    options: QueryOptions | MutateOptions,
  ): FetchRequestOptions {
    return {
      method: options.method,
      headers: { ...this.config.headers, ...options.headers },
      query: options.query,
      signal: options.signal,
      timeout: options.timeout ?? this.config.timeout,
      retry: this.resolveRetry(options.retry),
      fetch: options.fetch ?? this.config.fetch,
      baseUrl: this.config.baseUrl,
      credentials: this.config.credentials,
      parse: options.parse,
    };
  }

  private resolveRetry(override?: RetryConfig): Required<RetryConfig> {
    if (!override) return this.config.retry;
    const base = this.config.retry;
    return {
      retries: override.retries ?? base.retries,
      delay: override.delay ?? base.delay,
      backoffFactor: override.backoffFactor ?? base.backoffFactor,
      maxDelay: override.maxDelay ?? base.maxDelay,
      shouldRetry: override.shouldRetry ?? base.shouldRetry,
    };
  }
}

/** Create a standalone PilotClient. */
export function createPilotClient(options: PilotClientOptions = {}): PilotClient {
  return new PilotClient(options);
}
