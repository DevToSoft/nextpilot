
import { resolveConfig, defaultShouldRetry, defaultConfig } from '../src/config.js';
import { PilotError, PilotErrorCode } from '../src/errors.js';

describe('resolveConfig', () => {
  it('applies defaults', () => {
    const cfg = resolveConfig();
    expect(cfg.timeout).toBe(defaultConfig.timeout);
    expect(cfg.credentials).toBe('same-origin');
    expect(cfg.retry.retries).toBe(0);
    expect(cfg.cache.staleTime).toBe(0);
    expect(typeof cfg.fetch).toBe('function');
  });

  it('overrides provided values and keeps defaults for the rest', () => {
    const cfg = resolveConfig({ baseUrl: 'https://api.test', timeout: 5000, retry: { retries: 3 } });
    expect(cfg.baseUrl).toBe('https://api.test');
    expect(cfg.timeout).toBe(5000);
    expect(cfg.retry.retries).toBe(3);
    expect(cfg.retry.delay).toBe(defaultConfig.retry.delay);
  });

  it('clones headers defensively', () => {
    const headers = { Authorization: 'Bearer x' };
    const cfg = resolveConfig({ headers });
    expect(cfg.headers).toEqual(headers);
    expect(cfg.headers).not.toBe(headers);
  });
});

describe('defaultShouldRetry', () => {
  it('retries on 5xx', () => {
    expect(defaultShouldRetry(0, { status: 503 })).toBe(true);
    expect(defaultShouldRetry(0, { status: 404 })).toBe(false);
  });
  it('retries on timeout/network but not abort', () => {
    expect(defaultShouldRetry(0, new PilotError('t', { code: PilotErrorCode.Timeout }))).toBe(true);
    expect(defaultShouldRetry(0, new PilotError('n', { code: PilotErrorCode.Network }))).toBe(true);
    expect(defaultShouldRetry(0, new PilotError('a', { code: PilotErrorCode.Aborted }))).toBe(false);
  });
  it('does not retry on null/undefined', () => {
    expect(defaultShouldRetry(0, null)).toBe(false);
    expect(defaultShouldRetry(0, undefined)).toBe(false);
  });
});
