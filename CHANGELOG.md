# Changelog

## 0.1.0

Initial Phase 1 foundation.

### Added

- **@nextpilot/core** — `PilotError` / `PilotErrorCode`, `PilotConfig` / `resolveConfig`, shared types, runtime-safe env helpers, and utilities (`joinUrl`, `resolveUrl`, `toQueryString`, `shallowEqual`, `createDeferred`, `delay`).
- **@nextpilot/api** — framework-agnostic `PilotClient` with `query` / `mutate` / `prefetch` / `invalidate`, in-memory `PilotCache` (staleTime / gcTime / pub-sub), `DedupMap` (request deduplication), and `executeRequest` (timeout, abort linking, retry with backoff).
- **@nextpilot/api/react** — `PilotProvider`, `usePilotQuery`, `usePilotMutation` with stale-while-revalidate, loading/error states, and `refresh()`.
- **nextpilot CLI** — `init` (scaffolds config + provider + .env.example) and `doctor` (project health check).
- **apps/playground** — runnable Next.js App Router example with mock API routes demonstrating dedup, cache, SWR, and mutation-driven invalidation.
- **apps/docs** — minimal documentation website.
- Monorepo tooling: pnpm workspaces, Turborepo, TypeScript (strict), ESLint 9 flat config, Prettier, Vitest, Changesets.
- 78 unit tests covering errors, config, utils, env, cache, dedup, fetch engine (timeout/retry/cancel), and client integration.
