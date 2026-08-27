/**
 * Environment detection helpers.
 *
 * These are intentionally simple and side-effect free. They never access
 * process.env values directly beyond the boolean flags NextPilot needs.
 */

/** True when running in a Node/server runtime (no DOM available). */
export const isServer: boolean =
  typeof window === 'undefined' || typeof document === 'undefined';

/** True when running in a browser-like runtime with a DOM. */
export const isClient: boolean = !isServer;

/** True when NODE_ENV is set to "production". */
export const isProduction: boolean = processEnv('NODE_ENV') === 'production';

/** True when NODE_ENV is set to "development". */
export const isDevelopment: boolean = processEnv('NODE_ENV') === 'development';

/** True when NODE_ENV is set to "test". */
export const isTest: boolean = processEnv('NODE_ENV') === 'test';

function processEnv(name: string): string | undefined {
  // Guard against environments where globalThis.process is undefined.
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = globalThis as any;
    return g.process?.env?.[name];
  } catch {
    return undefined;
  }
}

/**
 * Read an environment variable in a runtime-safe way.
 *
 * Returns `fallback` when the variable is unset or empty. This is the only
 * function in NextPilot that touches `process.env`; everything else should
 * route through here so server-only access stays centralized.
 *
 * NOTE: This must only be called from server-only code paths. Never use it to
 * read secrets into client bundles.
 */
export function env(name: string, fallback?: string): string | undefined {
  const value = processEnv(name);
  if (value === undefined || value === '') return fallback;
  return value;
}

/** Read a boolean environment variable. Recognizes true/1/yes (case-insensitive). */
export function envBool(name: string, fallback = false): boolean {
  const value = env(name);
  if (value === undefined) return fallback;
  return /^(true|1|yes)$/i.test(value);
}

/** Read a numeric environment variable. Returns `fallback` on parse failure. */
export function envInt(name: string, fallback: number): number {
  const value = env(name);
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}
