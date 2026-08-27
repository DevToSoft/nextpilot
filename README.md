# NextPilot

> **Write Less. Build More. Ship Faster.**

NextPilot is a production-grade, modular developer productivity toolkit for Next.js. It reduces repetitive boilerplate around data fetching, caching, forms, auth, permissions, and code generation — while keeping developers in control with explicit, type-safe APIs.

## Status

**Phase 1 (in active development).** The foundation is being built:

- `@nextpilot/core` — configuration, error system, shared types, environment handling
- `@nextpilot/api` — `usePilotQuery` / `usePilotMutation` with cache, deduplication, retry, timeout, and cancellation
- `nextpilot` CLI — `init` and `doctor`
- Documentation site + runnable example app

Future phases will add auth, permissions, forms, generators, offline, realtime, uploads, tables, devtools, and an optional AI module.

## Monorepo layout

```
nextpilot/                  ← this repo (packages only)
├── packages/
│   ├── core/
│   ├── api/
│   └── cli/
├── package.json
├── package-lock.json
├── turbo.json
└── tsconfig.base.json

nextpilot-website/          ← separate repo (sibling folder)
├── docs/                   documentation website
└── playground/             runnable Next.js example app
```

## Quick start

```bash
npm install
npm run build
npm test
```

Run the website (docs + playground):

```bash
cd ../nextpilot-website
npm install
npm run dev
```

## Packages

| Package | Description |
| --- | --- |
| `@nextpilot/core` | Config, `PilotError`, shared types, env handling |
| `@nextpilot/api` | `usePilotQuery`, `usePilotMutation`, cache, dedup, retry |
| `nextpilot` | CLI (`init`, `doctor`) |

## Principles

- TypeScript-first, Next.js App Router-first
- Explicit APIs over hidden magic
- Minimal dependencies, tree-shakeable
- Strong type safety, excellent error messages
- Server/client boundary respected

## License

MIT
