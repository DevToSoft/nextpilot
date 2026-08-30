/**
 * `nextpilot init` — scaffold NextPilot into an existing Next.js project.
 *
 * Creates:
 *  - `nextpilot.config.ts` with a starter PilotConfig
 *  - A PilotProvider component (App Router: `app/providers.tsx`, otherwise `lib/pilot.tsx`)
 *  - Updates package.json scripts is intentionally NOT done automatically.
 *
 * Does NOT install packages automatically (avoids side-effecting the user's
 * lockfile without consent); it prints the install command instead.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { log, banner } from '../log.js';
import {
  cwd,
  detectPackageManager,
  isAppRouter,
  readPackageJson,
  writeFileSafe,
} from '../project.js';

export interface InitOptions {
  /** Skip prompts and overwrite existing files. */
  force?: boolean;
  /** Skip the provider file generation. */
  skipProvider?: boolean;
}

const CONFIG_CONTENT = `/**
 * NextPilot configuration.
 *
 * Docs: https://nextpilot.devtosoft.tech/docs/config
 * This file is safe to import from both server and client code; avoid putting
 * secrets here — use environment variables for anything sensitive.
 */
import type { PilotConfig } from '@nextpilot/core';

export const pilotConfig: PilotConfig = {
  // Base URL prepended to relative request paths.
  baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
  // Default request timeout in ms.
  timeout: 30_000,
  // Default headers applied to every request.
  headers: {},
  // Retry policy: network errors, timeouts, and 5xx responses.
  retry: { retries: 2, delay: 1_000, backoffFactor: 2, maxDelay: 30_000 },
  // Cache policy.
  cache: { staleTime: 30_000, gcTime: 5 * 60_000, enabled: true },
};
`;

const PROVIDER_CONTENT = `'use client';

import { PilotProvider } from '@nextpilot/api/react';
import type { ReactNode } from 'react';
import { pilotConfig } from '../nextpilot.config';

/**
 * Wrap your layout's children with <Providers> to enable usePilotQuery /
 * usePilotMutation throughout the app.
 */
export function Providers({ children }: { children: ReactNode }) {
  return <PilotProvider config={pilotConfig}>{children}</PilotProvider>;
}
`;

const ENV_EXAMPLE = `# NextPilot — copy to .env.local and fill in.
# Public base URL for your API (safe to expose to the client).
NEXT_PUBLIC_API_BASE_URL=http://localhost:3000/api
`;

export async function init(options: InitOptions = {}): Promise<void> {
  banner('init — scaffold NextPilot');
  const dir = cwd();
  const pkg = await readPackageJson(dir);

  if (!pkg) {
    log.fail('No package.json found in the current directory.');
    log.raw(`  ${log.dim('Run this command from the root of a Next.js project.')}`);
    process.exitCode = 1;
    return;
  }

  const pm = detectPackageManager(dir);
  const appRouter = isAppRouter(dir);
  log.info(`Detected: ${pm}, ${appRouter ? 'App Router' : 'Pages Router or unknown'}`);

  // 1. nextpilot.config.ts
  const configPath = join(dir, 'nextpilot.config.ts');
  if (existsSync(configPath) && !options.force) {
    log.warn(`nextpilot.config.ts already exists (use --force to overwrite)`);
  } else {
    await writeFileSafe(configPath, CONFIG_CONTENT);
    log.ok('Created nextpilot.config.ts');
  }

  // 2. Provider component
  if (!options.skipProvider) {
    const providerPath = appRouter
      ? join(dir, 'app', 'providers.tsx')
      : join(dir, 'lib', 'pilot.tsx');
    if (existsSync(providerPath) && !options.force) {
      log.warn(`${providerPath} already exists (use --force to overwrite)`);
    } else {
      await writeFileSafe(providerPath, PROVIDER_CONTENT);
      log.ok(`Created ${appRouter ? 'app/providers.tsx' : 'lib/pilot.tsx'}`);
    }
  }

  // 3. .env.example
  const envExamplePath = join(dir, '.env.example');
  if (!existsSync(envExamplePath)) {
    await writeFileSafe(envExamplePath, ENV_EXAMPLE);
    log.ok('Created .env.example');
  } else {
    log.info('.env.example already exists, skipping');
  }

  // 4. Install instructions (do NOT auto-install).
  console.log();
  log.raw(`  ${log.bold('Next steps:')}`);
  log.raw(`  1. Install packages:`);
  log.raw(`     ${log.cyan(installCommand(pm))}`);
  if (appRouter) {
    log.raw(`  2. Wrap your layout in <Providers>:`);
    log.raw(`     ${log.dim('// app/layout.tsx')}`);
    log.raw(`     ${log.dim('import { Providers } from "./providers"')}`);
    log.raw(`     ${log.dim('<Providers>{children}</Providers>')}`);
  } else {
    log.raw(`  2. Wrap your app in <Providers> from lib/pilot.tsx`);
  }
  log.raw(`  3. Use the hooks:`);
  log.raw(`     ${log.dim('const { data, loading } = usePilotQuery("/api/users")')}`);
  console.log();
  log.raw(`  ${log.dim('Run `nextpilot doctor` to verify your setup.')}`);
  console.log();
}

function installCommand(pm: 'pnpm' | 'yarn' | 'npm'): string {
  const pkgs = '@nextpilot/core @nextpilot/api';
  switch (pm) {
    case 'pnpm':
      return `pnpm add ${pkgs}`;
    case 'yarn':
      return `yarn add ${pkgs}`;
    default:
      return `npm install ${pkgs}`;
  }
}
