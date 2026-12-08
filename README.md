# Helper

**Helper** (`window.helper`) is a browser-side object-graph explorer: a Dex-style window for browsing, searching, inspecting, and carefully editing live JavaScript objects. It is designed to run alongside the separate `injection` watcher. Helper answers “what is here, and what is this?”; injection answers “what changed?”.

Helper traverses objects on demand. It is **not a debugger**, network inspector, breakpoint engine, or arbitrary-property interception tool. It does not use `Proxy` instrumentation.

## Quick start

### Bookmarklet

Build or download the single-line loader at [`dist/helper.bookmarklet.txt`](dist/helper.bookmarklet.txt). Copy its complete contents into a browser bookmark's URL field, then click it on the page you want to inspect. The loader fetches [`dist/helper.payload.txt`](dist/helper.payload.txt) from this repository's `main` branch, decodes it, and executes it. It therefore requires network access to `raw.githubusercontent.com` and a page context that permits `fetch` and dynamic `Function` execution. A second click reveals the existing panel instead of mounting another panel or refresh timer.

For an offline, self-contained bookmark, use [`dist/helper.standalone.bookmarklet.txt`](dist/helper.standalone.bookmarklet.txt) instead. Both bookmarklets run code in the page context and may be blocked by a page's Content Security Policy. The userscript and IIFE alternatives are also included in `dist/`.

### Userscript

Install [`dist/helper.user.js`](dist/helper.user.js) in a userscript manager. It runs at document idle and publishes the explorer as `window.helper`.

### Browser ESM

```js
import { createExplorer } from 'helper';

const explorer = createExplorer({ root: window, rootName: 'window' });
explorer.mount();
// Later: explorer.destroy();
```

Importing `helper` has no DOM or global side effects. `createExplorer()` returns an unmounted instance. The ESM package entry is `dist/helper.esm.js`; the pure traversal utilities are also available from `helper/tree`.

## Explorer features

- Lazy, bounded tree traversal with expand/collapse, keyboard navigation, type glyphs, count badges, and cycle/depth/cap indicators.
- Search by path/name, kind, or value. Examples: `name~="bakery"`, `kind=number`, `value>100`.
- Detail view with path, kind, current/previous value, watcher change count, aliases, descriptor flags, and a copyable JavaScript expression.
- Strict primitive editing. Booleans accept only `true` or `false`; numbers must be finite and use an unambiguous numeric format. Failed writes are shown as failures.
- JSON-safe subtree snapshots with cycle and depth handling, plus path jump, breadcrumbs, query history, and optional watcher reveal.
- A draggable, resizable, independently closable shadow-DOM window. Helper stores geometry in `localStorage` under `helper-explorer:v1` and uses z-index `2147482000`, below injection's `2147483000`.

Traversal limits and warnings are surfaced in the UI. Getters can throw or have side effects; Helper catches getter errors but cannot make arbitrary page getters safe.

## Optional `injection` integration

The adapter is optional and never mounts another watcher. It detects an already-mounted `window.__injection__` panel and uses its documented `panel.select(path, { scrollIntoView })` and `panel.watcher` APIs. Writes are routed exclusively through `watcher.write(path, value)`.

```js
import { createExplorer, connectInjection } from 'helper';

const explorer = createExplorer({ root: window });
explorer.mount();
const bridge = connectInjection(explorer, window);

// When present, explorer selections are forwarded to injection.
// bridge.selectInExplorer(path) is also provided for an explicit reverse bridge.
// bridge.disconnect(); explorer.destroy();
```

If injection is absent, `bridge.connected` is `false` and the explorer remains fully functional. For automatic reverse selection, the adapter opportunistically recognizes clicked watcher elements with a `data-path` attribute inside `panel.root`; because injection v2.0.0 does not specify a selection callback, consumers can instead call `bridge.selectInExplorer(path)` from their own event bridge. This adapter does not patch or modify injection.

## Build and verify

Requires Node.js 20 or newer.

```sh
npm ci
npm test
npm run lint
npm run format:check
npm run verify:dist
npm run verify:readme
npm run smoke
```

`npm run build` regenerates the committed `dist/` artifacts deterministically. `verify:dist` rebuilds to a scratch directory and byte-compares every shipped artifact; it also checks the bookmarklet's scheme, encoding, and single-line form. `smoke` loads the real IIFE and decoded bookmarklet in jsdom and checks singleton/idempotent mounting.

## Development demo

After `npm run build`, serve the repository root over HTTP and open [`demo/index.html`](demo/index.html). The page includes a sample object graph and mounts the ESM explorer.

## License and design credits

Helper is licensed under **GPL-3.0-or-later**; see [`LICENSE`](LICENSE). Design references and licensing lineage are documented in [`NOTICE.md`](NOTICE.md). The GUI was written from scratch; no Dex code or assets are copied.
