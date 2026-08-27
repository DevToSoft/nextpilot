/**
 * React context for the NextPilot client.
 *
 * `PilotProvider` creates (or accepts) a PilotClient and exposes it via
 * context. Hooks consume it via `usePilotClient()`.
 */

'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  type PilotClient,
  createPilotClient,
  type PilotClientOptions,
} from './client.js';
import type { PilotConfig } from '@nextpilot/core';

const PilotClientContext = createContext<PilotClient | null>(null);

export interface PilotProviderProps {
  /** A pre-built client, or config to build one. */
  client?: PilotClient;
  config?: PilotConfig;
  /** Advanced: full client options (cache/dedup overrides). */
  options?: PilotClientOptions;
  children: ReactNode;
}

/**
 * Provide a PilotClient to all child hooks. If no client is supplied, one is
 * created from `config`/`options` and memoized for the lifetime of the provider.
 */
export function PilotProvider({ client, config, options, children }: PilotProviderProps) {
  const resolved = useMemo(() => {
    if (client) return client;
    return createPilotClient({ config, ...options });
  }, [client, config, options]);

  return (
    <PilotClientContext.Provider value={resolved}>{children}</PilotClientContext.Provider>
  );
}

/** Access the PilotClient from context. Throws if used outside a PilotProvider. */
export function usePilotClient(): PilotClient {
  const client = useContext(PilotClientContext);
  if (!client) {
    throw new Error(
      'NextPilot: `usePilotClient()` was called outside of a <PilotProvider>. Wrap your component tree with <PilotProvider>.',
    );
  }
  return client;
}
