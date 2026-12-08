import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readme = await readFile(path.join(root, 'README.md'), 'utf8');
const required = [
  '# Helper',
  'window.helper',
  'GPL-3.0-or-later',
  'npm ci',
  'helper.bookmarklet.txt',
  'injection',
  'NOTICE.md',
  'not a debugger',
];
const missing = required.filter((text) => !readme.toLowerCase().includes(text.toLowerCase()));
if (missing.length) throw new Error(`README missing required documentation: ${missing.join(', ')}`);
console.log('verify:readme passed');
