/**
 * usePilotMutation — uncached mutations with loading/error state and
 * optional cache invalidation on success.
 */

'use client';

import { useCallback, useRef, useState } from 'react';
import { PilotError, PilotErrorCode, toPilotError } from '@nextpilot/core';
import { usePilotClient } from './react-context.js';
import type { MutateOptions } from './client.js';

export interface UsePilotMutationOptions<TData = unknown> extends MutateOptions<TData> {
  /** Method default. Defaults to POST. */
  method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
}

export interface UsePilotMutationResult<TData = unknown, TBody = unknown> {
  /** Trigger the mutation. Resolves with the response data (and updates state). */
  mutate: (body?: TBody) => Promise<TData>;
  loading: boolean;
  error: PilotError | undefined;
  /** The most recent successful response data. */
  data: TData | undefined;
  /** Reset loading/error/data to initial state. */
  reset: () => void;
}

export function usePilotMutation<TData = unknown, TBody = unknown>(
  path: string | null | undefined,
  options: UsePilotMutationOptions<TData> = {},
): UsePilotMutationResult<TData, TBody> {
  const client = usePilotClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<PilotError | undefined>(undefined);
  const [data, setData] = useState<TData | undefined>(undefined);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const mutate = useCallback(
    async (body?: TBody): Promise<TData> => {
      if (!path) throw new PilotError('No mutation path provided', { code: PilotErrorCode.BadInput });
      setLoading(true);
      setError(undefined);
      try {
        const result = await client.mutate<TData, TBody>(path, body, optionsRef.current);
        setData(result);
        setLoading(false);
        return result;
      } catch (err) {
        const pilotError = toPilotError(err);
        setError(pilotError);
        setLoading(false);
        throw pilotError;
      }
    },
    [client, path],
  );

  const reset = useCallback(() => {
    setLoading(false);
    setError(undefined);
    setData(undefined);
  }, []);

  return { mutate, loading, error, data, reset };
}
