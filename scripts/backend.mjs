import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

import { backendDir, venvExecutable } from './lib/paths.mjs';

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('Usage: node scripts/backend.mjs <command> [args...]');
  process.exit(2);
}

const executable = venvExecutable(command);
if (!existsSync(executable)) {
  console.error(`Missing ${executable}. Run "npm run setup" first.`);
  process.exit(2);
}

const result = spawnSync(executable, args, { cwd: backendDir, stdio: 'inherit' });
process.exit(result.status ?? 1);
