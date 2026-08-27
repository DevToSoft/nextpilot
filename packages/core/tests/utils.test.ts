
import {
  isNonNull,
  isPlainObject,
  mergeDefined,
  toQueryString,
  joinUrl,
  resolveUrl,
  shallowEqual,
  createDeferred,
  toSerializable,
} from '../src/utils.js';

describe('isNonNull', () => {
  it('filters null and undefined', () => {
    expect([1, null, 2, undefined, 3].filter(isNonNull)).toEqual([1, 2, 3]);
  });
});

describe('isPlainObject', () => {
  it('accepts plain objects', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject({ a: 1 })).toBe(true);
  });
  it('rejects arrays, null, and class instances', () => {
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject(new Date())).toBe(false);
  });
});

describe('mergeDefined', () => {
  it('only overrides with defined values', () => {
    expect(mergeDefined({ a: 1, b: 2 }, { a: undefined, b: 3 })).toEqual({ a: 1, b: 3 });
  });
});

describe('toQueryString', () => {
  it('skips null/undefined and encodes', () => {
    expect(toQueryString({ a: 1, b: undefined, c: null, d: 'x y' })).toBe('?a=1&d=x%20y');
  });
  it('encodes arrays as repeated keys', () => {
    expect(toQueryString({ id: [1, 2, 3] })).toBe('?id=1&id=2&id=3');
  });
  it('returns empty string for undefined', () => {
    expect(toQueryString(undefined)).toBe('');
  });
});

describe('joinUrl', () => {
  it('joins base and path without double slashes', () => {
    expect(joinUrl('https://api.test/', '/users')).toBe('https://api.test/users');
    expect(joinUrl(undefined, 'users')).toBe('/users');
    expect(joinUrl('', '/users')).toBe('/users');
  });
});

describe('resolveUrl', () => {
  it('resolves absolute urls ignoring base', () => {
    expect(resolveUrl('https://x.test/api', 'https://api.test')).toBe('https://x.test/api');
  });
  it('resolves relative paths against base', () => {
    expect(resolveUrl('users', 'https://api.test')).toBe('https://api.test/users');
    expect(resolveUrl('/users', 'https://api.test')).toBe('https://api.test/users');
  });
});

describe('shallowEqual', () => {
  it('compares primitives and one-level objects', () => {
    expect(shallowEqual(1, 1)).toBe(true);
    expect(shallowEqual({ a: 1 }, { a: 1 })).toBe(true);
    expect(shallowEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(shallowEqual({ a: 1, b: 2 }, { a: 1 })).toBe(false);
  });
});

describe('createDeferred', () => {
  it('resolves', async () => {
    const d = createDeferred<number>();
    d.resolve(42);
    expect(await d.promise).toBe(42);
  });
  it('rejects', async () => {
    const d = createDeferred<number>();
    d.reject('nope');
    await expect(d.promise).rejects.toBe('nope');
  });
});

describe('toSerializable', () => {
  it('passes through primitives', () => {
    expect(toSerializable('s')).toBe('s');
    expect(toSerializable(1)).toBe(1);
    expect(toSerializable(true)).toBe(true);
  });
  it('walks objects and arrays', () => {
    expect(toSerializable({ a: 1, b: { c: 2 } })).toEqual({ a: 1, b: { c: 2 } });
    expect(toSerializable([1, 'x'])).toEqual([1, 'x']);
  });
});
