/**
 * NextPilot CLI entry point.
 *
 * Minimal, dependency-free argument parsing. Commands:
 *   nextpilot init [--force] [--skip-provider]
 *   nextpilot doctor
 *   nextpilot --version
 *   nextpilot --help
 */

import { createRequire } from 'node:module';
import { init } from './commands/init.js';
import { doctor } from './commands/doctor.js';
import { log, banner } from './log.js';

const require = createRequire(import.meta.url);
const VERSION: string = require('../package.json').version;

interface ParsedArgs {
  command: string | null;
  flags: Record<string, boolean | string>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const args = argv.slice(2);
  let command: string | null = null;
  const flags: Record<string, boolean | string> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg.startsWith('-') && arg.length > 1) {
      const key = arg.startsWith('--') ? arg.slice(2) : arg.slice(1);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else if (command === null) {
      command = arg;
    } else {
      flags[arg] = true;
    }
  }

  return { command, flags };
}

function help(): void {
  banner(`v${VERSION} — CLI`);
  console.log(`  ${log.bold('Usage:')}`);
  console.log(`    nextpilot <command> [options]`);
  console.log();
  console.log(`  ${log.bold('Commands:')}`);
  console.log(`    init      Scaffold NextPilot into the current project`);
  console.log(`    doctor    Inspect the project and report issues`);
  console.log();
  console.log(`  ${log.bold('Options:')}`);
  console.log(`    --force          Overwrite existing files (init)`);
  console.log(`    --skip-provider  Do not generate the provider file (init)`);
  console.log(`    --version, -v    Print the CLI version`);
  console.log(`    --help, -h       Show this help`);
  console.log();
}

async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv);

  if (flags.version === true || flags.v === true) {
    console.log(VERSION);
    return;
  }

  if (command === null || flags.help === true || flags.h === true) {
    help();
    return;
  }

  switch (command) {
    case 'init':
      await init({ force: flags.force === true, skipProvider: flags['skip-provider'] === true });
      break;
    case 'doctor':
      await doctor();
      break;
    default:
      log.fail(`Unknown command: ${command}`);
      console.log(`  ${log.dim('Run `nextpilot --help` for available commands.')}`);
      process.exitCode = 1;
  }
}

main().catch((error) => {
  log.fail('Unexpected error');
  if (error instanceof Error) {
    console.error(error.stack ?? error.message);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
