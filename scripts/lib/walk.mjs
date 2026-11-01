import { readdirSync } from 'node:fs';
import { extname, join } from 'node:path';

const skippedDirs = new Set([
  'node_modules',
  'vendor',
  '.git',
  '.venv',
  'dist',
  'build',
  'coverage',
  'htmlcov',
  'storage',
  'playwright-report',
  'test-results',
  '__pycache__',
  '.mypy_cache',
  '.ruff_cache',
  '.pytest_cache',
  '.import_linter_cache',
]);

export function walk(dir, extensions) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skippedDirs.has(entry.name)) found.push(...walk(full, extensions));
    } else if (extensions.has(extname(entry.name).toLowerCase())) {
      found.push(full);
    }
  }
  return found;
}
