/**
 * `nextpilot doctor` — inspect the current project and report issues.
 *
 * Checks: Node version, Next.js, TypeScript, NextPilot config, NextPilot
 * packages, and environment configuration. Exits non-zero if any hard
 * failures are found.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { log, banner } from '../log.js';
import {
  cwd,
  readPackageJson,
  hasDependency,
  dependencyVersion,
  parseMajorMinor,
  isAppRouter,
} from '../project.js';

export interface DoctorResult {
  ok: number;
  warnings: number;
  failures: number;
}

const REQUIRED_NODE_MAJOR = 18;
const REQUIRED_NODE_MINOR = 18;

export async function doctor(): Promise<DoctorResult> {
  banner('doctor — project health check');
  const dir = cwd();
  const pkg = await readPackageJson(dir);

  let ok = 0;
  let warnings = 0;
  let failures = 0;

  const reportOk = (msg: string) => {
    log.ok(msg);
    ok++;
  };
  const reportWarn = (msg: string, hint?: string) => {
    log.warn(msg);
    if (hint) log.raw(`    ${log.dim(hint)}`);
    warnings++;
  };
  const reportFail = (msg: string, hint?: string) => {
    log.fail(msg);
    if (hint) log.raw(`    ${log.dim(hint)}`);
    failures++;
  };

  // Node version
  const nodeVersion = process.versions.node;
  const nodeParsed = parseMajorMinor(nodeVersion);
  if (
    nodeParsed &&
    (nodeParsed.major > REQUIRED_NODE_MAJOR ||
      (nodeParsed.major === REQUIRED_NODE_MAJOR && nodeParsed.minor >= REQUIRED_NODE_MINOR))
  ) {
    reportOk(`Node.js v${nodeVersion}`);
  } else {
    reportFail(
      `Node.js v${nodeVersion} (requires >= ${REQUIRED_NODE_MAJOR}.${REQUIRED_NODE_MINOR})`,
      'Upgrade Node via nvmfnvm or your package manager.',
    );
  }

  // package.json presence
  if (!pkg) {
    reportFail('No package.json found', 'Run `nextpilot init` inside a Next.js project root.');
    finish(ok, warnings, failures);
    return { ok, warnings, failures };
  }
  reportOk(`package.json (${pkg.name ?? 'unnamed'})`);

  // Next.js
  if (hasDependency(pkg, 'next')) {
    const ver = dependencyVersion(pkg, 'next') ?? '?';
    reportOk(`Next.js ${ver}`);
    if (isAppRouter(dir)) {
      reportOk('App Router detected');
    } else {
      reportWarn('App Router not detected', 'NextPilot is optimized for the App Router.');
    }
  } else {
    reportFail('Next.js not installed', 'Run `npx create-next-app@latest` first.');
  }

  // TypeScript
  if (hasDependency(pkg, 'typescript')) {
    reportOk(`TypeScript ${dependencyVersion(pkg, 'typescript') ?? '?'}`);
  } else {
    reportFail('TypeScript not installed', 'Run `npm install -D typescript`.');
  }

  // NextPilot config
  const configCandidates = ['nextpilot.config.ts', 'nextpilot.config.mjs', 'nextpilot.config.js'];
  const configFound = configCandidates.find((c) => existsSync(join(dir, c)));
  if (configFound) {
    reportOk(`Configuration (${configFound})`);
  } else {
    reportWarn('Missing NextPilot configuration', 'Run `nextpilot init` to create one.');
  }

  // NextPilot packages
  const coreInstalled = hasDependency(pkg, '@nextpilot/core');
  const apiInstalled = hasDependency(pkg, '@nextpilot/api');
  if (coreInstalled && apiInstalled) {
    reportOk('NextPilot packages installed (@nextpilot/core, @nextpilot/api)');
  } else if (coreInstalled || apiInstalled) {
    reportWarn(
      'Partial NextPilot installation',
      `Missing: ${[!coreInstalled && '@nextpilot/core', !apiInstalled && '@nextpilot/api']
        .filter(Boolean)
        .join(', ')}.`,
    );
  } else {
    reportWarn(
      'NextPilot packages not installed',
      'Run `nextpilot init` or `npm install @nextpilot/core @nextpilot/api`.',
    );
  }

  // Environment / API configuration
  const hasEnv = existsSync(join(dir, '.env')) || existsSync(join(dir, '.env.local'));
  const hasApiConfig =
    configFound !== undefined || hasDependency(pkg, '@nextpilot/api');
  if (hasApiConfig && hasEnv) {
    reportOk('Environment configuration found');
  } else if (hasApiConfig) {
    reportWarn(
      'Missing .env file',
      'Consider adding a .env for NEXTPILOT_API_BASE_URL or similar runtime config.',
    );
  } else {
    reportWarn('Missing API configuration', 'Configure baseUrl in nextpilot.config.ts.');
  }

  finish(ok, warnings, failures);
  return { ok, warnings, failures };
}

function finish(ok: number, warnings: number, failures: number): void {
  console.log();
  const summary = `${ok} ok, ${warnings} warning${warnings === 1 ? '' : 's'}, ${failures} failure${failures === 1 ? '' : 's'}`;
  if (failures > 0) {
    log.raw(`  ${log.red(summary)}`);
  } else if (warnings > 0) {
    log.raw(`  ${log.yellow(summary)}`);
  } else {
    log.raw(`  ${log.green(summary)}`);
  }
  console.log();
  if (failures > 0) {
    process.exitCode = 1;
  }
}
