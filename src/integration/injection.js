/**
 * Optional adapter for injection v2.0.0. It never imports injection and
 * never calls inject(): the watcher is detected only when already mounted.
 *
 * Forward selection uses the documented panel.select(path, options) API.
 * For reverse selection, the adapter exposes selectInExplorer(path) and
 * opportunistically observes clicks within panel.root on elements carrying a
 * data-path attribute. The latter is DOM-level best effort, not a required
 * injection API; consumers may call selectInExplorer from their own bridge.
 */
export function connectInjection(explorer, targetWindow = globalThis.window) {
  const watcherPanel = targetWindow?.__injection__ ?? null;
  if (!watcherPanel || typeof watcherPanel.select !== 'function' || !watcherPanel.watcher) {
    return {
      connected: false,
      panel: null,
      watcher: null,
      selectInExplorer: () => ({ ok: false, reason: 'injection watcher is not mounted' }),
      disconnect() {},
    };
  }

  const watcher = watcherPanel.watcher;
  explorer.setWatcher(watcher);
  explorer.setRevealHandler((path) => watcherPanel.select(path, { scrollIntoView: true }));

  const onExplorerSelect = (path) => {
    watcherPanel.select(path, { scrollIntoView: true });
  };
  explorer.on('select', onExplorerSelect);

  const selectInExplorer = (path) => explorer.revealPath(path);
  const root = watcherPanel.root;
  const onWatcherClick = (event) => {
    const path = getPathFromEvent(event);
    if (path !== null) selectInExplorer(path);
  };
  if (root && typeof root.addEventListener === 'function') {
    root.addEventListener('click', onWatcherClick, true);
  }

  let disconnected = false;
  return {
    connected: true,
    panel: watcherPanel,
    watcher,
    selectInExplorer,
    disconnect() {
      if (disconnected) return;
      disconnected = true;
      explorer.off('select', onExplorerSelect);
      if (root && typeof root.removeEventListener === 'function') {
        root.removeEventListener('click', onWatcherClick, true);
      }
      explorer.setWatcher(null);
      explorer.setRevealHandler(null);
    },
  };
}

function getPathFromEvent(event) {
  const candidates =
    typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
  for (const candidate of candidates) {
    if (candidate?.dataset && Object.hasOwn(candidate.dataset, 'path')) {
      return candidate.dataset.path;
    }
  }
  return null;
}
