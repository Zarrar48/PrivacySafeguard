import { readFileSync } from 'node:fs';
import { extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { root } from './lib/paths.mjs';
import { walk } from './lib/walk.mjs';

const MAX_LINE_LENGTH = 80;
const MAX_BLOCK_LINES = 2;
const banned = new RegExp(`\\b(?:${['TO', 'DO'].join('')}|${['FIX', 'ME'].join('')})\\b`);
const extensions = new Set(['.py', '.ts', '.tsx', '.js', '.mjs', '.css']);
const self = fileURLToPath(import.meta.url);

// --- Comment detection ---
function isHashStyle(extension) {
  return extension === '.py';
}

function commentText(line, extension, state) {
  const trimmed = line.trim();
  if (isHashStyle(extension)) {
    return trimmed.startsWith('#') && !trimmed.startsWith('#!') ? trimmed : null;
  }
  if (state.inBlock) {
    if (trimmed.includes('*/')) state.inBlock = false;
    return trimmed;
  }
  if (trimmed.startsWith('/*')) {
    state.inBlock = !trimmed.includes('*/');
    return trimmed;
  }
  if (trimmed.startsWith('///')) return null;
  return trimmed.startsWith('//') ? trimmed : null;
}

function checkFile(file) {
  const extension = extname(file).toLowerCase();
  const problems = [];
  const state = { inBlock: false };
  let blockLength = 0;
  readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .forEach((line, index) => {
      const text = commentText(line, extension, state);
      if (text === null) {
        blockLength = 0;
        return;
      }
      blockLength += 1;
      const where = `${relative(root, file)}:${index + 1}`;
      if (text.length > MAX_LINE_LENGTH) problems.push(`${where}  comment longer than 80 characters`);
      if (blockLength === MAX_BLOCK_LINES + 1) problems.push(`${where}  comment block longer than 2 lines`);
      if (banned.test(text)) problems.push(`${where}  forbidden marker in comment`);
    });
  return problems;
}

const problems = walk(root, extensions)
  .filter((file) => file !== self)
  .flatMap(checkFile);

if (problems.length > 0) {
  console.error(`Found ${problems.length} comment policy violation(s):\n`);
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Comment policy satisfied.');
