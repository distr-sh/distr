import {execFileSync} from 'node:child_process';

// The date of the newest commit touching the file, or undefined outside a git checkout and for
// files that were never committed
export function lastUpdated(filePath: string): Date | undefined {
  try {
    const timestamp = execFileSync(
      'git',
      ['log', '-1', '--format=%ct', '--', filePath],
      {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']},
    ).trim();
    return timestamp ? new Date(Number(timestamp) * 1000) : undefined;
  } catch {
    return undefined;
  }
}
