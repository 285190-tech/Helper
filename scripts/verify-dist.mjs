import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = await mkdtemp(path.join(os.tmpdir(), 'helper-dist-'));
try {
  execFileSync(process.execPath, [path.join(root, 'build.js'), `--outdir=${scratch}`], {
    cwd: root,
    stdio: 'inherit',
  });
  const expected = (await readdir(path.join(root, 'dist'))).sort();
  const actual = (await readdir(scratch)).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `dist file list differs: expected ${expected.join(', ')}, got ${actual.join(', ')}`,
    );
  }
  for (const name of expected) {
    const [committed, rebuilt] = await Promise.all([
      readFile(path.join(root, 'dist', name)),
      readFile(path.join(scratch, name)),
    ]);
    if (!committed.equals(rebuilt)) throw new Error(`dist/${name} is stale; run npm run build`);
  }

  const [loader, payload, standalone] = await Promise.all([
    readFile(path.join(root, 'dist/helper.bookmarklet.txt'), 'utf8'),
    readFile(path.join(root, 'dist/helper.payload.txt'), 'utf8'),
    readFile(path.join(root, 'dist/helper.standalone.bookmarklet.txt'), 'utf8'),
  ]);
  verifyLoader(loader);
  verifyPayload(payload);
  verifyStandalone(standalone);
  console.log(
    `verify:dist passed (${expected.length} byte-identical artifacts; loader and payload valid)`,
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}

function verifySingleLineBookmarklet(value, name) {
  if (value.includes('\n') || value.includes('\r'))
    throw new Error(`${name} must be a single line`);
  if (!value.startsWith('javascript:')) throw new Error(`${name} lacks javascript: scheme`);
  if (value.startsWith('javascript:javascript:')) throw new Error(`${name} is double-prefixed`);
  if (/[#?]/.test(value)) throw new Error(`${name} contains a bare # or ?`);
}

function verifyLoader(value) {
  verifySingleLineBookmarklet(value, 'loader bookmarklet');
  if (value.length > 1500)
    throw new Error('loader bookmarklet should remain a tiny runtime loader');
  if (
    !value.includes(
      'https://raw.githubusercontent.com/285190-tech/Helper/main/dist/helper.payload.txt',
    )
  ) {
    throw new Error('loader must fetch the published Helper payload from main');
  }
  for (const fragment of [
    'decodeURIComponent(t.trim().replace(/^javascript:/,""))',
    'new Function(',
    '[helper] loader failed',
  ]) {
    if (!value.includes(fragment))
      throw new Error(`loader is missing required behavior: ${fragment}`);
  }
}

function verifyPayload(value) {
  verifySingleLineBookmarklet(value, 'bookmarklet payload');
  const decoded = decodeURIComponent(value.slice('javascript:'.length));
  if (!decoded.includes('helper-explorer-host') || !decoded.includes('.helper')) {
    throw new Error('bookmarklet payload does not contain the Helper boot bundle');
  }
}

function verifyStandalone(value) {
  verifySingleLineBookmarklet(value, 'standalone bookmarklet');
  const match = value.match(/decodeURIComponent\("([^"]+)"\)/);
  if (!match) throw new Error('standalone bookmarklet bundle loader not found');
  const decoded = decodeURIComponent(match[1]);
  if (!decoded.includes('helper-explorer-host') || !decoded.includes('.helper')) {
    throw new Error('standalone bookmarklet does not contain the Helper boot bundle');
  }
}
