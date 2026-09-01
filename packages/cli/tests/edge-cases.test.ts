/**
 * CLI edge case tests: init flags, doctor scenarios, error handling.
 */

import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const CLI_PATH = join(__dirname, '..', 'dist', 'cli.js');
const require = createRequire(import.meta.url);
const CLI_VERSION: string = require('../package.json').version;

async function setupProject(files: Record<string, string> = {}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'np-cli-edge-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(dir, path);
    if (path.includes('/')) {
      await mkdir(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
    }
    await writeFile(full, content, 'utf8');
  }
  return dir;
}

function runCli(dir: string, args: string[]): { stdout: string; stderr: string; code: number } {
  try {
    const stdout = execSync(`node ${CLI_PATH} ${args.join(' ')}`, {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { stdout, stderr: '', code: 0 };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; status?: number };
    return {
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
      code: err.status ?? 1,
    };
  }
}

describe('CLI edge: init flags', () => {
  let dir: string;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('init creates all expected files', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({ name: 'test', dependencies: { next: '14.0.0' } }),
      'app/layout.tsx': '',
    });
    const { code } = runCli(dir, ['init']);
    expect(code).toBe(0);
    expect(existsSync(join(dir, 'nextpilot.config.ts'))).toBe(true);
    expect(existsSync(join(dir, 'app/providers.tsx'))).toBe(true);
    expect(existsSync(join(dir, '.env.example'))).toBe(true);
  });

  it('init --skip-provider does not create provider', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({ name: 'test', dependencies: { next: '14.0.0' } }),
      'app/layout.tsx': '',
    });
    const { code } = runCli(dir, ['init', '--skip-provider']);
    expect(code).toBe(0);
    expect(existsSync(join(dir, 'nextpilot.config.ts'))).toBe(true);
    expect(existsSync(join(dir, 'app/providers.tsx'))).toBe(false);
  });

  it('init --force overwrites existing config', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({ name: 'test', dependencies: { next: '14.0.0' } }),
      'app/layout.tsx': '',
      'nextpilot.config.ts': '// old content',
    });
    // First init without --force should warn, not overwrite
    runCli(dir, ['init']);
    expect(await readFile(join(dir, 'nextpilot.config.ts'), 'utf8')).toBe('// old content');

    // With --force, overwrite
    runCli(dir, ['init', '--force']);
    const content = await readFile(join(dir, 'nextpilot.config.ts'), 'utf8');
    expect(content).not.toBe('// old content');
    expect(content).toContain('PilotConfig');
  });

  it('init in pages router creates lib/pilot.tsx', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({ name: 'test', dependencies: { next: '14.0.0' } }),
      // No app/ directory → not App Router
    });
    const { code, stdout } = runCli(dir, ['init']);
    expect(code).toBe(0);
    expect(stdout).toContain('Pages Router');
    expect(existsSync(join(dir, 'lib/pilot.tsx'))).toBe(true);
    expect(existsSync(join(dir, 'app/providers.tsx'))).toBe(false);
  });

  it('init does not overwrite .env.example if it exists', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({ name: 'test', dependencies: { next: '14.0.0' } }),
      'app/layout.tsx': '',
      '.env.example': '# my custom env',
    });
    runCli(dir, ['init']);
    expect(await readFile(join(dir, '.env.example'), 'utf8')).toBe('# my custom env');
  });
});

describe('CLI edge: doctor scenarios', () => {
  let dir: string;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('doctor fails with no package.json', async () => {
    dir = await setupProject({});
    const { stdout, code } = runCli(dir, ['doctor']);
    expect(code).toBe(1);
    expect(stdout).toContain('No package.json');
  });

  it('doctor fails with old Node version message (simulated)', async () => {
    // We can't actually downgrade Node, but we can verify the check exists
    dir = await setupProject({
      'package.json': JSON.stringify({ name: 'x', dependencies: { next: '14.0.0' } }),
      'app/layout.tsx': '',
    });
    const { stdout } = runCli(dir, ['doctor']);
    expect(stdout).toContain('Node.js');
  });

  it('doctor warns when NextPilot packages not installed', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({
        name: 'x',
        dependencies: { next: '14.0.0' },
        devDependencies: { typescript: '5.0.0' },
      }),
      'app/layout.tsx': '',
    });
    const { stdout } = runCli(dir, ['doctor']);
    expect(stdout).toContain('NextPilot packages not installed');
  });

  it('doctor passes all checks in a well-configured project', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({
        name: 'x',
        dependencies: { next: '14.0.0', '@nextpilot/core': '0.1.0', '@nextpilot/api': '0.1.0' },
        devDependencies: { typescript: '5.0.0' },
      }),
      'app/layout.tsx': '',
      'nextpilot.config.ts': 'export const pilotConfig = {};',
      '.env': 'NEXT_PUBLIC_API_BASE_URL=http://localhost:3000',
    });
    const { stdout, code } = runCli(dir, ['doctor']);
    expect(stdout).toContain('0 failures');
    expect(code).toBe(0);
  });

  it('doctor detects partial NextPilot installation', async () => {
    dir = await setupProject({
      'package.json': JSON.stringify({
        name: 'x',
        dependencies: { next: '14.0.0', '@nextpilot/core': '0.1.0' },
        devDependencies: { typescript: '5.0.0' },
      }),
      'app/layout.tsx': '',
    });
    const { stdout } = runCli(dir, ['doctor']);
    expect(stdout).toContain('Partial NextPilot installation');
    expect(stdout).toContain('@nextpilot/api');
  });
});

describe('CLI edge: misc', () => {
  it('unknown command exits with code 1', async () => {
    const dir = await setupProject({ 'package.json': '{}' });
    const { stdout, code } = runCli(dir, ['bogus-command']);
    expect(code).toBe(1);
    expect(stdout).toContain('Unknown command');
    await rm(dir, { recursive: true, force: true });
  });

  it('--version prints version', async () => {
    const dir = await setupProject({});
    const { stdout, code } = runCli(dir, ['--version']);
    expect(code).toBe(0);
    expect(stdout.trim()).toBe(CLI_VERSION);
    await rm(dir, { recursive: true, force: true });
  });

  it('-v prints version (short flag)', async () => {
    const dir = await setupProject({});
    const { stdout, code } = runCli(dir, ['-v']);
    expect(code).toBe(0);
    expect(stdout.trim()).toBe(CLI_VERSION);
    await rm(dir, { recursive: true, force: true });
  });

  it('--help shows all commands', async () => {
    const dir = await setupProject({});
    const { stdout, code } = runCli(dir, ['--help']);
    expect(code).toBe(0);
    expect(stdout).toContain('init');
    expect(stdout).toContain('doctor');
    expect(stdout).toContain('--force');
    expect(stdout).toContain('--skip-provider');
    await rm(dir, { recursive: true, force: true });
  });

  it('no args shows help', async () => {
    const dir = await setupProject({});
    const { stdout, code } = runCli(dir, []);
    expect(code).toBe(0);
    expect(stdout).toContain('Usage');
    await rm(dir, { recursive: true, force: true });
  });
});
