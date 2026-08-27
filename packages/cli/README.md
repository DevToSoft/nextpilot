# nextpilot

The NextPilot CLI — scaffold and inspect NextPilot projects.

## Installation

```bash
npm install -D nextpilot
# or use without installing:
npx nextpilot
```

## Commands

### `nextpilot init`

Scaffold NextPilot into the current Next.js project. Creates `nextpilot.config.ts`, a `<Providers>` component, and `.env.example`.

```bash
npx nextpilot init
npx nextpilot init --force          # overwrite existing files
npx nextpilot init --skip-provider  # skip generating the provider file
```

`init` does **not** install packages automatically (to avoid touching your lockfile without consent). It prints the exact install command for your detected package manager.

### `nextpilot doctor`

Inspect the current project and report issues.

```bash
npx nextpilot doctor
```

Checks:

- Node.js version (>= 18.18)
- Next.js installation
- App Router presence
- TypeScript installation
- NextPilot configuration file
- NextPilot package installation
- Environment configuration

Example output:

```
✓ Node.js v20.11.0
✓ Next.js 14.2.0
✓ App Router detected
✓ TypeScript 5.6.0
✓ Configuration (nextpilot.config.ts)
⚠  NextPilot packages not installed
✗ 0 failures
```

Errors exit with code 1; warnings do not.

### `nextpilot --help` / `--version`

Print usage or the CLI version.

## Why it exists

A new NextPilot user should go from `npx nextpilot init` to a working `usePilotQuery` call in minutes, with clear next steps and a way to verify their setup.

## License

MIT
