/**
 * boot.js — runnable entry for the IIFE / bookmarklet / userscript builds.
 *
 * Mounts the explorer against the host window and publishes it as
 * `window.helper`, the only global Helper handle. Loading the bundle twice —
 * or clicking the bookmarklet twice — reveals the existing panel instead of
 * mounting a second one or starting another refresh timer.
 */

import { createExplorer } from './index.js';

const hostWindow = globalThis.window ?? globalThis;

if (hostWindow.helper?.isMounted?.()) {
  hostWindow.helper.reveal();
} else {
  const explorer = createExplorer({ window: hostWindow });
  explorer.mount();
  hostWindow.helper = explorer;
}
