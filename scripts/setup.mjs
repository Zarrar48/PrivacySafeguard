import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  backendDir,
  frontendDir,
  isWindows,
  npmInvocation,
  root,
  venvDir,
  venvExecutable,
} from './lib/paths.mjs';

const REQUIRED_PYTHON = '3.13';

function fail(message) {
  console.error(`\nSetup failed: ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) fail(`"${command} ${args.join(' ')}" exited with ${result.status}`);
}

// --- Toolchain checks ---
function checkNode() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 24) fail(`Node.js 24 or newer is required (found ${process.versions.node}).`);
}

function findPython() {
  const candidates = isWindows
    ? [['py', ['-3.13']], ['python3.13', []], ['python', []]]
    : [['python3.13', []], ['python3', []], ['python', []]];
  const probe = 'import sys; print("%d.%d" % sys.version_info[:2])';
  for (const [command, prefix] of candidates) {
    const result = spawnSync(command, [...prefix, '-c', probe], { encoding: 'utf8' });
    if (result.status === 0 && result.stdout.trim() === REQUIRED_PYTHON) return [command, prefix];
  }
  return fail(`Python ${REQUIRED_PYTHON} was not found. Install it and run "npm run setup" again.`);
}

// --- Backend ---
function setupBackend() {
  if (!existsSync(venvDir)) {
    const [command, prefix] = findPython();
    console.log(`Creating ${venvDir}`);
    run(command, [...prefix, '-m', 'venv', venvDir]);
  }
  const python = venvExecutable('python');
  run(python, ['-m', 'pip', 'install', '--upgrade', 'pip']);
  run(python, ['-m', 'pip', 'install', '-r', 'requirements-dev.txt'], { cwd: backendDir });
}

// --- Environment files ---
function copyEnvFile(directory) {
  const target = join(directory, '.env');
  if (!existsSync(target)) {
    copyFileSync(join(directory, '.env.example'), target);
    console.log(`Created ${target}`);
  }
}

function ensureStorage() {
  const storage = join(root, 'storage');
  mkdirSync(storage, { recursive: true });
  const keep = join(storage, '.gitkeep');
  if (!existsSync(keep)) writeFileSync(keep, '');
}

// --- Frontend ---
function setupFrontend() {
  const [command, args] = npmInvocation(['ci']);
  run(command, args, { cwd: frontendDir });
}

checkNode();
setupBackend();
copyEnvFile(backendDir);
copyEnvFile(frontendDir);
ensureStorage();
setupFrontend();
console.log('\nSetup complete. Start the app with "npm run dev".');
