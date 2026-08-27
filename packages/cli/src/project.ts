/**
 * Shared filesystem and project-inspection helpers for the CLI.
 */

import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ProjectPackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  type?: string;
}

/** Read and parse a package.json, returning null if missing or invalid. */
export async function readPackageJson(dir: string): Promise<ProjectPackageJson | null> {
  const path = join(dir, 'package.json');
  if (!existsSync(path)) return null;
  try {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw) as ProjectPackageJson;
  } catch {
    return null;
  }
}

/** True when a dependency (any of deps/devDeps/peerDeps) is present. */
export function hasDependency(pkg: ProjectPackageJson | null, name: string): boolean {
  if (!pkg) return false;
  return Boolean(
    pkg.dependencies?.[name] ||
      pkg.devDependencies?.[name] ||
      pkg.peerDependencies?.[name],
  );
}

/** Resolve the installed version of a dependency, or undefined. */
export function dependencyVersion(pkg: ProjectPackageJson | null, name: string): string | undefined {
  if (!pkg) return undefined;
  return pkg.dependencies?.[name] ?? pkg.devDependencies?.[name] ?? pkg.peerDependencies?.[name];
}

/** Detect the preferred package manager by lockfile presence. */
export function detectPackageManager(dir: string): 'pnpm' | 'yarn' | 'npm' {
  if (existsSync(join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(dir, 'yarn.lock'))) return 'yarn';
  return 'npm';
}

/** Detect whether the project uses the Next.js App Router. */
export function isAppRouter(dir: string): boolean {
  return existsSync(join(dir, 'app')) || existsSync(join(dir, 'src/app'));
}

/** Read a file if it exists, returning null otherwise. */
export async function readFileOrNull(path: string): Promise<string | null> {
  if (!existsSync(path)) return null;
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

/** Write a file, creating parent directories as needed. */
export async function writeFileSafe(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, 'utf8');
}

/** The directory the CLI is being run from. */
export function cwd(): string {
  return process.cwd();
}

/** Directory containing the CLI's own package (for templates, etc.). */
export function cliDir(): string {
  return dirname(fileURLToPath(import.meta.url));
}

/** Parse a minimal semver major.minor from a version string like "^14.2.0". */
export function parseMajorMinor(version: string | undefined): { major: number; minor: number } | null {
  if (!version) return null;
  const match = version.replace(/^[^\d]+/, '').match(/^(\d+)\.(\d+)/);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]) };
}
