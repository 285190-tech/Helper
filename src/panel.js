/**
 * panel.js — the Helper explorer UI.
 *
 * A single Dex-style window: title bar (draggable, closable, minimizable),
 * a left tree pane, a right detail pane, and a bottom search toolbar.
 * Everything renders into a shadow root on a host element; no
 * document-level event handlers are installed (drag/resize use pointer
 * capture on the panel's own elements), and all dynamic text goes through
 * `textContent` — never `innerHTML`.
 *
 * The tree is reconciled, not rebuilt: rows are keyed by path and updated
 * in place, so scroll position, selection and in-flight typing survive a
 * refresh, and an idle refresh mutates nothing.
 */

import {
  childrenOf,
  kindOf,
  formatValue,
  kindTag,
  parsePath,
  formatPath,
  resolvePath,
  writePath,
  validateValueInput,
  isEditableKind,
  descriptorInfo,
  copyExpression,
  searchTree,
  snapshot,
  findAliases,
  DEFAULT_MAX_CHILDREN,
  DEFAULT_MAX_NODES,
  DEFAULT_MAX_DEPTH,
} from './tree.js';

export const VERSION = '0.1.0';

export const HOST_ID = 'helper-explorer-host';
/** One z-index ladder: below injection's 2147483000, above the page. */
export const Z_INDEX = 2147482000;
export const STORAGE_KEY = 'helper-explorer:v1';
export const HISTORY_KEY = 'helper-explorer:history';

const DEFAULT_WIDTH = 760;
const DEFAULT_HEIGHT = 520;
const MIN_WIDTH = 360;
const MIN_HEIGHT = 260;
const MAX_HISTORY = 20;
const MAX_ALIASES_SHOWN = 5;

const CSS = `
:host { all: initial; }
.panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  color: #e6edf3;
  font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow: hidden;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.55);
}
.titlebar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: #161b22;
  border-bottom: 1px solid #30363d;
  cursor: grab;
  user-select: none;
  flex: 0 0 auto;
}
.titlebar:active { cursor: grabbing; }
.title-glyph { color: #58a6ff; font-weight: bold; }
.title-text { font-weight: bold; letter-spacing: 0.02em; }
.title-version { color: #8b949e; }
.title-spacer { flex: 1 1 auto; }
.btn {
  background: #21262d;
  border: 1px solid #30363d;
  border-radius: 4px;
  color: #e6edf3;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
  white-space: nowrap;
}
.btn:hover { background: #30363d; }
.btn:disabled { opacity: 0.45; cursor: default; }
.btn.danger:hover { background: #6e2a2a; }
.body { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.body.minimized { display: none; }
.breadcrumb {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 8px;
  border-bottom: 1px solid #21262d;
  overflow-x: auto;
  white-space: nowrap;
  flex: 0 0 auto;
}
.crumb {
  background: none;
  border: none;
  color: #58a6ff;
  font: inherit;
  padding: 0 2px;
  cursor: pointer;
}
.crumb:hover { text-decoration: underline; }
.crumb-sep { color: #8b949e; }
.main { display: flex; flex: 1 1 auto; min-height: 0; }
.tree-pane {
  display: flex;
  flex-direction: column;
  flex: 1 1 55%;
  min-width: 0;
  border-right: 1px solid #30363d;
}
.tree-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  border-bottom: 1px solid #21262d;
  flex: 0 0 auto;
}
.tree-toolbar label { color: #8b949e; display: flex; align-items: center; gap: 3px; cursor: pointer; }
.root-label { color: #8b949e; }
.tree-meta { color: #8b949e; margin-left: auto; }
.tree {
  flex: 1 1 auto;
  overflow: auto;
  padding: 4px 0;
  outline: none;
}
.tree:focus { box-shadow: inset 0 0 0 1px #1f6feb; }
.row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 1px 8px 1px 4px;
  cursor: pointer;
  white-space: nowrap;
}
.row:hover { background: #161b22; }
.row.selected { background: rgba(31, 111, 235, 0.25); box-shadow: inset 2px 0 0 #58a6ff; }
.row.more { color: #8b949e; cursor: default; font-style: italic; }
.toggle { width: 12px; flex: 0 0 12px; color: #8b949e; text-align: center; user-select: none; }
.kind-tag { flex: 0 0 auto; font-size: 10px; padding: 0 3px; border-radius: 3px; background: #21262d; }
.kind-number, .kind-bigint { color: #7ee787; }
.kind-string { color: #a5d6ff; }
.kind-boolean { color: #ffa657; }
.kind-null, .kind-undefined { color: #8b949e; }
.kind-array { color: #d2a8ff; }
.kind-object { color: #79c0ff; }
.kind-function { color: #f778ba; }
.kind-symbol { color: #f0883e; }
.kind-error { color: #f85149; }
.row-name { color: #e6edf3; }
.row-value { color: #8b949e; overflow: hidden; text-overflow: ellipsis; }
.row-badge { color: #d2a8ff; font-size: 10px; }
.row-flag { color: #f0883e; font-size: 10px; }
.detail-pane {
  flex: 1 1 45%;
  min-width: 0;
  overflow: auto;
  padding: 8px;
}
.detail-empty { color: #8b949e; padding: 16px 4px; }
.detail-title { display: flex; align-items: baseline; gap: 6px; margin-bottom: 6px; }
.detail-title .name { font-size: 14px; font-weight: bold; word-break: break-all; }
.detail-fields { margin: 0 0 8px 0; }
.field { display: flex; gap: 8px; padding: 2px 0; border-bottom: 1px solid #161b22; }
.field dt { flex: 0 0 86px; color: #8b949e; }
.field dd { margin: 0; flex: 1 1 auto; word-break: break-all; }
.detail-actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.edit-row { display: flex; gap: 6px; align-items: center; margin-top: 8px; }
.edit-row input {
  flex: 1 1 auto;
  min-width: 0;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 4px;
  color: #e6edf3;
  font: inherit;
  padding: 3px 6px;
}
.edit-error { color: #f85149; margin-top: 4px; min-height: 1.2em; }
.edit-note { color: #8b949e; margin-top: 8px; }
.status-note { color: #7ee787; margin-top: 8px; word-break: break-all; }
.status-note.error { color: #f85149; }
.searchbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  background: #161b22;
  border-top: 1px solid #30363d;
  flex: 0 0 auto;
}
.search-wrap { position: relative; flex: 1 1 auto; min-width: 0; display: flex; }
.search-wrap input, .jump-wrap input {
  flex: 1 1 auto;
  min-width: 0;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 4px;
  color: #e6edf3;
  font: inherit;
  padding: 3px 6px;
}
.suggestions {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  margin-top: 2px;
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 4px;
  max-height: 160px;
  overflow: auto;
  z-index: 10;
}
.suggestion { padding: 3px 6px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.suggestion:hover, .suggestion.active { background: #1f6feb; }
.jump-wrap { display: flex; gap: 4px; flex: 0 1 220px; min-width: 0; }
.search-meta { color: #8b949e; flex: 0 0 auto; }
.search-meta.error { color: #f85149; }
.context-menu {
  position: absolute;
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 2px 0;
  min-width: 180px;
  z-index: 20;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
}
.context-item { padding: 3px 10px; cursor: pointer; white-space: nowrap; }
.context-item:hover { background: #1f6feb; }
.context-sep { border-top: 1px solid #30363d; margin: 2px 0; }
.resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
}
`;

function h(doc, tag, className, text) {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}

export class ExplorerPanel {
  constructor(options = {}) {
    this.win = options.window ?? globalThis;
    this.doc = this.win.document;
    this.root = options.root ?? this.win;
    this.rootName = options.rootName ?? 'window';
    this.storageKey = options.storageKey ?? STORAGE_KEY;
    this.zIndex = options.zIndex ?? Z_INDEX;
    this.autoRefresh = options.autoRefresh ?? true;
    this.refreshInterval = options.refreshInterval ?? 1000;
    this.maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
    this.maxChildren = options.maxChildren ?? DEFAULT_MAX_CHILDREN;
    this.maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;

    this.host = null;
    this.shadow = null;
    this.el = {};
    this.mounted = false;
    this.hidden = false;
    this.minimized = false;

    this.expanded = new Set(['']); // the root starts expanded
    this.selectedPath = null;
    this.rows = new Map(); // path -> row element (reconciliation)
    this.rowSigs = new Map(); // path -> last rendered signature
    this.searchResults = null; // null = tree mode, array = search mode
    this.history = this.loadHistory();
    this.suggestionIndex = -1;
    this.timer = null;
    this.listeners = new Map();
    this.watcher = null;
    this.revealHandler = null;
    this.aliasCache = { path: null, value: undefined, aliases: [] };
    this.lastBreadcrumbPath = undefined;
    this.editPath = null;
  }

  /* ------------------------------------------------------------ lifecycle */

  mount() {
    if (this.mounted) return this;
    const doc = this.doc;
    const host = doc.createElement('div');
    host.id = HOST_ID;
    host.style.position = 'fixed';
    host.style.zIndex = String(this.zIndex);
    host.style.left = '24px';
    host.style.top = '24px';
    host.style.width = `${DEFAULT_WIDTH}px`;
    host.style.height = `${DEFAULT_HEIGHT}px`;
    this.shadow = host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = CSS;
    this.shadow.appendChild(style);
    this.host = host;
    this.buildSkeleton();
    this.restoreGeometry();
    (doc.body ?? doc.documentElement).appendChild(host);
    this.mounted = true;
    this.hidden = false;
    this.render();
    this.updateDetail();
    this.startAutoRefresh();
    return this;
  }

  destroy() {
    this.stopAutoRefresh();
    if (this.host && this.host.parentNode) {
      this.host.parentNode.removeChild(this.host);
    }
    this.host = null;
    this.shadow = null;
    this.el = {};
    this.rows.clear();
    this.rowSigs.clear();
    this.mounted = false;
    this.hidden = false;
    return this;
  }

  reveal() {
    if (!this.mounted) return this.mount();
    this.hidden = false;
    this.minimized = false;
    this.host.style.display = '';
    this.el.body.classList.remove('minimized');
    if (this.timer === null) this.startAutoRefresh();
    this.refresh();
    this.el.tree.focus();
    return this;
  }

  hide() {
    if (!this.mounted) return this;
    this.hidden = true;
    this.host.style.display = 'none';
    this.stopAutoRefresh();
    this.saveGeometry();
    return this;
  }

  isMounted() {
    return this.mounted;
  }

  isVisible() {
    return this.mounted && !this.hidden;
  }

  /* ------------------------------------------------------------- geometry */

  storageGet(key) {
    try {
      return this.win.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  storageSet(key, value) {
    try {
      this.win.localStorage.setItem(key, value);
    } catch {
      /* storage unavailable (private mode, blocked cookies) — not fatal */
    }
  }

  saveGeometry() {
    if (!this.host) return;
    const rect = this.host.getBoundingClientRect();
    this.storageSet(
      this.storageKey,
      JSON.stringify({
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      }),
    );
  }

  restoreGeometry() {
    const raw = this.storageGet(this.storageKey);
    if (!raw) return;
    let geo;
    try {
      geo = JSON.parse(raw);
    } catch {
      return;
    }
    if (!geo || typeof geo !== 'object') return;
    if (Number.isFinite(geo.left)) this.host.style.left = `${geo.left}px`;
    if (Number.isFinite(geo.top)) this.host.style.top = `${geo.top}px`;
    if (Number.isFinite(geo.width)) {
      this.host.style.width = `${Math.max(MIN_WIDTH, geo.width)}px`;
    }
    if (Number.isFinite(geo.height)) {
      this.host.style.height = `${Math.max(MIN_HEIGHT, geo.height)}px`;
    }
  }

  wireDragAndResize() {
    const { titlebar, resizeHandle } = this.el;
    let drag = null;
    titlebar.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button')) return;
      const rect = this.host.getBoundingClientRect();
      drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
      try {
        titlebar.setPointerCapture(event.pointerId);
      } catch {
        /* pointer capture unavailable (jsdom) — drag is best-effort */
      }
    });
    titlebar.addEventListener('pointermove', (event) => {
      if (!drag) return;
      this.host.style.left = `${Math.round(event.clientX - drag.dx)}px`;
      this.host.style.top = `${Math.round(event.clientY - drag.dy)}px`;
    });
    const endDrag = () => {
      if (!drag) return;
      drag = null;
      this.saveGeometry();
    };
    titlebar.addEventListener('pointerup', endDrag);
    titlebar.addEventListener('pointercancel', endDrag);

    let resizing = null;
    resizeHandle.addEventListener('pointerdown', (event) => {
      const rect = this.host.getBoundingClientRect();
      resizing = { x: event.clientX, y: event.clientY, w: rect.width, h: rect.height };
      try {
        resizeHandle.setPointerCapture(event.pointerId);
      } catch {
        /* see above */
      }
      event.preventDefault();
    });
    resizeHandle.addEventListener('pointermove', (event) => {
      if (!resizing) return;
      this.host.style.width = `${Math.max(MIN_WIDTH, Math.round(resizing.w + event.clientX - resizing.x))}px`;
      this.host.style.height = `${Math.max(MIN_HEIGHT, Math.round(resizing.h + event.clientY - resizing.y))}px`;
    });
    const endResize = () => {
      if (!resizing) return;
      resizing = null;
      this.saveGeometry();
    };
    resizeHandle.addEventListener('pointerup', endResize);
    resizeHandle.addEventListener('pointercancel', endResize);
  }

  /* ------------------------------------------------------------------ DOM */

  buildSkeleton() {
    const doc = this.doc;
    const root = this.shadow;
    const panel = h(doc, 'div', 'panel');
    root.appendChild(panel);

    const titlebar = h(doc, 'div', 'titlebar');
    titlebar.appendChild(h(doc, 'span', 'title-glyph', '⌗'));
    titlebar.appendChild(h(doc, 'span', 'title-text', 'Helper'));
    titlebar.appendChild(h(doc, 'span', 'title-version', `v${VERSION}`));
    titlebar.appendChild(h(doc, 'span', 'title-spacer'));
    const minBtn = h(doc, 'button', 'btn', '–');
    minBtn.title = 'Minimize';
    const closeBtn = h(doc, 'button', 'btn danger', '×');
    closeBtn.title = 'Close';
    titlebar.appendChild(minBtn);
    titlebar.appendChild(closeBtn);
    panel.appendChild(titlebar);

    const body = h(doc, 'div', 'body');
    panel.appendChild(body);

    const breadcrumb = h(doc, 'div', 'breadcrumb');
    body.appendChild(breadcrumb);

    const main = h(doc, 'div', 'main');
    body.appendChild(main);

    const treePane = h(doc, 'div', 'tree-pane');
    main.appendChild(treePane);
    const treeToolbar = h(doc, 'div', 'tree-toolbar');
    treePane.appendChild(treeToolbar);
    const refreshBtn = h(doc, 'button', 'btn', '↻ Refresh');
    refreshBtn.title = 'Re-scan the live tree';
    treeToolbar.appendChild(refreshBtn);
    const autoLabel = h(doc, 'label');
    const autoBox = doc.createElement('input');
    autoBox.type = 'checkbox';
    autoBox.checked = this.autoRefresh;
    autoLabel.appendChild(autoBox);
    autoLabel.appendChild(doc.createTextNode('Auto'));
    treeToolbar.appendChild(autoLabel);
    treeToolbar.appendChild(h(doc, 'span', 'root-label', this.rootName));
    const treeMeta = h(doc, 'span', 'tree-meta');
    treeToolbar.appendChild(treeMeta);
    const tree = h(doc, 'div', 'tree');
    tree.tabIndex = 0;
    tree.setAttribute('role', 'tree');
    treePane.appendChild(tree);

    const detailPane = h(doc, 'div', 'detail-pane');
    main.appendChild(detailPane);

    const searchbar = h(doc, 'div', 'searchbar');
    body.appendChild(searchbar);
    const searchWrap = h(doc, 'div', 'search-wrap');
    const searchInput = doc.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Search: name~="foo"  kind=number  value>100';
    searchInput.setAttribute('aria-label', 'Search the object graph');
    searchWrap.appendChild(searchInput);
    const suggestions = h(doc, 'div', 'suggestions');
    suggestions.style.display = 'none';
    searchWrap.appendChild(suggestions);
    searchbar.appendChild(searchWrap);
    const searchGo = h(doc, 'button', 'btn', 'Search');
    searchbar.appendChild(searchGo);
    const searchClear = h(doc, 'button', 'btn', 'Clear');
    searchClear.style.display = 'none';
    searchbar.appendChild(searchClear);
    const searchMeta = h(doc, 'span', 'search-meta');
    searchbar.appendChild(searchMeta);
    const jumpWrap = h(doc, 'div', 'jump-wrap');
    const jumpInput = doc.createElement('input');
    jumpInput.type = 'text';
    jumpInput.placeholder = 'Jump to path…';
    jumpInput.setAttribute('aria-label', 'Jump to path');
    jumpWrap.appendChild(jumpInput);
    const jumpGo = h(doc, 'button', 'btn', 'Go');
    jumpWrap.appendChild(jumpGo);
    searchbar.appendChild(jumpWrap);

    const resizeHandle = h(doc, 'div', 'resize-handle');
    panel.appendChild(resizeHandle);

    this.el = {
      panel,
      titlebar,
      minBtn,
      closeBtn,
      body,
      breadcrumb,
      treeToolbar,
      refreshBtn,
      autoBox,
      rootLabel: treeToolbar.querySelector('.root-label'),
      treeMeta,
      tree,
      detailPane,
      searchbar,
      searchInput,
      suggestions,
      searchGo,
      searchClear,
      searchMeta,
      jumpInput,
      jumpGo,
      resizeHandle,
    };

    minBtn.addEventListener('click', () => this.toggleMinimize());
    closeBtn.addEventListener('click', () => this.hide());
    refreshBtn.addEventListener('click', () => this.refresh());
    autoBox.addEventListener('change', () => {
      this.autoRefresh = autoBox.checked;
      if (this.autoRefresh) this.startAutoRefresh();
      else this.stopAutoRefresh();
    });
    tree.addEventListener('keydown', (event) => this.onTreeKeydown(event));
    tree.addEventListener('contextmenu', (event) => this.onTreeContextMenu(event));
    searchGo.addEventListener('click', () => this.runSearch(searchInput.value));
    searchClear.addEventListener('click', () => this.clearSearch());
    searchInput.addEventListener('keydown', (event) => this.onSearchKeydown(event));
    searchInput.addEventListener('input', () => this.updateSuggestions());
    jumpGo.addEventListener('click', () => this.jumpToPath(jumpInput.value));
    jumpInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.jumpToPath(jumpInput.value);
    });
    this.wireDragAndResize();
    this.buildDetail();
  }

  toggleMinimize() {
    this.minimized = !this.minimized;
    this.el.body.classList.toggle('minimized', this.minimized);
    this.saveGeometry();
  }

  /* ------------------------------------------------------------ tree view */

  /**
   * Compute the visible rows: the root plus the children of every expanded
   * node (lazy — one level at a time), or the flat search results.
   */
  computeVisibleRows() {
    if (this.searchResults) {
      return this.searchResults.map((node) => ({
        path: node.path,
        name: node.name,
        kind: node.kind,
        value: node.value,
        depth: 0,
        childCount: node.childCount,
        hasChildren: node.hasChildren,
        truncated: node.truncated,
        circular: node.circular,
        error: undefined,
        inSearch: true,
      }));
    }
    const rows = [];
    const ancestors = new Set();
    const visit = (value, path, name, depth) => {
      const kind = kindOf(value);
      const circular = ancestors.has(value);
      const listed = childrenOf(value, { maxChildren: this.maxChildren });
      rows.push({
        path,
        name,
        kind,
        value,
        depth,
        childCount: listed.total,
        hasChildren: listed.total > 0 && !circular,
        truncated: listed.truncated,
        circular,
        error: listed.error,
        listed,
      });
      if (!this.expanded.has(path) || circular || listed.total === 0) return;
      ancestors.add(value);
      for (const child of listed.children) {
        const childPath =
          path === '' ? formatPath([child.name]) : `${path}.${formatPath([child.name])}`;
        visit(child.value, childPath, child.name, depth + 1);
      }
      ancestors.delete(value);
      if (listed.truncated) {
        rows.push({
          path: `${path}::more`,
          name: `… and ${listed.total - listed.children.length} more`,
          kind: 'more',
          value: undefined,
          depth: depth + 1,
          childCount: 0,
          hasChildren: false,
          truncated: false,
          circular: false,
          error: undefined,
          more: true,
        });
      }
    };
    visit(this.root, '', this.rootName, 0);
    return rows;
  }

  rowSignature(row) {
    return [
      row.name,
      row.kind,
      row.error ? `err:${row.error}` : formatValue(row.value, row.kind),
      row.childCount,
      row.hasChildren ? 1 : 0,
      row.truncated ? 1 : 0,
      row.circular ? 1 : 0,
      row.path === this.selectedPath ? 1 : 0,
      row.depth,
    ].join('|');
  }

  createRow(row) {
    const doc = this.doc;
    const el = h(doc, 'div', 'row');
    el.dataset.path = row.path;
    const toggle = h(doc, 'span', 'toggle');
    const tag = h(doc, 'span', 'kind-tag');
    const name = h(doc, 'span', 'row-name');
    const value = h(doc, 'span', 'row-value');
    const badge = h(doc, 'span', 'row-badge');
    const flag = h(doc, 'span', 'row-flag');
    el.appendChild(toggle);
    el.appendChild(tag);
    el.appendChild(name);
    el.appendChild(value);
    el.appendChild(badge);
    el.appendChild(flag);
    el.addEventListener('click', (event) => {
      if (row.more) return;
      if (event.target === toggle) {
        this.toggleExpand(row.path);
        return;
      }
      if (this.searchResults) this.revealPath(row.path);
      else this.select(row.path);
    });
    el.addEventListener('dblclick', () => {
      if (!row.more && row.hasChildren) this.toggleExpand(row.path);
    });
    el.addEventListener('contextmenu', (event) => {
      if (row.more) return;
      event.preventDefault();
      this.select(row.path);
      this.openContextMenu(event, row.path);
    });
    this.updateRow(el, row, true);
    return el;
  }

  updateRow(el, row, force = false) {
    const sig = this.rowSignature(row);
    if (!force && this.rowSigs.get(row.path) === sig) return;
    this.rowSigs.set(row.path, sig);
    const [toggle, tag, name, value, badge, flag] = el.children;
    el.style.paddingLeft = `${row.depth * 14 + 6}px`;
    el.classList.toggle('selected', row.path === this.selectedPath);
    el.classList.toggle('more', !!row.more);
    toggle.textContent = row.more
      ? ''
      : row.hasChildren
        ? this.expanded.has(row.path)
          ? '▾'
          : '▸'
        : '·';
    tag.textContent = row.more ? '' : kindTag(row.kind);
    tag.className = `kind-tag kind-${row.kind}`;
    name.textContent = row.name;
    value.textContent = row.error
      ? `⚠ ${row.error}`
      : row.more
        ? ''
        : formatValue(row.value, row.kind);
    badge.textContent =
      !row.more && row.childCount > 0 && (row.kind === 'array' || row.kind === 'object')
        ? `[${row.childCount}]`
        : '';
    flag.textContent = row.circular ? '↺' : row.truncated ? '…' : '';
    flag.title = row.circular ? 'Circular reference' : row.truncated ? 'Children truncated' : '';
  }

  /**
   * Reconcile the tree DOM with the live object graph. Rows are keyed by
   * path; unchanged rows are not touched, so an idle refresh mutates
   * nothing and scroll position / selection / typing survive.
   */
  render() {
    if (!this.mounted) return;
    const tree = this.el.tree;
    const desired = this.computeVisibleRows();
    const desiredPaths = new Set(desired.map((r) => r.path));
    // Remove stale rows first (real changes only).
    for (const [path, el] of [...this.rows]) {
      if (!desiredPaths.has(path)) {
        el.remove();
        this.rows.delete(path);
        this.rowSigs.delete(path);
      }
    }
    // Place rows in order; unchanged rows are already in position.
    let cursor = tree.firstChild;
    for (const row of desired) {
      let el = this.rows.get(row.path);
      if (!el) {
        el = this.createRow(row);
        this.rows.set(row.path, el);
      }
      if (el !== cursor) {
        tree.insertBefore(el, cursor);
      } else {
        cursor = cursor.nextSibling;
      }
      this.updateRow(el, row);
    }
    this.el.treeMeta.textContent = this.searchResults
      ? `${desired.length} results`
      : `${desired.length} rows`;
    this.renderBreadcrumb();
  }

  /* ------------------------------------------------------------- selection */

  select(path, options = {}) {
    const resolved = resolvePath(this.root, path);
    if (!resolved.ok) {
      this.setStatus(resolved.reason, true);
      return { ok: false, reason: resolved.reason };
    }
    this.selectedPath = path;
    this.editPath = null;
    this.render();
    this.updateDetail();
    if (options.scrollIntoView) this.scrollSelectedIntoView();
    this.emit('select', path);
    return { ok: true };
  }

  getSelected() {
    return this.selectedPath;
  }

  revealPath(path) {
    const segments = parsePath(path);
    for (let i = 1; i < segments.length; i += 1) {
      this.expanded.add(formatPath(segments.slice(0, i)));
    }
    if (this.searchResults) this.clearSearch();
    return this.select(path, { scrollIntoView: true });
  }

  scrollSelectedIntoView() {
    const el = this.selectedPath === null ? null : this.rows.get(this.selectedPath);
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest' });
      } catch {
        /* jsdom / older browsers */
      }
    }
  }

  expand(path) {
    this.expanded.add(path);
    this.render();
  }

  collapse(path) {
    this.expanded.delete(path);
    this.render();
  }

  toggleExpand(path) {
    if (this.expanded.has(path)) this.collapse(path);
    else this.expand(path);
  }

  expandAll() {
    let budget = this.maxNodes;
    const queue = [{ value: this.root, path: '', depth: 0 }];
    let capped = false;
    while (queue.length > 0 && !capped) {
      const node = queue.shift();
      if (node.depth >= 3) continue;
      const listed = childrenOf(node.value, { maxChildren: this.maxChildren });
      budget -= listed.total;
      if (budget < 0) {
        capped = true;
        break;
      }
      this.expanded.add(node.path);
      for (const child of listed.children) {
        if (child.hasChildren) {
          queue.push({
            value: child.value,
            path:
              node.path === ''
                ? formatPath([child.name])
                : `${node.path}.${formatPath([child.name])}`,
            depth: node.depth + 1,
          });
        }
      }
    }
    this.render();
    this.setStatus(
      capped ? 'Expand-all capped at the node budget' : 'Expanded all (3 levels)',
      capped,
    );
  }

  collapseAll() {
    this.expanded = new Set(['']); // keep the root expanded
    this.render();
  }

  /* -------------------------------------------------------------- keyboard */

  visibleSelectableRows() {
    return this.computeVisibleRows().filter((r) => !r.more);
  }

  onTreeKeydown(event) {
    const rows = this.visibleSelectableRows();
    if (rows.length === 0) return;
    const idx = rows.findIndex((r) => r.path === this.selectedPath);
    const current = idx >= 0 ? rows[idx] : null;
    let handled = true;
    switch (event.key) {
      case 'ArrowDown': {
        const next = rows[Math.min(rows.length - 1, idx + 1)];
        if (next) this.select(next.path, { scrollIntoView: true });
        break;
      }
      case 'ArrowUp': {
        const prev = rows[Math.max(0, idx - 1)];
        if (prev) this.select(prev.path, { scrollIntoView: true });
        break;
      }
      case 'ArrowRight':
        if (current && current.hasChildren) {
          if (!this.expanded.has(current.path)) this.expand(current.path);
          else {
            const firstChild = rows[idx + 1];
            if (firstChild) this.select(firstChild.path, { scrollIntoView: true });
          }
        }
        break;
      case 'ArrowLeft':
        if (current && this.expanded.has(current.path)) {
          this.collapse(current.path);
        } else if (current && current.path !== '') {
          const segments = parsePath(current.path);
          const parent = formatPath(segments.slice(0, -1));
          this.select(parent, { scrollIntoView: true });
        }
        break;
      case 'Home':
        this.select(rows[0].path, { scrollIntoView: true });
        break;
      case 'End':
        this.select(rows[rows.length - 1].path, { scrollIntoView: true });
        break;
      case 'Enter':
        if (current && current.hasChildren) this.toggleExpand(current.path);
        else this.el.editInput?.focus();
        break;
      case ' ':
        if (current && current.hasChildren) this.toggleExpand(current.path);
        break;
      default:
        handled = false;
    }
    if (handled) event.preventDefault();
  }

  /* ----------------------------------------------------------- context menu */

  openContextMenu(event, path) {
    this.closeContextMenu();
    const doc = this.doc;
    const menu = h(doc, 'div', 'context-menu');
    const panelRect = this.el.panel.getBoundingClientRect();
    menu.style.left = `${Math.round(event.clientX - panelRect.left)}px`;
    menu.style.top = `${Math.round(event.clientY - panelRect.top)}px`;
    const items = [
      ['Copy path JS', () => this.copyPathExpr(path)],
      ['Copy value', () => this.copyValue(path)],
      'sep',
      ['Expand all', () => this.expandAll()],
      ['Collapse all', () => this.collapseAll()],
      'sep',
      ['Snapshot subtree', () => this.copySnapshot(path)],
      ['Export JSON', () => this.exportJson(path)],
    ];
    if (this.revealHandler) {
      items.push(['Reveal in watcher', () => this.revealHandler(path)]);
    }
    for (const item of items) {
      if (item === 'sep') {
        menu.appendChild(h(doc, 'div', 'context-sep'));
        continue;
      }
      const [label, action] = item;
      const el = h(doc, 'div', 'context-item', label);
      el.addEventListener('click', () => {
        this.closeContextMenu();
        action();
      });
      menu.appendChild(el);
    }
    this.el.panel.appendChild(menu);
    this.el.contextMenu = menu;
  }

  closeContextMenu() {
    if (this.el.contextMenu) {
      this.el.contextMenu.remove();
      this.el.contextMenu = null;
    }
  }

  /* ----------------------------------------------------------- detail pane */

  buildDetail() {
    const doc = this.doc;
    const pane = this.el.detailPane;
    const empty = h(doc, 'div', 'detail-empty', 'Select a node in the tree to inspect it.');
    pane.appendChild(empty);

    const content = h(doc, 'div', 'detail-content');
    content.style.display = 'none';
    pane.appendChild(content);

    const title = h(doc, 'div', 'detail-title');
    const titleTag = h(doc, 'span', 'kind-tag');
    const titleName = h(doc, 'span', 'name');
    title.appendChild(titleTag);
    title.appendChild(titleName);
    content.appendChild(title);

    const fields = doc.createElement('dl');
    fields.className = 'detail-fields';
    content.appendChild(fields);
    const fieldEls = {};
    const fieldDefs = [
      ['path', 'Path'],
      ['kind', 'Kind'],
      ['value', 'Value'],
      ['previous', 'Previous'],
      ['changes', 'Changes'],
      ['aliases', 'Aliases'],
      ['descriptor', 'Descriptor'],
    ];
    for (const [key, label] of fieldDefs) {
      const row = h(doc, 'div', 'field');
      row.appendChild(h(doc, 'dt', '', label));
      const dd = h(doc, 'dd');
      row.appendChild(dd);
      fields.appendChild(row);
      fieldEls[key] = dd;
    }

    const actions = h(doc, 'div', 'detail-actions');
    content.appendChild(actions);
    const copyExprBtn = h(doc, 'button', 'btn', 'Copy path JS');
    const copyValueBtn = h(doc, 'button', 'btn', 'Copy value');
    const snapshotBtn = h(doc, 'button', 'btn', 'Snapshot');
    const exportBtn = h(doc, 'button', 'btn', 'Export JSON');
    const revealBtn = h(doc, 'button', 'btn', 'Reveal in watcher');
    revealBtn.style.display = 'none';
    for (const btn of [copyExprBtn, copyValueBtn, snapshotBtn, exportBtn, revealBtn]) {
      actions.appendChild(btn);
    }

    const editRow = h(doc, 'div', 'edit-row');
    editRow.appendChild(h(doc, 'span', '', 'Edit'));
    const editInput = doc.createElement('input');
    editInput.type = 'text';
    editInput.setAttribute('aria-label', 'Edit value');
    const editApply = h(doc, 'button', 'btn', 'Apply');
    editRow.appendChild(editInput);
    editRow.appendChild(editApply);
    content.appendChild(editRow);
    const editError = h(doc, 'div', 'edit-error');
    content.appendChild(editError);
    const editNote = h(doc, 'div', 'edit-note');
    content.appendChild(editNote);

    const statusNote = h(doc, 'div', 'status-note');
    pane.appendChild(statusNote);

    this.el.detailEmpty = empty;
    this.el.detailContent = content;
    this.el.titleTag = titleTag;
    this.el.titleName = titleName;
    this.el.fieldEls = fieldEls;
    this.el.copyExprBtn = copyExprBtn;
    this.el.copyValueBtn = copyValueBtn;
    this.el.snapshotBtn = snapshotBtn;
    this.el.exportBtn = exportBtn;
    this.el.revealBtn = revealBtn;
    this.el.editRow = editRow;
    this.el.editInput = editInput;
    this.el.editApply = editApply;
    this.el.editError = editError;
    this.el.editNote = editNote;
    this.el.statusNote = statusNote;

    copyExprBtn.addEventListener('click', () => {
      if (this.selectedPath !== null) this.copyPathExpr(this.selectedPath);
    });
    copyValueBtn.addEventListener('click', () => {
      if (this.selectedPath !== null) this.copyValue(this.selectedPath);
    });
    snapshotBtn.addEventListener('click', () => this.copySnapshot(this.selectedPath ?? ''));
    exportBtn.addEventListener('click', () => this.exportJson(this.selectedPath ?? ''));
    revealBtn.addEventListener('click', () => {
      if (this.revealHandler && this.selectedPath !== null) this.revealHandler(this.selectedPath);
    });
    editApply.addEventListener('click', () => this.applyEdit());
    editInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.applyEdit();
      if (event.key === 'Escape') this.updateDetail();
    });
  }

  updateDetail() {
    if (!this.mounted) return;
    const { detailEmpty, detailContent, fieldEls } = this.el;
    if (this.selectedPath === null) {
      detailEmpty.style.display = '';
      detailContent.style.display = 'none';
      return;
    }
    detailEmpty.style.display = 'none';
    detailContent.style.display = '';
    const path = this.selectedPath;
    const resolved = resolvePath(this.root, path);
    const segments = parsePath(path);
    const displayName = segments.length > 0 ? segments[segments.length - 1] : this.rootName;
    this.el.revealBtn.style.display = this.revealHandler ? '' : 'none';
    if (!resolved.ok) {
      this.el.titleTag.textContent = 'err';
      this.el.titleTag.className = 'kind-tag kind-error';
      this.el.titleName.textContent = displayName;
      fieldEls.path.textContent = path === '' ? this.rootName : path;
      fieldEls.kind.textContent = '—';
      fieldEls.value.textContent = resolved.reason;
      fieldEls.previous.textContent = '—';
      fieldEls.changes.textContent = '—';
      fieldEls.aliases.textContent = '—';
      fieldEls.descriptor.textContent = '—';
      this.el.editRow.style.display = 'none';
      this.el.editNote.style.display = '';
      this.el.editNote.textContent = 'This path no longer exists in the live tree.';
      return;
    }
    const { value, parent, key } = resolved;
    const kind = kindOf(value);
    this.el.titleTag.textContent = kindTag(kind);
    this.el.titleTag.className = `kind-tag kind-${kind}`;
    this.el.titleName.textContent = displayName;
    fieldEls.path.textContent = path === '' ? this.rootName : path;
    fieldEls.kind.textContent = kind;
    fieldEls.value.textContent = formatValue(value, kind);
    const change = this.getChangeInfo(path);
    fieldEls.previous.textContent = change ? formatValue(change.previous) : '—';
    fieldEls.changes.textContent = change ? String(change.count) : '—';
    const aliases = this.getAliases(path, value);
    fieldEls.aliases.textContent = aliases.length
      ? aliases.slice(0, MAX_ALIASES_SHOWN).join(', ') +
        (aliases.length > MAX_ALIASES_SHOWN ? ` … (+${aliases.length - MAX_ALIASES_SHOWN})` : '')
      : '—';
    const desc = parent === null ? null : descriptorInfo(parent, key);
    fieldEls.descriptor.textContent = desc
      ? `${desc.writable ? 'writable' : 'read-only'}${desc.enumerable ? ', enumerable' : ''}${desc.configurable ? ', configurable' : ''}${desc.hasGetter ? ', getter' : ''}${desc.hasSetter ? ', setter' : ''}`
      : '—';
    if (isEditableKind(kind)) {
      this.el.editRow.style.display = '';
      this.el.editNote.style.display = 'none';
      // Never clobber in-flight typing.
      if (this.doc.activeElement !== this.el.editInput) {
        this.el.editInput.value = editableText(value, kind);
      }
      this.editPath = path;
    } else {
      this.el.editRow.style.display = 'none';
      this.el.editNote.style.display = '';
      this.el.editNote.textContent = `Not editable (kind: ${kind}).`;
    }
  }

  /** Previous value + change count from the watcher, when wired. */
  getChangeInfo(path) {
    if (!this.watcher || typeof this.watcher.rows !== 'function') return null;
    const pick = (rows) => {
      if (!Array.isArray(rows)) return null;
      const mine = rows.filter((r) => r && r.path === path);
      if (mine.length === 0) return null;
      mine.sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0));
      return { previous: mine[0].previous, count: mine[0].count ?? mine.length };
    };
    try {
      const filtered = pick(this.watcher.rows({ filter: path, maxRows: 5 }));
      if (filtered) return filtered;
    } catch {
      /* fall through to the unfiltered scan */
    }
    try {
      return pick(this.watcher.rows({ maxRows: 200 }));
    } catch {
      return null;
    }
  }

  /** Aliases: the watcher's aliasesFor when wired, else a bounded local walk. */
  getAliases(path, value) {
    if (this.watcher && typeof this.watcher.aliasesFor === 'function') {
      try {
        const aliases = this.watcher.aliasesFor(path);
        if (Array.isArray(aliases)) return aliases;
      } catch {
        /* fall through to the local walk */
      }
    }
    if (this.aliasCache.path === path && this.aliasCache.value === value) {
      return this.aliasCache.aliases;
    }
    const aliases = findAliases(this.root, value, {
      maxDepth: 6,
      maxNodes: 2000,
      rootName: this.rootName,
    });
    this.aliasCache = { path, value, aliases };
    return aliases;
  }

  /* ----------------------------------------------------------------- edit */

  applyEdit() {
    const path = this.selectedPath;
    if (path === null) return;
    const resolved = resolvePath(this.root, path);
    if (!resolved.ok) {
      this.setEditError(resolved.reason);
      return;
    }
    const kind = kindOf(resolved.value);
    const checked = validateValueInput(this.el.editInput.value, kind);
    if (!checked.ok) {
      this.setEditError(checked.reason);
      return;
    }
    const result = this.write(path, checked.value);
    if (!result.ok) {
      // Surface the failure verbatim — never flash success for a failed write.
      this.setEditError(result.reason);
      return;
    }
    this.setEditError('');
    this.setStatus(
      `Wrote ${path === '' ? this.rootName : path} = ${formatValue(result.value, kind)}`,
    );
    this.refresh();
  }

  /**
   * Write through the watcher when wired (it re-resolves, checks
   * writability, verifies, and keeps its baseline in sync), otherwise
   * through the standalone writePath. Never assigns directly.
   */
  write(path, value) {
    if (this.watcher && typeof this.watcher.write === 'function') {
      try {
        const result = this.watcher.write(path, value);
        if (result && typeof result === 'object' && 'ok' in result) return result;
        return { ok: false, reason: 'watcher.write returned an unexpected result' };
      } catch (error) {
        return { ok: false, reason: `watcher.write threw: ${error.message}` };
      }
    }
    return writePath(this.root, path, value);
  }

  /* ----------------------------------------------------------------- copy */

  async copyText(text, label) {
    const nav = this.win.navigator;
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      try {
        await nav.clipboard.writeText(text);
        this.setStatus(`Copied ${label}`);
        return true;
      } catch {
        /* fall through to the execCommand fallback */
      }
    }
    try {
      const ta = this.doc.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      this.el.panel.appendChild(ta);
      ta.select();
      const ok = this.doc.execCommand('copy');
      ta.remove();
      if (ok) {
        this.setStatus(`Copied ${label}`);
        return true;
      }
    } catch {
      /* fall through to the honest failure below */
    }
    this.setStatus(`Clipboard blocked — copy manually: ${text}`, true);
    return false;
  }

  copyPathExpr(path) {
    return this.copyText(copyExpression(this.rootName, path), 'path expression');
  }

  copyValue(path) {
    const resolved = resolvePath(this.root, path);
    if (!resolved.ok) {
      this.setStatus(resolved.reason, true);
      return Promise.resolve(false);
    }
    const kind = kindOf(resolved.value);
    const text =
      kind === 'string'
        ? resolved.value
        : isEditableKind(kind)
          ? formatValue(resolved.value, kind)
          : JSON.stringify(
              snapshot(resolved.value, { maxDepth: this.maxDepth, maxNodes: this.maxNodes }),
            );
    return this.copyText(text, 'value');
  }

  /* ------------------------------------------------------- snapshot/export */

  snapshotSubtree(path = this.selectedPath ?? '') {
    const resolved = resolvePath(this.root, path);
    if (!resolved.ok) return { ok: false, reason: resolved.reason };
    return {
      ok: true,
      value: snapshot(resolved.value, { maxDepth: 10, maxNodes: 2000 }),
    };
  }

  copySnapshot(path) {
    const snap = this.snapshotSubtree(path);
    if (!snap.ok) {
      this.setStatus(snap.reason, true);
      return Promise.resolve(false);
    }
    return this.copyText(JSON.stringify(snap.value, null, 2), 'snapshot JSON');
  }

  exportJson(path = this.selectedPath ?? '') {
    const snap = this.snapshotSubtree(path);
    if (!snap.ok) {
      this.setStatus(snap.reason, true);
      return false;
    }
    const json = JSON.stringify(snap.value, null, 2);
    const urlApi = this.win.URL;
    if (
      urlApi &&
      typeof urlApi.createObjectURL === 'function' &&
      typeof this.win.Blob === 'function'
    ) {
      try {
        const blob = new this.win.Blob([json], { type: 'application/json' });
        const url = urlApi.createObjectURL(blob);
        const a = this.doc.createElement('a');
        a.href = url;
        a.download = `helper-snapshot-${path === '' ? 'root' : path.replace(/[^A-Za-z0-9_.-]+/g, '_')}.json`;
        this.el.panel.appendChild(a);
        a.click();
        a.remove();
        if (typeof urlApi.revokeObjectURL === 'function') urlApi.revokeObjectURL(url);
        this.setStatus(`Exported ${json.length} bytes of JSON`);
        return true;
      } catch (error) {
        this.setStatus(`Export failed: ${error.message} — copied JSON instead`, true);
      }
    }
    this.copyText(json, 'snapshot JSON');
    return false;
  }

  /* ---------------------------------------------------------------- search */

  search(query) {
    this.el.searchInput.value = query;
    return this.runSearch(query);
  }

  runSearch(query) {
    const trimmed = (query ?? '').trim();
    if (trimmed === '') {
      this.clearSearch();
      return { ok: true, results: [] };
    }
    const result = searchTree(this.root, trimmed, {
      maxDepth: this.maxDepth,
      maxNodes: this.maxNodes,
      maxChildren: this.maxChildren,
      rootName: this.rootName,
    });
    if (!result.ok) {
      this.el.searchMeta.textContent = result.reason;
      this.el.searchMeta.classList.add('error');
      return result;
    }
    this.searchResults = result.results;
    this.el.searchMeta.classList.remove('error');
    const notes = [`${result.results.length} results`, `scanned ${result.scanned} nodes`];
    if (result.capped) notes.push('scan capped');
    if (result.truncated) notes.push('truncated');
    this.el.searchMeta.textContent = notes.join(' · ');
    this.el.searchClear.style.display = '';
    this.pushHistory(trimmed);
    this.hideSuggestions();
    this.render();
    return result;
  }

  clearSearch() {
    this.searchResults = null;
    this.el.searchMeta.textContent = '';
    this.el.searchMeta.classList.remove('error');
    this.el.searchClear.style.display = 'none';
    this.render();
  }

  loadHistory() {
    try {
      const raw = this.win.localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((x) => typeof x === 'string').slice(0, MAX_HISTORY)
        : [];
    } catch {
      return [];
    }
  }

  pushHistory(query) {
    this.history = [query, ...this.history.filter((q) => q !== query)].slice(0, MAX_HISTORY);
    this.storageSet(HISTORY_KEY, JSON.stringify(this.history));
  }

  updateSuggestions() {
    const value = this.el.searchInput.value.trim();
    if (value === '') {
      this.hideSuggestions();
      return;
    }
    const fromHistory = this.history.filter(
      (q) => q.toLowerCase().includes(value.toLowerCase()) && q !== value,
    );
    const live = [];
    if (value.length >= 2) {
      const result = searchTree(this.root, `name~="${value.replace(/"/g, '')}"`, {
        maxDepth: 4,
        maxNodes: 500,
        maxResults: 8,
        rootName: this.rootName,
      });
      if (result.ok) {
        for (const node of result.results) live.push(node.path);
      }
    }
    this.showSuggestions([...new Set([...fromHistory, ...live])].slice(0, 8));
  }

  showSuggestions(suggestions) {
    const box = this.el.suggestions;
    box.textContent = '';
    this.suggestionIndex = -1;
    if (suggestions.length === 0) {
      box.style.display = 'none';
      return;
    }
    for (const suggestion of suggestions) {
      const el = h(this.doc, 'div', 'suggestion', suggestion);
      el.addEventListener('click', () => {
        this.el.searchInput.value = suggestion;
        this.hideSuggestions();
        this.runSearch(suggestion);
      });
      box.appendChild(el);
    }
    box.style.display = '';
  }

  hideSuggestions() {
    this.el.suggestions.style.display = 'none';
    this.suggestionIndex = -1;
  }

  onSearchKeydown(event) {
    const items = [...this.el.suggestions.children];
    if (event.key === 'ArrowDown' && items.length > 0) {
      this.suggestionIndex = Math.min(items.length - 1, this.suggestionIndex + 1);
      items.forEach((el, i) => el.classList.toggle('active', i === this.suggestionIndex));
      event.preventDefault();
    } else if (event.key === 'ArrowUp' && items.length > 0) {
      this.suggestionIndex = Math.max(0, this.suggestionIndex - 1);
      items.forEach((el, i) => el.classList.toggle('active', i === this.suggestionIndex));
      event.preventDefault();
    } else if (event.key === 'Enter') {
      if (this.suggestionIndex >= 0 && items[this.suggestionIndex]) {
        this.el.searchInput.value = items[this.suggestionIndex].textContent;
      }
      this.hideSuggestions();
      this.runSearch(this.el.searchInput.value);
    } else if (event.key === 'Escape') {
      this.hideSuggestions();
    }
  }

  /* ------------------------------------------------------------ navigation */

  jumpToPath(path) {
    const trimmed = (path ?? '').trim();
    if (trimmed === '') return { ok: false, reason: 'empty path' };
    const result = this.revealPath(trimmed);
    if (!result.ok) this.setStatus(result.reason, true);
    return result;
  }

  renderBreadcrumb() {
    if (this.lastBreadcrumbPath === this.selectedPath) return;
    this.lastBreadcrumbPath = this.selectedPath;
    const crumb = this.el.breadcrumb;
    crumb.textContent = '';
    const segments = this.selectedPath === null ? [] : parsePath(this.selectedPath);
    const rootBtn = h(this.doc, 'button', 'crumb', this.rootName);
    rootBtn.addEventListener('click', () => this.select(''));
    crumb.appendChild(rootBtn);
    segments.forEach((segment, i) => {
      crumb.appendChild(h(this.doc, 'span', 'crumb-sep', '›'));
      const btn = h(this.doc, 'button', 'crumb', segment);
      btn.addEventListener('click', () => this.select(formatPath(segments.slice(0, i + 1))));
      crumb.appendChild(btn);
    });
  }

  /* ---------------------------------------------------------- auto-refresh */

  startAutoRefresh() {
    this.stopAutoRefresh();
    if (!this.autoRefresh || !this.mounted || this.hidden) return;
    this.timer = this.win.setInterval(() => {
      if (this.hidden || this.minimized) return;
      if (this.doc.hidden) return;
      const active = this.doc.activeElement;
      if (
        active === this.el.searchInput ||
        active === this.el.editInput ||
        active === this.el.jumpInput
      ) {
        return; // never disturb in-flight typing
      }
      this.refresh();
    }, this.refreshInterval);
  }

  stopAutoRefresh() {
    if (this.timer !== null) {
      this.win.clearInterval(this.timer);
      this.timer = null;
    }
  }

  refresh() {
    if (!this.mounted) return;
    this.render();
    this.updateDetail();
  }

  /* --------------------------------------------------------- watcher wiring */

  setWatcher(watcher) {
    this.watcher = watcher;
    this.aliasCache = { path: null, value: undefined, aliases: [] };
    this.updateDetail();
    return this;
  }

  setRevealHandler(fn) {
    this.revealHandler = typeof fn === 'function' ? fn : null;
    this.updateDetail();
    return this;
  }

  /* ----------------------------------------------------------------- events */

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return this;
  }

  off(event, fn) {
    const set = this.listeners.get(event);
    if (set) set.delete(fn);
    return this;
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch {
        /* a listener must never break the panel */
      }
    }
  }

  /* -------------------------------------------------------------- public API */

  setRoot(root, rootName) {
    this.root = root;
    if (rootName !== undefined) this.rootName = rootName;
    this.expanded = new Set(['']);
    this.selectedPath = null;
    this.searchResults = null;
    this.aliasCache = { path: null, value: undefined, aliases: [] };
    this.lastBreadcrumbPath = undefined;
    if (this.el.rootLabel) this.el.rootLabel.textContent = this.rootName;
    this.render();
    this.updateDetail();
    return this;
  }

  getRoot() {
    return this.root;
  }

  setStatus(text, isError = false) {
    if (!this.el.statusNote) return;
    this.el.statusNote.textContent = text;
    this.el.statusNote.classList.toggle('error', !!isError);
  }

  setEditError(text) {
    if (this.el.editError) this.el.editError.textContent = text;
  }
}

function editableText(value, kind) {
  switch (kind) {
    case 'string':
      return value;
    case 'number':
      return String(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'null':
      return 'null';
    case 'undefined':
      return 'undefined';
    case 'bigint':
      return `${value.toString()}n`;
    default:
      return '';
  }
}

export function createExplorer(options = {}) {
  return new ExplorerPanel(options);
}
