
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  readPackageJson,
  hasDependency,
  dependencyVersion,
  detectPackageManager,
  isAppRouter,
  parseMajorMinor,
} from '../src/project.js';

let dir: string;

async function setup(files: Record<string, string> = {}): Promise<string> {
  dir = await mkdtemp(join(tmpdir(), 'nextpilot-cli-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(dir, path);
    if (path.includes('/')) await mkdir(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
    await writeFile(full, content, 'utf8');
  }
  return dir;
}

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('project helpers', () => {
  it('reads and parses package.json', async () => {
    await setup({ 'package.json': JSON.stringify({ name: 'x', dependencies: { next: '14.2.0' } }) });
    const pkg = await readPackageJson(dir);
    expect(pkg?.name).toBe('x');
    expect(pkg?.dependencies?.next).toBe('14.2.0');
  });

  it('returns null for missing package.json', async () => {
    await setup({});
    const pkg = await readPackageJson(dir);
    expect(pkg).toBeNull();
  });

  it('hasDependency checks all dep sections', async () => {
    await setup({
      'package.json': JSON.stringify({
        dependencies: { next: '14.0.0' },
        devDependencies: { typescript: '5.5.0' },
      }),
    });
    const pkg = await readPackageJson(dir);
    expect(hasDependency(pkg, 'next')).toBe(true);
    expect(hasDependency(pkg, 'typescript')).toBe(true);
    expect(hasDependency(pkg, 'react')).toBe(false);
  });

  it('dependencyVersion resolves across sections', async () => {
    await setup({
      'package.json': JSON.stringify({ devDependencies: { '@nextpilot/core': '0.1.0' } }),
    });
    const pkg = await readPackageJson(dir);
    expect(dependencyVersion(pkg, '@nextpilot/core')).toBe('0.1.0');
  });

  it('detects package manager by lockfile', async () => {
    await setup({ 'pnpm-lock.yaml': '' });
    expect(detectPackageManager(dir)).toBe('pnpm');
  });

  it('defaults to npm without a lockfile', async () => {
    await setup({});
    expect(detectPackageManager(dir)).toBe('npm');
  });

  it('detects app router via app/ or src/app/', async () => {
    await setup({ 'app/layout.tsx': '' });
    expect(isAppRouter(dir)).toBe(true);
  });

  it('parseMajorMinor handles ranges', () => {
    expect(parseMajorMinor('^14.2.3')).toEqual({ major: 14, minor: 2 });
    expect(parseMajorMinor('18.18.0')).toEqual({ major: 18, minor: 18 });
    expect(parseMajorMinor(undefined)).toBeNull();
    expect(parseMajorMinor('garbage')).toBeNull();
  });
});
