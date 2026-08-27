/**
 * @nextpilot/api/react — React bindings for the Smart API.
 *
 * Requires `react` >= 18 as a peer dependency.
 */

'use client';

export { PilotProvider, usePilotClient } from './react-context.js';
export type { PilotProviderProps } from './react-context.js';

export { usePilotQuery } from './use-pilot-query.js';
export type { UsePilotQueryOptions, UsePilotQueryResult } from './use-pilot-query.js';

export { usePilotMutation } from './use-pilot-mutation.js';
export type {
  UsePilotMutationOptions,
  UsePilotMutationResult,
} from './use-pilot-mutation.js';

// Re-export the framework-agnostic client for convenience.
export { PilotClient, createPilotClient } from './client.js';
export type { PilotClientOptions, QueryOptions, MutateOptions } from './client.js';
