/**
 * Type-level tests: verify TypeScript types compile correctly.
 * These are compile-time assertions — if this file typechecks, the types are correct.
 */

import {
  PilotError,
  PilotErrorCode,
  type PilotConfig,
  type RetryConfig,
  type CacheConfig,
  type HttpMethod,
  type Headers,
  type QueryParams,
  type AsyncState,
  type Result,
  ok,
  err,
  type SerializableValue,
} from '../src/index.js';

describe('Type-level: PilotError', () => {
  it('PilotError.is narrows type', () => {
    const unknown: unknown = new PilotError('x', { code: PilotErrorCode.Timeout });
    if (PilotError.is(unknown, PilotErrorCode.Timeout)) {
      // Here `unknown` is narrowed to PilotError
      expect(unknown.code).toBe(PilotErrorCode.Timeout);
    }
  });

  it('PilotError.is without code narrows to PilotError', () => {
    const unknown: unknown = new PilotError('x');
    if (PilotError.is(unknown)) {
      expect(unknown.code).toBeDefined();
    }
  });
});

describe('Type-level: config types', () => {
  it('PilotConfig accepts all fields', () => {
    const config: PilotConfig = {
      baseUrl: 'https://api.test',
      headers: { Authorization: 'Bearer x' },
      timeout: 5000,
      credentials: 'include',
      retry: { retries: 3, delay: 1000, backoffFactor: 2, maxDelay: 30000 },
      cache: { staleTime: 30000, gcTime: 300000, enabled: true },
    };
    expect(config.timeout).toBe(5000);
  });

  it('PilotConfig allows partial', () => {
    const config: PilotConfig = { timeout: 1000 };
    expect(config.timeout).toBe(1000);
  });

  it('RetryConfig allows partial', () => {
    const retry: RetryConfig = { retries: 5 };
    expect(retry.retries).toBe(5);
  });

  it('CacheConfig allows partial', () => {
    const cache: CacheConfig = { staleTime: 1000 };
    expect(cache.staleTime).toBe(1000);
  });

  it('HttpMethod is union of methods', () => {
    const methods: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
    expect(methods).toHaveLength(5);
  });
});

describe('Type-level: AsyncState', () => {
  it('idle state', () => {
    const state: AsyncState<number> = { status: 'idle', data: undefined, error: undefined };
    expect(state.status).toBe('idle');
  });

  it('success state', () => {
    const state: AsyncState<string> = { status: 'success', data: 'hello', error: undefined };
    expect(state.data).toBe('hello');
  });

  it('error state', () => {
    const state: AsyncState<number, PilotError> = {
      status: 'error',
      data: undefined,
      error: new PilotError('x'),
    };
    expect(state.error).toBeInstanceOf(PilotError);
  });
});

describe('Type-level: Result', () => {
  it('ok result', () => {
    const r: Result<number> = ok(42);
    if (r.ok) {
      expect(r.value).toBe(42);
    }
  });

  it('err result', () => {
    const r: Result<number, string> = err('failed');
    if (!r.ok) {
      expect(r.error).toBe('failed');
    }
  });
});

describe('Type-level: SerializableValue', () => {
  it('accepts primitives', () => {
    const v: SerializableValue = 'hello';
    expect(v).toBe('hello');
  });

  it('accepts arrays', () => {
    const v: SerializableValue = [1, 2, 3];
    expect(v).toHaveLength(3);
  });

  it('accepts nested objects', () => {
    const v: SerializableValue = { a: { b: { c: 1 } } };
    expect(v).toEqual({ a: { b: { c: 1 } } });
  });

  it('accepts null and undefined', () => {
    const v: SerializableValue[] = [null, undefined];
    expect(v).toHaveLength(2);
  });
});
