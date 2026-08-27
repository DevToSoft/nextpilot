/**
 * Small, dependency-free utilities shared across NextPilot.
 *
 * Each function is pure and tree-shakeable. Nothing here touches the network,
 * the DOM, or global state.
 */

import type { QueryParams, SerializableValue } from './types.js';

/** Type guard for non-nullish values. Useful with `.filter(isNonNull)`. */
export function isNonNull<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/** Returns true when the value is a plain object (not an array or class instance). */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

/** Shallow merge that only includes keys with non-undefined values. */
export function mergeDefined<T extends Record<string, unknown>>(
  base: T,
  ...overrides: Partial<T>[]
): T {
  const out: Record<string, unknown> = { ...base };
  for (const override of overrides) {
    for (const [key, value] of Object.entries(override)) {
      if (value !== undefined) out[key] = value;
    }
  }
  return out as T;
}

/**
 * Encode a record of query params into a `key=value&...` string.
 * `undefined` and `null` values are skipped. Arrays produce repeated keys.
 */
export function toQueryString(params: QueryParams | undefined): string {
  if (!params) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === undefined || item === null) continue;
        parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(item))}`);
      }
    } else {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

/**
 * Join URL segments, normalizing slashes. Preserves a leading slash and
 * avoids double slashes between segments.
 */
export function joinUrl(base: string | undefined, path: string): string {
  const trimmedBase = base?.replace(/\/+$/, '') ?? '';
  const trimmedPath = path.replace(/^\/+/, '');
  if (trimmedBase === '') return trimmedPath.startsWith('/') ? trimmedPath : `/${trimmedPath}`;
  return `${trimmedBase}/${trimmedPath}`;
}

/** Resolve a URL against an optional base, supporting absolute and relative inputs. */
export function resolveUrl(input: string, base?: string): string {
  // Absolute URLs are returned unchanged — never prepend a base.
  if (/^https?:\/\//i.test(input)) return input;
  // Root-relative paths are joined against the base origin only.
  if (input.startsWith('/')) return joinUrl(base, input);
  return joinUrl(base, `/${input}`);
}

/** Stable, simple object key-path equality check (shallow, one level). */
export function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const aKeys = Object.keys(ao);
  const bKeys = Object.keys(bo);
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i++) {
    const key = aKeys[i]!;
    if (!Object.hasOwn(bo, key) || !Object.is(ao[key], bo[key])) return false;
  }
  return true;
}

/** A deferred promise — useful for synchronizing tests and dedup maps. */
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

export function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Type-safe `setTimeout` that returns a NodeJS.Timeout-compatible handle. */
export type TimeoutHandle = ReturnType<typeof setTimeout>;

export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const handle = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(handle);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Coerce a value to a serializable-safe representation (no-op for primitives). */
export function toSerializable(value: unknown, seen: WeakSet<object> = new WeakSet()): SerializableValue {
  if (value === null || value === undefined) return value as never;
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return value as SerializableValue;
  if (Array.isArray(value)) return value.map((v) => toSerializable(v, seen));
  if (t === 'object') {
    if (seen.has(value as object)) throw new Error('Circular reference detected');
    seen.add(value as object);
    const out: { [key: string]: SerializableValue } = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = toSerializable(v, seen);
    }
    return out;
  }
  return String(value);
}
