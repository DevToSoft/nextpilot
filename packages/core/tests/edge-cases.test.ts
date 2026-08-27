/**
 * Core edge case tests: error system, config, utils, env boundary conditions.
 */

import {
  PilotError,
  PilotErrorCode,
  toPilotError,
  resolveConfig,
  defaultShouldRetry,
  defaultConfig,
  ok,
  err,
  noop,
  constant,
  isServer,
  isClient,
  isProduction,
  isDevelopment,
  isTest,
  env,
  envBool,
  envInt,
  joinUrl,
  resolveUrl,
  toQueryString,
  shallowEqual,
  createDeferred,
  delay,
  isNonNull,
  isPlainObject,
  mergeDefined,
  toSerializable,
} from '../src/index.js';

describe('PilotError edge cases', () => {
  it('empty message is allowed', () => {
    const e = new PilotError('');
    expect(e.message).toBe('');
    expect(e.code).toBe(PilotErrorCode.Unknown);
  });

  it('custom name override', () => {
    const e = new PilotError('x', { name: 'CustomError' });
    expect(e.name).toBe('CustomError');
  });

  it('cause chain with nested PilotErrors', () => {
    const root = new PilotError('root', { code: PilotErrorCode.Network });
    const mid = new PilotError('mid', { code: PilotErrorCode.Http, cause: root });
    const top = new PilotError('top', { code: PilotErrorCode.Timeout, cause: mid });
    expect(top.cause).toBe(mid);
    expect((top.cause as PilotError).cause).toBe(root);
  });

  it('toJSON does not include cause (no secrets leak)', () => {
    const e = new PilotError('x', { cause: { secret: 'password123' } });
    const json = e.toJSON();
    expect(json).not.toHaveProperty('cause');
  });

  it('PilotError.is with non-object values', () => {
    expect(PilotError.is(null)).toBe(false);
    expect(PilotError.is(undefined)).toBe(false);
    expect(PilotError.is(42)).toBe(false);
    expect(PilotError.is('error')).toBe(false);
    expect(PilotError.is({})).toBe(false);
  });

  it('all error codes are unique strings', () => {
    const codes = Object.values(PilotErrorCode);
    const unique = new Set(codes);
    expect(codes.length).toBe(unique.size);
    expect(codes.every((c) => typeof c === 'string')).toBe(true);
  });
});

describe('toPilotError edge cases', () => {
  it('null input', () => {
    const e = toPilotError(null);
    expect(e).toBeInstanceOf(PilotError);
    expect(e.message).toBe('An unexpected error occurred');
  });

  it('undefined input', () => {
    const e = toPilotError(undefined);
    expect(e).toBeInstanceOf(PilotError);
  });

  it('number input', () => {
    const e = toPilotError(42, 'number error');
    expect(e.message).toBe('number error');
    expect(e.details).toBe(42);
  });

  it('object input', () => {
    const e = toPilotError({ code: 500, msg: 'fail' });
    expect(e.details).toEqual({ code: 500, msg: 'fail' });
  });
});

describe('Config edge cases', () => {
  it('resolveConfig with empty object', () => {
    const cfg = resolveConfig({});
    expect(cfg.timeout).toBe(defaultConfig.timeout);
    expect(cfg.cache.enabled).toBe(true);
  });

  it('resolveConfig with undefined', () => {
    const cfg = resolveConfig(undefined);
    expect(cfg.timeout).toBe(defaultConfig.timeout);
  });

  it('resolveConfig with cache.enabled=false', () => {
    const cfg = resolveConfig({ cache: { enabled: false } });
    expect(cfg.cache.enabled).toBe(false);
    expect(cfg.cache.staleTime).toBe(defaultConfig.cache.staleTime);
  });

  it('resolveConfig retry partial override', () => {
    const cfg = resolveConfig({ retry: { retries: 5 } });
    expect(cfg.retry.retries).toBe(5);
    expect(cfg.retry.delay).toBe(defaultConfig.retry.delay);
    expect(cfg.retry.backoffFactor).toBe(defaultConfig.retry.backoffFactor);
  });

  it('defaultShouldRetry with 429 (rate limit)', () => {
    expect(defaultShouldRetry(0, { status: 429 })).toBe(false);
  });

  it('defaultShouldRetry with 400', () => {
    expect(defaultShouldRetry(0, { status: 400 })).toBe(false);
  });
});

describe('Result type', () => {
  it('ok() constructs success', () => {
    const r = ok(42);
    expect(r.ok).toBe(true);
    expect(r.value).toBe(42);
  });

  it('err() constructs failure', () => {
    const r = err(new Error('x'));
    expect(r.ok).toBe(false);
    expect(r.error).toBeInstanceOf(Error);
  });
});

describe('noop and constant', () => {
  it('noop returns undefined', () => {
    expect(noop()).toBeUndefined();
  });

  it('constant returns a function that always returns the value', () => {
    const f = constant('hello');
    expect(f()).toBe('hello');
    expect(f()).toBe('hello');
  });
});

describe('Utils edge cases', () => {
  it('joinUrl with multiple trailing slashes', () => {
    expect(joinUrl('https://x.test///', '/users')).toBe('https://x.test/users');
  });

  it('joinUrl with empty path', () => {
    expect(joinUrl('https://x.test', '')).toBe('https://x.test/');
  });

  it('resolveUrl with protocol-relative URL', () => {
    // protocol-relative URLs are not http(s):// so they get joined (slashes normalized)
    expect(resolveUrl('//cdn.test/lib', 'https://api.test')).toBe('https://api.test/cdn.test/lib');
  });

  it('toQueryString with nested object', () => {
    // Objects are stringified as [object Object] — this is expected behavior
    expect(toQueryString({ filter: { name: 'x' } as unknown as string })).toContain('filter=');
  });

  it('toQueryString with empty object', () => {
    expect(toQueryString({})).toBe('');
  });

  it('toQueryString with boolean false', () => {
    expect(toQueryString({ active: false })).toBe('?active=false');
  });

  it('toQueryString with 0', () => {
    expect(toQueryString({ count: 0 })).toBe('?count=0');
  });

  it('shallowEqual with different key counts', () => {
    expect(shallowEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });

  it('shallowEqual with NaN', () => {
    // Object.is(NaN, NaN) === true, so shallowEqual returns true
    expect(shallowEqual(NaN, NaN)).toBe(true);
  });

  it('isNonNull with 0 and empty string (falsy but not null)', () => {
    expect(isNonNull(0)).toBe(true);
    expect(isNonNull('')).toBe(true);
    expect(isNonNull(false)).toBe(true);
  });

  it('isPlainObject with Object.create(null)', () => {
    expect(isPlainObject(Object.create(null))).toBe(true);
  });

  it('mergeDefined with empty overrides', () => {
    expect(mergeDefined({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
  });

  it('mergeDefined with all undefined overrides', () => {
    expect(mergeDefined({ a: 1 }, { a: undefined, b: undefined })).toEqual({ a: 1 });
  });

  it('toSerializable with circular reference (throws)', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => toSerializable(circular)).toThrow();
  });
});

describe('delay', () => {
  it('resolves after the specified time', async () => {
    const start = Date.now();
    await delay(50);
    expect(Date.now() - start).toBeGreaterThanOrEqual(40);
  });

  it('rejects immediately if signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(delay(100, controller.signal)).rejects.toThrow();
  });
});

describe('createDeferred', () => {
  it('can be resolved before anyone awaits', async () => {
    const d = createDeferred<string>();
    d.resolve('early');
    expect(await d.promise).toBe('early');
  });
});
