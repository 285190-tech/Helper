import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const [iife, loader, payload, standalone] = await Promise.all([
  readFile(path.join(dist, 'helper.iife.js'), 'utf8'),
  readFile(path.join(dist, 'helper.bookmarklet.txt'), 'utf8'),
  readFile(path.join(dist, 'helper.payload.txt'), 'utf8'),
  readFile(path.join(dist, 'helper.standalone.bookmarklet.txt'), 'utf8'),
]);
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://smoke.test/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
try {
  dom.window.eval(iife);
  const first = dom.window.helper;
  if (!first || !first.isMounted()) throw new Error('IIFE did not mount window.helper');
  const host = dom.window.document.getElementById('helper-explorer-host');
  if (!host?.shadowRoot) throw new Error('IIFE did not create shadow DOM host');
  if ('HelperBundle' in dom.window || '__helper__' in dom.window) {
    throw new Error('IIFE leaked an undocumented global');
  }
  const timer = first.timer;
  dom.window.eval(iife);
  if (dom.window.helper !== first || first.timer !== timer)
    throw new Error('second IIFE load duplicated explorer or timer');
  first.destroy();

  const standaloneBody = standalone.slice('javascript:'.length);
  dom.window.eval(standaloneBody);
  const fromStandalone = dom.window.helper;
  if (!fromStandalone?.isMounted())
    throw new Error('standalone bookmarklet failed to mount Helper');
  const standaloneTimer = fromStandalone.timer;
  dom.window.eval(standaloneBody);
  if (dom.window.helper !== fromStandalone || fromStandalone.timer !== standaloneTimer) {
    throw new Error('second standalone bookmarklet execution duplicated explorer or timer');
  }
  fromStandalone.destroy();

  const fetchCalls = [];
  dom.window.fetch = async (url) => {
    fetchCalls.push(url);
    return { ok: true, text: async () => payload };
  };
  dom.window.eval(loader.slice('javascript:'.length));
  await new Promise((resolve) => setTimeout(resolve, 30));
  const fromLoader = dom.window.helper;
  if (!fromLoader?.isMounted()) throw new Error('remote loader did not mount Helper');
  if (fetchCalls.length !== 1 || !fetchCalls[0].endsWith('/dist/helper.payload.txt')) {
    throw new Error('loader did not fetch the published payload URL');
  }
  const loaderTimer = fromLoader.timer;
  dom.window.eval(loader.slice('javascript:'.length));
  await new Promise((resolve) => setTimeout(resolve, 30));
  if (dom.window.helper !== fromLoader || fromLoader.timer !== loaderTimer) {
    throw new Error('second loader execution duplicated explorer or timer');
  }
  if (fetchCalls.length !== 2) throw new Error('loader did not fetch on second click');

  console.log('smoke passed: IIFE, standalone bookmarklet, and remote loader mount idempotently');
} finally {
  dom.window.helper?.destroy();
  dom.window.close();
}
