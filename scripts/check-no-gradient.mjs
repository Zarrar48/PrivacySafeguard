import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { root } from './lib/paths.mjs';
import { walk } from './lib/walk.mjs';

const extensions = new Set(['.ts', '.tsx', '.css', '.html', '.svg']);
const targets = [
  'frontend/src',
  'frontend/index.html',
  'frontend/public',
  'branding',
  'docs',
].map((path) => join(root, path));

// --- Forbidden patterns ---
const forbidden = [
  { name: 'gradient function or element', pattern: /(?:linear|radial|conic)-?gradient/i },
  { name: 'gradient utility', pattern: /(?<![\w-])bg-(?:linear|radial|conic|gradient)/ },
  { name: 'gradient stop utility', pattern: /(?<![\w-])(?:from|via|to)-[a-z[#(]/ },
  { name: 'gradient text', pattern: /(?<![\w-])bg-clip-text|background-clip\s*:\s*text/i },
  { name: 'blur backdrop', pattern: /backdrop-blur|backdrop-filter/i },
];

function collectFiles() {
  const files = [];
  for (const target of targets) {
    if (!existsSync(target)) continue;
    if (statSync(target).isDirectory()) files.push(...walk(target, extensions));
    else files.push(target);
  }
  return files;
}

const violations = [];
for (const file of collectFiles()) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const { name, pattern } of forbidden) {
      if (pattern.test(line)) {
        violations.push(`${relative(root, file)}:${index + 1}  ${name}: ${line.trim().slice(0, 100)}`);
      }
    }
  });
}

if (violations.length > 0) {
  console.error(`Found ${violations.length} gradient or blur violation(s):\n`);
  console.error(violations.join('\n'));
  process.exit(1);
}
console.log('No gradients found.');
