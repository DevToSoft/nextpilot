/**
 * Shared, runtime-agnostic types used across NextPilot packages.
 *
 * Keep this file free of any implementation so it can be imported by both
 * server-only and client-safe code paths.
 */

/** HTTP methods supported by the Smart API. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** A primitive value that is safe to serialize into a query string or JSON body. */
export type SerializableValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | SerializableValue[]
  | { [key: string]: SerializableValue };

/** A record of header names to header values. */
export type Headers = Record<string, string>;

/** A record of query parameters. */
export type QueryParams = Record<string, SerializableValue>;

/** A discriminated union representing the lifecycle of an async resource. */
export type AsyncState<TData, TError = Error> =
  | { status: 'idle'; data: undefined; error: undefined }
  | { status: 'loading'; data: undefined; error: undefined }
  | { status: 'success'; data: TData; error: undefined }
  | { status: 'error'; data: undefined; error: TError };

/** A successful or failed result, useful for non-throwing call sites. */
export type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

/** Construct a successful Result. */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

/** Construct a failed Result. */
export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

/** A no-op function used as a safe default. */
export const noop = (): void => {};

/** A function that always resolves to a constant. Useful for stubs. */
export const constant =
  <T>(value: T): (() => T) =>
  () =>
    value;
