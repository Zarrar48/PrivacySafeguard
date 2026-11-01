import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { root } from './lib/paths.mjs';

const tokensPath = join(root, 'frontend', 'src', 'styles', 'tokens.css');
const css = readFileSync(tokensPath, 'utf8');

// --- Token parsing ---
function block(selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Missing ${selector} in tokens.css`);
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
}

function tokens(selector) {
  const values = {};
  for (const [, name, value] of block(selector).matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    values[name] = value;
  }
  return values;
}

// --- Contrast maths ---
function channel(value) {
  const unit = value / 255;
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const [red, green, blue] = [1, 3, 5].map((index) => channel(parseInt(hex.slice(index, index + 2), 16)));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function ratio(foreground, background) {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const TEXT = 4.5;
const BOUNDARY = 3;
const surfaces = ['bg', 'surface', 'surface-2'];
const checks = [
  ...surfaces.flatMap((surface) => [
    ['text', surface, TEXT],
    ['text-muted', surface, TEXT],
    ['primary', surface, TEXT],
    ['success', surface, TEXT],
    ['warning', surface, TEXT],
    ['danger', surface, TEXT],
    ['risk-low', surface, TEXT],
    ['risk-medium', surface, TEXT],
    ['risk-high', surface, TEXT],
    ['risk-critical', surface, TEXT],
    ['border-strong', surface, BOUNDARY],
  ]),
  ['on-primary', 'primary', TEXT],
  ['on-primary', 'primary-hover', TEXT],
  ['on-primary', 'danger', TEXT],
  ['bg', 'success', TEXT],
  ['bg', 'border-strong', TEXT],
  ['on-warning-fill', 'warning-fill', TEXT],
  ['border-strong', 'surface', BOUNDARY],
];

const failures = [];
for (const [theme, selector] of [
  ['light', "[data-theme='light']"],
  ['dark', "[data-theme='dark']"],
]) {
  const palette = selector === "[data-theme='light']" ? tokens(':root,\n[data-theme=\'light\']') : tokens(selector);
  for (const [foreground, background, minimum] of checks) {
    const fg = palette[foreground];
    const bg = palette[background];
    if (!fg || !bg) {
      failures.push(`${theme}: missing token ${foreground} or ${background}`);
      continue;
    }
    const value = ratio(fg, bg);
    if (value < minimum) {
      failures.push(`${theme}: ${foreground} on ${background} is ${value.toFixed(2)}:1, needs ${minimum}:1`);
    }
  }
}

if (failures.length > 0) {
  console.error(`Found ${failures.length} contrast failure(s):\n`);
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('Contrast checks passed in both themes.');
