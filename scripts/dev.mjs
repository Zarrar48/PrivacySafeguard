import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

import {
  backendDir,
  frontendDir,
  isWindows,
  npmInvocation,
  venvExecutable,
} from './lib/paths.mjs';

const target = process.argv[2];
const children = [];
let stopping = false;

// --- Process helpers ---
function prefixLines(name, stream, sink) {
  let pending = '';
  stream.on('data', (chunk) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? '';
    for (const line of lines) sink.write(`[${name}] ${line}\n`);
  });
}

function start(name, command, args, options) {
  const child = spawn(command, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: !isWindows,
    ...options,
  });
  prefixLines(name, child.stdout, process.stdout);
  prefixLines(name, child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`[${name}] exited with code ${code}`);
      stopAll(code ?? 1);
    }
  });
  children.push(child);
}

function kill(child) {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (isWindows) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
}

function stopAll(code = 0) {
  stopping = true;
  children.forEach(kill);
  process.exit(code);
}

// --- Services ---
function startBackend() {
  const python = venvExecutable('python');
  if (!existsSync(python)) {
    console.error('Backend environment missing. Run "npm run setup" first.');
    process.exit(2);
  }
  const args = ['-m', 'uvicorn', 'app.main:app', '--reload', '--host', '127.0.0.1', '--port', '8000'];
  start('backend', python, args, { cwd: backendDir });
}

function startFrontend() {
  const [command, args] = npmInvocation(['run', 'dev']);
  start('frontend', command, args, { cwd: frontendDir });
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

if (target !== 'frontend') startBackend();
if (target !== 'backend') startFrontend();
