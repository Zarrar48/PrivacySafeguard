const fs = require('node:fs');
const path = require('node:path');

const SOURCE_ROOT = path.join(__dirname, 'src');
const EXTENSIONS = ['.ts', '.tsx', '.js', '.json', '.css', '.svg'];

function isFile(candidate) {
  return fs.existsSync(candidate) && fs.statSync(candidate).isFile();
}

module.exports = {
  interfaceVersion: 2,
  resolve(source) {
    if (!source.startsWith('@/')) return { found: false };
    const base = path.join(SOURCE_ROOT, source.slice(2));
    const candidates = [
      base,
      ...EXTENSIONS.map((extension) => base + extension),
      ...EXTENSIONS.map((extension) => path.join(base, `index${extension}`)),
    ];
    const match = candidates.find(isFile);
    return match ? { found: true, path: match } : { found: false };
  },
};
