import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createExplorer, HOST_ID, Z_INDEX, STORAGE_KEY } from '../src/index.js';

function makeDom() {
  return new JSDOM('<!doctype html><html><body><main id="app"></main></body></html>', {
    url: 'https://example.com/',
  });
}

function rowPaths(explorer) {
  return [...explorer.el.tree.children].map((el) => el.dataset.path);
}

function rowText(explorer, path) {
  const el = explorer.rows.get(path);
  return el ? el.textContent : null;
}

describe('ExplorerPanel lifecycle', () => {
  let dom;
  let explorer;
  beforeEach(() => {
    dom = makeDom();
  });
  afterEach(() => {
    explorer?.destroy();
  });

  it('mounts a shadow-DOM panel on a host element', () => {
    explorer = createExplorer({ window: dom.window, root: { a: 1 }, autoRefresh: false });
    explorer.mount();
    assert.equal(explorer.isMounted(), true);
    const host = dom.window.document.getElementById(HOST_ID);
    assert.ok(host, 'host element exists');
    assert.ok(host.shadowRoot, 'shadow root exists');
    assert.ok(host.shadowRoot.querySelector('.panel'), 'panel exists in shadow DOM');
    assert.equal(Number(host.style.zIndex), Z_INDEX);
    assert.ok(Z_INDEX < 2147483000, 'explorer sits below the injection watcher');
  });

  it('mount() is idempotent and destroy() removes the host', () => {
    explorer = createExplorer({ window: dom.window, root: {}, autoRefresh: false });
    explorer.mount();
    explorer.mount();
    assert.equal(dom.window.document.querySelectorAll(`#${HOST_ID}`).length, 1);
    explorer.destroy();
    assert.equal(explorer.isMounted(), false);
    assert.equal(dom.window.document.getElementById(HOST_ID), null);
  });

  it('hide() hides and reveal() shows again', () => {
    explorer = createExplorer({ window: dom.window, root: {}, autoRefresh: false });
    explorer.mount();
    explorer.hide();
    assert.equal(explorer.isVisible(), false);
    explorer.reveal();
    assert.equal(explorer.isVisible(), true);
  });

  it('persists geometry under its own storage key', () => {
    explorer = createExplorer({ window: dom.window, root: {}, autoRefresh: false });
    explorer.mount();
    explorer.saveGeometry();
    const raw = dom.window.localStorage.getItem(STORAGE_KEY);
    assert.ok(raw, 'geometry written to localStorage');
    const parsed = JSON.parse(raw);
    for (const key of ['left', 'top', 'width', 'height']) {
      assert.equal(typeof parsed[key], 'number', `${key} is a number`);
    }
  });

  it('restores geometry from its own storage key on mount', () => {
    dom.window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ left: 111, top: 222, width: 500, height: 400 }),
    );
    explorer = createExplorer({ window: dom.window, root: {}, autoRefresh: false });
    explorer.mount();
    assert.equal(explorer.host.style.left, '111px');
    assert.equal(explorer.host.style.top, '222px');
    assert.equal(explorer.host.style.width, '500px');
    assert.equal(explorer.host.style.height, '400px');
  });
});

describe('tree rendering and reconciliation', () => {
  let dom;
  let explorer;
  let root;
  beforeEach(() => {
    dom = makeDom();
    root = { game: { level: 1, name: 'idle' }, count: 3 };
    explorer = createExplorer({ window: dom.window, root, autoRefresh: false });
    explorer.mount();
  });
  afterEach(() => {
    explorer.destroy();
  });

  it('renders the root and its children lazily', () => {
    assert.deepEqual(rowPaths(explorer), ['', 'game', 'count']);
    explorer.expand('game');
    assert.deepEqual(rowPaths(explorer), ['', 'game', 'game.level', 'game.name', 'count']);
    explorer.collapse('game');
    assert.deepEqual(rowPaths(explorer), ['', 'game', 'count']);
  });

  it('select() highlights the row and fills the detail pane', () => {
    explorer.expand('game');
    const result = explorer.select('game.level');
    assert.equal(result.ok, true);
    assert.equal(explorer.getSelected(), 'game.level');
    assert.ok(explorer.rows.get('game.level').classList.contains('selected'));
    assert.equal(explorer.el.fieldEls.path.textContent, 'game.level');
    assert.equal(explorer.el.fieldEls.kind.textContent, 'number');
    assert.equal(explorer.el.fieldEls.value.textContent, '1');
    assert.equal(explorer.el.fieldEls.descriptor.textContent.includes('writable'), true);
  });

  it('select() of a missing path fails honestly', () => {
    const result = explorer.select('game.nope');
    assert.equal(result.ok, false);
    assert.match(result.reason, /does not exist/);
    assert.equal(explorer.getSelected(), null);
  });

  it('revealPath() expands ancestors and selects', () => {
    const result = explorer.revealPath('game.level');
    assert.equal(result.ok, true);
    assert.ok(rowPaths(explorer).includes('game.level'));
    assert.equal(explorer.getSelected(), 'game.level');
  });

  it('refresh() updates rows in place and preserves element identity', () => {
    explorer.expand('game');
    const before = explorer.rows.get('game.level');
    root.game.level = 99;
    explorer.refresh();
    const after = explorer.rows.get('game.level');
    assert.equal(after, before, 'same DOM node, updated in place');
    assert.match(rowText(explorer, 'game.level'), /99/);
  });

  it('an idle refresh mutates nothing', async () => {
    explorer.expand('game');
    explorer.select('game.level');
    const mutations = [];
    const observer = new dom.window.MutationObserver((records) => {
      mutations.push(...records);
    });
    observer.observe(explorer.el.tree, { childList: true, subtree: true, attributes: true });
    explorer.refresh();
    await new Promise((resolve) => setTimeout(resolve, 10));
    observer.disconnect();
    assert.equal(mutations.length, 0, 'idle refresh must not touch the DOM');
  });

  it('keyboard navigation moves the selection', () => {
    explorer.expand('game');
    explorer.select('game.level');
    explorer.el.tree.focus();
    explorer.el.tree.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    assert.equal(explorer.getSelected(), 'game.name');
    explorer.el.tree.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
    );
    assert.equal(explorer.getSelected(), 'game.level');
    explorer.el.tree.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    );
    assert.equal(explorer.getSelected(), 'game');
  });

  it('shows count badges for collections', () => {
    const e2 = createExplorer({
      window: dom.window,
      root: { items: [1, 2, 3] },
      autoRefresh: false,
    });
    e2.mount();
    assert.match(rowText(e2, 'items'), /\[3\]/);
    e2.destroy();
  });
});

describe('editing', () => {
  let dom;
  let explorer;
  let root;
  beforeEach(() => {
    dom = makeDom();
    root = { game: { level: 1, locked: 'x' } };
    explorer = createExplorer({ window: dom.window, root, autoRefresh: false });
    explorer.mount();
    explorer.revealPath('game.level');
  });
  afterEach(() => {
    explorer.destroy();
  });

  it('applies a valid edit through the standalone write path', () => {
    explorer.el.editInput.value = '42';
    explorer.applyEdit();
    assert.equal(root.game.level, 42);
    assert.equal(explorer.el.editError.textContent, '');
    assert.match(explorer.el.statusNote.textContent, /Wrote game\.level = 42/);
  });

  it('rejects invalid input inline and does not write', () => {
    explorer.el.editInput.value = '007';
    explorer.applyEdit();
    assert.equal(root.game.level, 1, 'value unchanged');
    assert.match(explorer.el.editError.textContent, /finite number/);
  });

  it('surfaces a failed write reason verbatim', () => {
    explorer.setWatcher({
      write: () => ({ ok: false, reason: 'nope: read-only property' }),
    });
    explorer.el.editInput.value = '5';
    explorer.applyEdit();
    assert.equal(root.game.level, 1, 'value unchanged');
    assert.equal(explorer.el.editError.textContent, 'nope: read-only property');
    assert.equal(explorer.el.statusNote.textContent.includes('Wrote'), false);
  });

  it('routes writes through watcher.write when wired', () => {
    const calls = [];
    explorer.setWatcher({
      write: (path, value) => {
        calls.push([path, value]);
        return { ok: true, value };
      },
    });
    explorer.el.editInput.value = '7';
    explorer.applyEdit();
    assert.deepEqual(calls, [['game.level', 7]]);
  });

  it('edits land on the live object after the page replaces it', () => {
    const stale = root.game;
    root.game = { level: 9, locked: 'y' };
    explorer.el.editInput.value = '100';
    explorer.applyEdit();
    assert.equal(root.game.level, 100);
    assert.equal(stale.level, 1, 'stale object must not absorb the edit');
  });
});

describe('search, copy, snapshot', () => {
  let dom;
  let explorer;
  let root;
  beforeEach(() => {
    dom = makeDom();
    root = { game: { level: 5, name: 'idle' }, other: { level: 99 } };
    explorer = createExplorer({ window: dom.window, root, autoRefresh: false });
    explorer.mount();
  });
  afterEach(() => {
    explorer.destroy();
  });

  it('runs a Dex-style search and lists results', () => {
    const result = explorer.search('kind=number value>10');
    assert.equal(result.ok, true);
    assert.deepEqual(
      result.results.map((n) => n.path),
      ['other.level'],
    );
    assert.deepEqual(rowPaths(explorer), ['other.level']);
    assert.match(explorer.el.searchMeta.textContent, /1 results/);
  });

  it('clicking a result reveals it in the tree', () => {
    explorer.search('kind=number value>10');
    explorer.rows
      .get('other.level')
      .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.equal(explorer.getSelected(), 'other.level');
    assert.equal(explorer.searchResults, null, 'back in tree mode');
    assert.ok(rowPaths(explorer).includes('other.level'));
  });

  it('reports query errors in the search meta line', () => {
    const result = explorer.search('bogus=1');
    assert.equal(result.ok, false);
    assert.match(explorer.el.searchMeta.textContent, /unknown field/);
    assert.ok(explorer.el.searchMeta.classList.contains('error'));
  });

  it('copies a valid JS path expression', async () => {
    const copied = [];
    dom.window.navigator.clipboard = {
      writeText: async (text) => {
        copied.push(text);
      },
    };
    explorer.revealPath('game.level');
    await explorer.copyPathExpr('game.level');
    assert.deepEqual(copied, ['window.game.level']);
    assert.match(explorer.el.statusNote.textContent, /Copied/);
  });

  it('reports a blocked clipboard honestly', async () => {
    dom.window.navigator.clipboard = {
      writeText: async () => {
        throw new Error('denied');
      },
    };
    dom.window.document.execCommand = () => false;
    await explorer.copyPathExpr('game.level');
    assert.match(explorer.el.statusNote.textContent, /Clipboard blocked/);
    assert.ok(explorer.el.statusNote.classList.contains('error'));
  });

  it('snapshots a subtree as JSON-safe data', () => {
    const snap = explorer.snapshotSubtree('game');
    assert.equal(snap.ok, true);
    assert.deepEqual(snap.value, { level: 5, name: 'idle' });
    assert.deepEqual(JSON.parse(JSON.stringify(snap.value)), snap.value);
  });

  it('exports JSON via a download when URL.createObjectURL exists', () => {
    let clicked = null;
    dom.window.URL.createObjectURL = () => 'blob:fake';
    dom.window.URL.revokeObjectURL = () => {};
    const originalClick = dom.window.HTMLAnchorElement.prototype.click;
    dom.window.HTMLAnchorElement.prototype.click = function () {
      clicked = this.download;
    };
    try {
      const ok = explorer.exportJson('game');
      assert.equal(ok, true);
      assert.match(clicked, /helper-snapshot-game\.json/);
    } finally {
      dom.window.HTMLAnchorElement.prototype.click = originalClick;
    }
  });

  it('shows watcher change info in the detail pane when wired', () => {
    explorer.setWatcher({
      rows: () => [{ path: 'game.level', previous: 4, count: 3, seq: 1 }],
      aliasesFor: () => ['other.level'],
    });
    explorer.revealPath('game.level');
    assert.equal(explorer.el.fieldEls.previous.textContent, '4');
    assert.equal(explorer.el.fieldEls.changes.textContent, '3');
    assert.equal(explorer.el.fieldEls.aliases.textContent, 'other.level');
  });

  it('shows the reveal button only when a reveal handler is wired', () => {
    explorer.revealPath('game.level');
    assert.equal(explorer.el.revealBtn.style.display, 'none');
    const seen = [];
    explorer.setRevealHandler((path) => seen.push(path));
    assert.equal(explorer.el.revealBtn.style.display, '');
    explorer.el.revealBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(seen, ['game.level']);
  });
});
