import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const outArg = process.argv.find((arg) => arg.startsWith('--outdir='));
const outdir = path.resolve(root, outArg ? outArg.slice('--outdir='.length) : 'dist');
await mkdir(outdir, { recursive: true });

const common = {
  bundle: true,
  platform: 'browser',
  target: ['es2020'],
  legalComments: 'none',
  charset: 'utf8',
  logLevel: 'info',
};

await Promise.all([
  build({
    ...common,
    entryPoints: [path.join(root, 'src/index.js')],
    outfile: path.join(outdir, 'helper.esm.js'),
    format: 'esm',
  }),
  build({
    ...common,
    entryPoints: [path.join(root, 'src/boot.js')],
    outfile: path.join(outdir, 'helper.iife.js'),
    format: 'iife',
  }),
  build({
    ...common,
    minify: true,
    entryPoints: [path.join(root, 'src/boot.js')],
    outfile: path.join(outdir, 'helper.min.js'),
    format: 'iife',
  }),
]);

const minified = await readFile(path.join(outdir, 'helper.min.js'), 'utf8');
const encodedBundle = encodeURIComponent(minified);
const payload = `javascript:${encodedBundle}`;
const standalone = `javascript:(()=>{const s=document.createElement("script");s.textContent=decodeURIComponent("${encodedBundle}");(document.documentElement||document.head).appendChild(s);s.remove()})()`;
const loader = `javascript:(async()=>{try{const r=await fetch("https://raw.githubusercontent.com/285190-tech/Helper/main/dist/helper.payload.txt");if(!r.ok)throw new Error("HTTP "+r.status);const t=await r.text();new Function(decodeURIComponent(t.trim().replace(/^javascript:/,"")))()}catch(e){console.error("[helper] loader failed:",e)}})()`;
await Promise.all([
  writeFile(path.join(outdir, 'helper.payload.txt'), payload, 'utf8'),
  writeFile(path.join(outdir, 'helper.bookmarklet.txt'), loader, 'utf8'),
  writeFile(path.join(outdir, 'helper.standalone.bookmarklet.txt'), standalone, 'utf8'),
]);

const userscript = `// ==UserScript==\n// @name         Helper Object Graph Explorer\n// @namespace    https://github.com/285190-tech/Helper\n// @version      ${packageJson.version}\n// @description  Browse, search, inspect and edit the live page object graph.\n// @match        *://*/*\n// @run-at       document-idle\n// @grant        none\n// ==/UserScript==\n\n${minified}`;
await writeFile(path.join(outdir, 'helper.user.js'), userscript, 'utf8');
