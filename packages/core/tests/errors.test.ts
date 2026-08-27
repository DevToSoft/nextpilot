
import { PilotError, PilotErrorCode, toPilotError } from '../src/errors.js';

describe('PilotError', () => {
  it('constructs with a message and defaults to Unknown code', () => {
    const e = new PilotError('boom');
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(PilotError);
    expect(e.message).toBe('boom');
    expect(e.code).toBe(PilotErrorCode.Unknown);
    expect(e.status).toBeUndefined();
    expect(e.details).toBeUndefined();
  });

  it('preserves code, status, details, and cause', () => {
    const cause = new Error('root');
    const e = new PilotError('wrapped', {
      code: PilotErrorCode.Http,
      status: 503,
      details: { requestId: 'abc' },
      cause,
    });
    expect(e.code).toBe(PilotErrorCode.Http);
    expect(e.status).toBe(503);
    expect(e.details).toEqual({ requestId: 'abc' });
    expect(e.cause).toBe(cause);
  });

  it('type-guards with PilotError.is', () => {
    const e = new PilotError('x', { code: PilotErrorCode.Timeout });
    expect(PilotError.is(e)).toBe(true);
    expect(PilotError.is(e, PilotErrorCode.Timeout)).toBe(true);
    expect(PilotError.is(e, PilotErrorCode.Network)).toBe(false);
    expect(PilotError.is(new Error('plain'))).toBe(false);
    expect(PilotError.is(null)).toBe(false);
  });

  it('serializes to a safe JSON object', () => {
    const e = new PilotError('x', {
      code: PilotErrorCode.Http,
      status: 404,
      details: { path: '/users' },
    });
    expect(e.toJSON()).toEqual({
      name: 'PilotError',
      message: 'x',
      code: PilotErrorCode.Http,
      status: 404,
      details: { path: '/users' },
    });
  });

  it('produces a readable toString', () => {
    const e = new PilotError('not found', { code: PilotErrorCode.Http, status: 404 });
    expect(e.toString()).toBe('PilotError [HTTP] status=404 not found');
  });
});

describe('toPilotError', () => {
  it('returns PilotError instances unchanged', () => {
    const original = new PilotError('x', { code: PilotErrorCode.Timeout });
    expect(toPilotError(original)).toBe(original);
  });

  it('wraps plain Errors', () => {
    const wrapped = toPilotError(new Error('plain'));
    expect(wrapped).toBeInstanceOf(PilotError);
    expect(wrapped.message).toBe('plain');
    expect(wrapped.cause).toBeInstanceOf(Error);
  });

  it('wraps strings', () => {
    expect(toPilotError('oops').message).toBe('oops');
  });

  it('wraps arbitrary values with a fallback message', () => {
    const wrapped = toPilotError(42, 'fallback');
    expect(wrapped.message).toBe('fallback');
    expect(wrapped.details).toBe(42);
  });
});
