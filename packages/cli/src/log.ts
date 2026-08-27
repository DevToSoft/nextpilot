/**
 * Tiny, dependency-free terminal output helpers.
 *
 * Avoids pulling in `chalk`/`picocolors`. Colors are emitted only when stdout
 * is a TTY, so piped output stays clean.
 */

const isTTY = process.stdout.isTTY === true;

function paint(code: string, text: string): string {
  if (!isTTY) return text;
  return `\x1b[${code}m${text}\x1b[0m`;
}

export const log = {
  ok: (msg: string): void => console.log(`${paint('32', '✓')} ${msg}`),
  warn: (msg: string): void => console.log(`${paint('33', '⚠')}  ${msg}`),
  fail: (msg: string): void => console.log(`${paint('31', '✗')} ${msg}`),
  info: (msg: string): void => console.log(`${paint('36', 'ℹ')} ${msg}`),
  raw: (msg: string): void => console.log(msg),
  bold: (text: string): string => paint('1', text),
  dim: (text: string): string => paint('2', text),
  green: (text: string): string => paint('32', text),
  yellow: (text: string): string => paint('33', text),
  red: (text: string): string => paint('31', text),
  cyan: (text: string): string => paint('36', text),
};

export function banner(text: string): void {
  console.log();
  console.log(`  ${log.bold(log.cyan('NextPilot'))} ${log.dim(text)}`);
  console.log();
}
