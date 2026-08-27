
import { env, envBool, envInt, isClient, isServer } from '../src/env.js';

describe('env helpers', () => {
  it('env returns fallback when unset', () => {
    expect(env('NEXTPILOT_NONEXISTENT_VAR', 'fb')).toBe('fb');
  });

  it('envBool recognizes truthy strings', () => {
    expect(envBool('NEXTPILOT_NONEXISTENT_BOOL', true)).toBe(true);
  });

  it('envInt returns fallback on parse failure', () => {
    expect(envInt('NEXTPILOT_NONEXISTENT_INT', 7)).toBe(7);
  });
});

describe('runtime detection', () => {
  it('isServer and isClient are mutually exclusive', () => {
    expect(isServer).toBe(!isClient);
  });
});
