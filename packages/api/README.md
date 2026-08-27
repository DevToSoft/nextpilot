# @nextpilot/api

Smart API client for NextPilot: `usePilotQuery`, `usePilotMutation`, cache, deduplication, retry, timeout, and cancellation.

## Installation

```bash
npm install @nextpilot/api @nextpilot/core
```

React hooks require `react` >= 18 as a peer dependency.

## Why it exists

Data fetching in Next.js apps usually means hand-rolling cache invalidation, request deduplication, retry, timeout, and cancellation. `@nextpilot/api` provides these primitives with explicit, type-safe APIs — no hidden magic.

## Usage

### Provider

```tsx
'use client';
import { PilotProvider } from '@nextpilot/api/react';

export function Providers({ children }) {
  return (
    <PilotProvider config={{ baseUrl: 'https://api.example.com', timeout: 10000 }}>
      {children}
    </PilotProvider>
  );
}
```

### Query

```tsx
'use client';
import { usePilotQuery } from '@nextpilot/api/react';

type User = { id: number; name: string };

export function UserList() {
  const { data, loading, error, refresh } = usePilotQuery<User[]>('/api/users', {
    staleTime: 30_000,
  });

  if (loading) return <p>Loading…</p>;
  if (error) return <p>{error.message}</p>;
  return <ul>{data?.map((u) => <li key={u.id}>{u.name}</li>)}</ul>;
}
```

### Mutation

```tsx
'use client';
import { usePilotMutation } from '@nextpilot/api/react';

export function CreateUser() {
  const { mutate, loading } = usePilotMutation('/api/users', {
    invalidatePrefixes: ['GET /api/users'],
  });

  return (
    <button disabled={loading} onClick={() => mutate({ name: 'John' })}>
      Create
    </button>
  );
}
```

### Framework-agnostic client

```ts
import { createPilotClient } from '@nextpilot/api';

const client = createPilotClient({ config: { baseUrl: 'https://api.example.com' } });
const users = await client.query<User[]>('/api/users');
await client.mutate('/api/users', { name: 'John' }, { invalidatePrefixes: ['GET /api/users'] });
```

## Features

- **Cache** — in-memory, `staleTime` / `gcTime`, invalidation by key or prefix, pub/sub for React.
- **Deduplication** — concurrent requests for the same key share a single network call.
- **Stale-while-revalidate** — stale data is returned immediately while a refetch runs in the background.
- **Retry** — configurable retries with exponential backoff and a `shouldRetry` predicate.
- **Timeout** — per-request timeout via `AbortController`.
- **Cancellation** — pass an `AbortSignal` to cancel in-flight requests.
- **Type-safe** — generics on every query and mutation.

## API reference

### `usePilotQuery<TData>(path, options?)`

Returns `{ data, loading, error, refresh, idle }`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | Skip fetching when false |
| `refetchOnMount` | `boolean` | `false` | Force refetch on mount even if fresh |
| `staleTime` | `number` | `0` | ms during which cached data is fresh |
| `gcTime` | `number` | `300000` | ms before unused entries are GC'd |
| `timeout` | `number` | `30000` | request timeout in ms |
| `retry` | `RetryConfig` | `{ retries: 0 }` | retry policy |
| `cacheKey` | `string \| false` | auto | override or disable caching |
| `signal` | `AbortSignal` | — | cancel the request |

### `usePilotMutation<TData, TBody>(path, options?)`

Returns `{ mutate, loading, error, data, reset }`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `method` | `HttpMethod` | `POST` | HTTP method |
| `invalidateKeys` | `string[]` | — | cache keys to invalidate on success |
| `invalidatePrefixes` | `string[]` | — | cache key prefixes to invalidate on success |
| `setCache` | `Array<{key, data, options?}>` | — | cache entries to write on success |

### `PilotClient`

Framework-agnostic. Methods: `query`, `mutate`, `prefetch`, `invalidate`, `invalidatePrefix`, `clearCache`. Properties: `cache`, `dedup`, `config`.

## Common mistakes

- **Calling hooks outside a `PilotProvider`** — throws a clear error. Wrap your tree.
- **Trusting client-side cache as a security boundary** — it is a performance optimization only.
- **Forgetting to invalidate after mutations** — use `invalidateKeys` / `invalidatePrefixes`.

## License

MIT
