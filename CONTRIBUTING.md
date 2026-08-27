# Contributing to NextPilot

Thanks for your interest in contributing! This is a living document.

## Setup

```bash
npm install
npm run build
npm test
```

## Workflow

1. Create a branch from `main`.
2. Make your change with tests.
3. Ensure `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.
4. Add a changeset: `npm run changeset`.
5. Open a PR describing the **why** and the **what**.

## Conventions

- TypeScript-first, strict mode everywhere.
- No `any` in public APIs.
- Prefer small modules, explicit APIs, and dependency inversion.
- Write tests alongside implementation.
- Update documentation when public APIs change.
- Keep server-only and client-safe APIs clearly separated.

## Releases

Releases are managed with [Changesets](https://github.com/changesets/changesets) and semantic versioning.
