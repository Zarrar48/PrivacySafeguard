import { spawnSync } from 'node:child_process';

import { backendDir, venvExecutable } from './lib/paths.mjs';

const CORE_THRESHOLD = 90;
const include = ['app/domain/*', 'app/services/*'].join(',');

const result = spawnSync(
  venvExecutable('coverage'),
  ['report', `--include=${include}`, `--fail-under=${CORE_THRESHOLD}`, '--skip-covered'],
  { cwd: backendDir, stdio: 'inherit' },
);
process.exit(result.status ?? 1);
