/**
 * @nextpilot/api — framework-agnostic entry point.
 *
 * Exposes the Smart API client, cache, and dedup primitives. React hooks
 * live in `@nextpilot/api/react`.
 */

export { PilotClient, createPilotClient } from './client.js';
export type {
  PilotClientOptions,
  QueryOptions,
  MutateOptions,
  ClientResolvedConfig,
} from './client.js';

export { PilotCache, createPilotCache } from './cache.js';
export type { CacheEntry, CacheSetOptions, CacheStats } from './cache.js';

export { DedupMap, createDedupMap } from './dedup.js';

export { executeRequest } from './fetch-engine.js';
export type { FetchRequestOptions } from './fetch-engine.js';
