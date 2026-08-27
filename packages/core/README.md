# @nextpilot/core

Core configuration, error system, shared types, and environment handling for NextPilot.

## Installation

```bash
npm install @nextpilot/core
```

## Why it exists

Every other NextPilot package depends on a single, stable error type, a shared config shape, and runtime-safe utilities. `@nextpilot/core` provides those primitives so packages can interoperate without circular dependencies.

## Usage

### PilotError

```ts
import { PilotError, PilotErrorCode } from '@nextpilot/core';

throw new PilotError('User not found', {
  code: PilotErrorCode.NotFound,
  status: 404,
  details: { userId: 42 },
});

if (PilotError.is(err, PilotErrorCode.Timeout)) {
  // handle timeout
}
```

### Config

```ts
import { resolveConfig } from '@nextpilot/core';

const cfg = resolveConfig({
  baseUrl: 'https://api.example.com',
  timeout: 10_000,
  retry: { retries: 3 },
});
```

### Environment

```ts
import { isServer, env, envBool } from '@nextpilot/core';

if (isServer) {
  const secret = env('DATABASE_URL');
  const enabled = envBool('FEATURE_FLAGS', false);
}
```

## API reference

- `PilotError` — canonical error class with `code`, `status`, `details`, `cause`.
- `PilotErrorCode` — stable error code constants.
- `toPilotError(value)` — coerce any thrown value into a `PilotError`.
- `PilotConfig`, `resolveConfig(config?)` — runtime configuration.
- `RetryConfig`, `CacheConfig` — sub-config shapes.
- `isServer`, `isClient`, `isProduction`, `isDevelopment`, `isTest` — runtime flags.
- `env`, `envBool`, `envInt` — runtime-safe env access (server-only).
- `joinUrl`, `resolveUrl`, `toQueryString`, `shallowEqual`, `createDeferred`, `delay` — utilities.

## License

MIT
