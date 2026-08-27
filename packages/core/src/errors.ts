/**
 * Canonical error codes used across NextPilot.
 *
 * Codes are stable, machine-readable identifiers. Never reuse a code for a
 * different meaning once it has shipped — add a new one instead.
 */
export const PilotErrorCode = {
  /** The request was aborted via an AbortSignal. */
  Aborted: 'ABORTED',
  /** The request exceeded its configured timeout. */
  Timeout: 'TIMEOUT',
  /** A network-level failure occurred (offline, DNS, CORS, etc.). */
  Network: 'NETWORK',
  /** The server responded with a non-2xx status. */
  Http: 'HTTP',
  /** The response could not be parsed as expected. */
  Parse: 'PARSE',
  /** The caller supplied invalid arguments before any request was made. */
  BadInput: 'BAD_INPUT',
  /** A cache operation failed. */
  Cache: 'CACHE',
  /** Authentication failed or is missing. */
  Unauthorized: 'UNAUTHORIZED',
  /** The caller is not permitted to perform the operation. */
  Forbidden: 'FORBIDDEN',
  /** The requested resource was not found. */
  NotFound: 'NOT_FOUND',
  /** The requested feature is not implemented yet. */
  NotImplemented: 'NOT_IMPLEMENTED',
  /** An otherwise unclassified error. */
  Unknown: 'UNKNOWN',
} as const;

export type PilotErrorCode = (typeof PilotErrorCode)[keyof typeof PilotErrorCode];

export interface PilotErrorOptions {
  code?: PilotErrorCode;
  /** HTTP status code, when applicable. */
  status?: number;
  /** Structured, non-sensitive additional context. */
  details?: unknown;
  /** The underlying error or value that caused this one. */
  cause?: unknown;
  /** Override the constructor name shown in stack traces / logs. */
  name?: string;
}

/**
 * The single error class used throughout NextPilot.
 *
 * It exposes a stable, minimal surface (status, message, code, details, cause)
 * and intentionally avoids leaking internal implementation details.
 */
export class PilotError extends Error {
  readonly code: PilotErrorCode;
  readonly status?: number;
  readonly details?: unknown;
  // `cause` is inherited from the native Error (set via super). We intentionally
  // do NOT redeclare it as a class field: with useDefineForClassFields (ES2022),
  // a declared field would be re-initialized to undefined and clobber the cause.

  constructor(message: string, options: PilotErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = options.name ?? 'PilotError';
    this.code = options.code ?? PilotErrorCode.Unknown;
    this.status = options.status;
    this.details = options.details;

    // Restore prototype chain when compiled to ES5-ish targets.
    Object.setPrototypeOf(this, PilotError.prototype);
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, PilotError);
    }
  }

  /**
   * Returns true if the given value is a PilotError with the specified code.
   * If no code is provided, returns true for any PilotError.
   */
  static is(value: unknown, code?: PilotErrorCode): value is PilotError {
    if (!(value instanceof PilotError)) return false;
    return code === undefined || value.code === code;
  }

  /** Serialize to a safe, JSON-friendly representation (no secrets). */
  toJSON(): {
    name: string;
    message: string;
    code: PilotErrorCode;
    status?: number;
    details?: unknown;
  } {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      status: this.status,
      details: this.details,
    };
  }

  /** Human-readable representation suitable for logging (no secrets). */
  override toString(): string {
    const parts = [`${this.name} [${this.code}]`];
    if (this.status !== undefined) parts.push(`status=${this.status}`);
    parts.push(this.message);
    return parts.join(' ');
  }
}

/**
 * Wrap an unknown thrown value into a PilotError, preserving useful context.
 * If the value is already a PilotError it is returned unchanged.
 */
export function toPilotError(value: unknown, fallbackMessage = 'An unexpected error occurred'): PilotError {
  if (value instanceof PilotError) return value;

  if (value instanceof Error) {
    return new PilotError(value.message || fallbackMessage, {
      code: PilotErrorCode.Unknown,
      cause: value,
    });
  }

  if (typeof value === 'string') {
    return new PilotError(value, { code: PilotErrorCode.Unknown });
  }

  return new PilotError(fallbackMessage, {
    code: PilotErrorCode.Unknown,
    details: value,
  });
}
