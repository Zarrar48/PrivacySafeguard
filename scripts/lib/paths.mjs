import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const backendDir = join(root, 'backend');
export const frontendDir = join(root, 'frontend');
export const isWindows = process.platform === 'win32';

// --- Virtual environment ---
export const venvDir = join(backendDir, '.venv');
export const venvBin = join(venvDir, isWindows ? 'Scripts' : 'bin');

export function venvExecutable(name) {
  return join(venvBin, isWindows ? `${name}.exe` : name);
}

// --- npm invocation ---
export function npmInvocation(args) {
  if (isWindows) return ['cmd.exe', ['/d', '/s', '/c', ['npm', ...args].join(' ')]];
  return ['npm', args];
}
