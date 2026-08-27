/**
 * Low-level fetch engine: timeout, abort linking, and retry with backoff.
 *
 * This module knows nothing about caching or deduplication. It is responsible
 * for turning a RequestOptions into a parsed response value, applying retry
 * and timeout policies, and translating failures into PilotError instances.
 */

import {
  PilotError,
  PilotErrorCode,
  toPilotError,
  type FetchLike,
  type Headers,
  type HttpMethod,
  type QueryParams,
  type RetryConfig,
} from '@nextpilot/core';
import { resolveUrl, toQueryString } from '@nextpilot/core/internal';

export interface FetchRequestOptions {
  method?: HttpMethod;
  headers?: Headers;
  body?: unknown;
  query?: QueryParams;
  /** External abort signal from the caller (e.g. React unmount). */
  signal?: AbortSignal;
  /** Per-request timeout in ms. */
  timeout?: number;
  /** Per-request retry config. */
  retry?: Required<RetryConfig>;
  /** Fetch implementation override. */
  fetch?: FetchLike;
  /** Base URL for relative paths. */
  baseUrl?: string;
  /** Credentials mode. */
  credentials?: 'omit' | 'same-origin' | 'include';
  /** Custom response parser. Defaults to JSON. */
  parse?: (response: Response) => Promise<unknown>;
  /** Content-Type used when body is an object. Default: application/json. */
  contentType?: string;
}

/** Compose the caller's signal with a timeout signal, returning a controller + cleanup. */
function linkSignals(
  external: AbortSignal | undefined,
  timeoutMs: number | undefined,
): { signal: AbortSignal | undefined; cleanup: () => void } {
  if (!external && (timeoutMs === undefined || timeoutMs <= 0)) {
    return { signal: undefined, cleanup: () => {} };
  }

  const controller = new AbortController();
  const cleanups: (() => void)[] = [];

  if (external) {
    if (external.aborted) controller.abort();
    else {
      const onAbort = () => controller.abort();
      external.addEventListener('abort', onAbort, { once: true });
      cleanups.push(() => external.removeEventListener('abort', onAbort));
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  if (timeoutMs !== undefined && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
    cleanups.push(() => clearTimeout(timer));
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      for (const fn of cleanups) fn();
    },
  };
}

/** Build the final URL with query string. */
function buildUrl(baseUrl: string | undefined, path: string, query?: QueryParams): string {
  return resolveUrl(path, baseUrl) + toQueryString(query);
}

/** Serialize a body value into a fetch-compatible BodyInit. */
function serializeBody(body: unknown, headers: Headers, contentType: string): BodyInit | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return body;
  if (body instanceof ArrayBuffer || body instanceof Uint8Array) return body as BodyInit;
  if (typeof FormData !== 'undefined' && body instanceof FormData) return body;
  if (typeof Blob !== 'undefined' && body instanceof Blob) return body;
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return body;
  if (!('Content-Type' in headers) && !('content-type' in headers)) {
    headers['Content-Type'] = contentType;
  }
  return JSON.stringify(body);
}

/** Convert a fetch failure / non-2xx response into a PilotError. */
async function toResponseError(response: Response): Promise<PilotError> {
  let details: unknown;
  try {
    details = await response.text();
    try {
      details = JSON.parse(details as string);
    } catch {
      // keep as text
    }
  } catch {
    details = undefined;
  }
  const status = response.status;
  const code =
    status === 401
      ? PilotErrorCode.Unauthorized
      : status === 403
        ? PilotErrorCode.Forbidden
        : status === 404
          ? PilotErrorCode.NotFound
          : PilotErrorCode.Http;
  return new PilotError(`Request failed with status ${status}`, {
    code,
    status,
    details,
  });
}

/** Compute the backoff delay for a given attempt. */
function backoffDelay(attempt: number, retry: Required<RetryConfig>): number {
  const base = retry.delay;
  const factor = retry.backoffFactor ** attempt;
  return Math.min(base * factor, retry.maxDelay);
}

/**
 * Execute a request with timeout, abort linking, and retry.
 * Resolves with the parsed response body.
 */
export async function executeRequest<T>(
  path: string,
  options: FetchRequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Headers = { ...options.headers };
  const contentType = options.contentType ?? 'application/json';
  const body = serializeBody(options.body, headers, contentType);
  const url = buildUrl(options.baseUrl, path, options.query);
  const fetchImpl = options.fetch ?? fetch;
  const retry = options.retry ?? { retries: 0, delay: 1000, backoffFactor: 2, maxDelay: 30_000, shouldRetry: () => false };
  const parse = options.parse ?? defaultParse;

  const maxAttempts = Math.max(0, retry.retries) + 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (options.signal?.aborted) {
      throw new PilotError('Request aborted', { code: PilotErrorCode.Aborted });
    }

    const { signal, cleanup } = linkSignals(options.signal, options.timeout);

    try {
      const response = await fetchImpl(url, {
        method,
        headers,
        body,
        signal,
        credentials: options.credentials,
      });

      if (!response.ok) {
        lastError = await toResponseError(response);
      } else {
        const data = (await parse(response)) as T;
        return data;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (options.signal?.aborted) {
          throw new PilotError('Request aborted', { code: PilotErrorCode.Aborted, cause: error });
        }
        lastError = new PilotError(`Request timed out after ${options.timeout ?? 0}ms`, {
          code: PilotErrorCode.Timeout,
          cause: error,
        });
      } else if (error instanceof TypeError) {
        lastError = new PilotError('Network request failed', {
          code: PilotErrorCode.Network,
          cause: error,
        });
      } else {
        lastError = error instanceof PilotError ? error : toPilotError(error, 'Request failed');
      }
    } finally {
      cleanup();
    }

    // Decide whether to retry.
    const isLastAttempt = attempt === maxAttempts - 1;
    if (isLastAttempt) break;

    const shouldRetry = retry.shouldRetry?.(attempt, lastError) ?? false;
    if (!shouldRetry) break;

    const wait = backoffDelay(attempt, retry);
    await sleep(wait, options.signal);
  }

  throw lastError instanceof PilotError ? lastError : toPilotError(lastError);
}

async function defaultParse(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new PilotError('Request aborted', { code: PilotErrorCode.Aborted }));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new PilotError('Request aborted', { code: PilotErrorCode.Aborted }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
