# NextPilot — Agent Notes

Project-specific guidance for working in this repo.

## Toolchain

- **Package manager:** npm 11+. Node >= 18.18.
- **Monorepo:** npm workspaces + Turborepo.
- **Build:** `tsup` (ESM + DTS) for packages; `next build` for apps.
- **Test:** Jest 30 + ts-jest (ESM mode). jsdom for React hooks tests.
- **Lint:** ESLint 9 flat config at repo root (`eslint.config.js`).
- **Format:** Prettier (`.prettierrc.json`).
- **Releases:** Changesets.

## Repository layout

- `nextpilot/` — monorepo: only `packages/` (core, api, cli) + tooling. No apps.
- `nextpilot-website/` — separate repo (sibling folder): `docs/` + `playground/` Next.js apps.
  - Uses `file:../../nextpilot/packages/...` to reference local packages during dev.
  - Packages must be built (`npm run build` in nextpilot/) before website can build.

## Common commands

```bash
npm install           # install all workspace deps
npm run build         # build all packages + apps (turbo)
npm test              # run all tests (turbo, builds deps first)
npm run typecheck     # tsc --noEmit across all packages
npm run lint          # eslint across all packages
npm run format        # prettier write

# Single package
npm run build -w @nextpilot/core
npm test -w @nextpilot/api
npm run build -w nextpilot      # the CLI package

# Run the website (docs + playground) — separate repo at ../nextpilot-website
cd ../nextpilot-website && npm run dev        # both docs + playground in parallel
cd ../nextpilot-website && npm run dev -w @nextpilot/playground   # playground only
cd ../nextpilot-website && npm run dev -w @nextpilot/docs         # docs only
```

## Architecture notes

- `@nextpilot/core` is the foundation: `PilotError`, config, types, env, utils. No React.
  - Public API via `@nextpilot/core`; internal helpers via `@nextpilot/core/internal` (not semver).
- `@nextpilot/api` is framework-agnostic (`PilotClient`, `PilotCache`, `DedupMap`, `executeRequest`).
  - React hooks live in `@nextpilot/api/react` and require `react` >= 18 as an optional peer dep.
  - The cache engine is custom in-memory (Map-based) with `staleTime`/`gcTime`, pub/sub for `useSyncExternalStore`.
- `nextpilot` CLI (`packages/cli`) is dependency-free (no commander/chalk). Entry: `src/cli.ts`, built with a shebang banner.

## Gotchas learned

- `@nextpilot/core` must be built (`npm run build -w @nextpilot/core`) before `@nextpilot/api` tests can resolve it — package `exports` point to `dist/`. Turbo's `test` task already declares `dependsOn: ["^build"]`.
- Jest configs are per-package (`jest.config.ts`). API tests map `@nextpilot/core` to source via `moduleNameMapper`.
- CLI tests need `NODE_OPTIONS=--experimental-vm-modules` because `src/project.ts` uses `import.meta.url`.
- API hooks tests use a custom jsdom environment (`tests/jsdom-env.ts`) that polyfills Node.js Fetch API globals (`Response`, `Request`, `Headers`) into jsdom.
- Do **not** redeclare `cause` as a class field on `PilotError`: with `useDefineForClassFields` (ES2022 target) it gets re-initialized to `undefined` and clobbers the native `cause` set by `super(message, { cause })`.
- `resolveUrl` must return absolute `http(s)://` URLs unchanged — never prepend a base.
- `tsup` banner adds a shebang; do not also put `#!/usr/bin/env node` in the source `cli.ts` (duplicates).
- Apps use `eslint .` (not `next lint`, which prompts interactively and hangs CI).
- Top-level `staleTime`/`gcTime` are supported on `QueryOptions` as convenience overrides (per the spec's API examples), merged into the resolved cache config.

## Definition of done (per spec)

A feature is complete only when: implementation + types + tests + edge cases + docs + examples + reviewed public API + correct exports + build/lint/typecheck/test all pass.
