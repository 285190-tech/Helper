import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createExplorer } from '../src/index.js';
import { connectInjection } from '../src/integration/injection.js';

function setup() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://example.test',
  });
  const graph = { game: { upgrades: { bakery: { level: 4 } } } };
  const explorer = createExplorer({ window: dom.window, root: graph, autoRefresh: false });
  explorer.mount();
  return { dom, graph, explorer };
}

describe('injection adapter', () => {
  it('degrades gracefully if injection is absent', () => {
    const { dom, explorer } = setup();
    const adapter = connectInjection(explorer, dom.window);
    assert.equal(adapter.connected, false);
    assert.equal(adapter.selectInExplorer('game.upgrades.bakery.level').ok, false);
    assert.equal(explorer.watcher, null);
    explorer.destroy();
    dom.window.close();
  });

  it('reuses the existing panel and watcher, and forwards explorer selection', () => {
    const { dom, explorer } = setup();
    const calls = [];
    const watcher = { write: () => ({ ok: true, value: 8 }), aliasesFor: () => [] };
    const watcherRoot = dom.window.document.createElement('div');
    const injectionPanel = {
      root: watcherRoot,
      watcher,
      select: (path, options) => calls.push({ path, options }),
    };
    dom.window.__injection__ = injectionPanel;
    const adapter = connectInjection(explorer, dom.window);
    assert.equal(adapter.connected, true);
    assert.equal(explorer.watcher, watcher);
    explorer.revealPath('game.upgrades.bakery.level');
    assert.deepEqual(calls.at(-1), {
      path: 'game.upgrades.bakery.level',
      options: { scrollIntoView: true },
    });
    assert.equal(dom.window.__injection__, injectionPanel, 'no second watcher was mounted');
    adapter.disconnect();
    assert.equal(explorer.watcher, null);
    explorer.destroy();
    dom.window.close();
  });

  it('supports reverse selection through the explicit bridge and watcher DOM rows', () => {
    const { dom, explorer } = setup();
    const watcherRoot = dom.window.document.createElement('div');
    const row = dom.window.document.createElement('button');
    row.dataset.path = 'game.upgrades.bakery.level';
    watcherRoot.append(row);
    dom.window.__injection__ = {
      root: watcherRoot,
      watcher: { aliasesFor: () => [] },
      select() {},
    };
    const adapter = connectInjection(explorer, dom.window);
    assert.equal(adapter.selectInExplorer('game.upgrades.bakery.level').ok, true);
    assert.equal(explorer.getSelected(), 'game.upgrades.bakery.level');
    explorer.select('');
    row.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.equal(explorer.getSelected(), 'game.upgrades.bakery.level');
    adapter.disconnect();
    explorer.destroy();
    dom.window.close();
  });

  it('routes writes through watcher.write only', () => {
    const { dom, graph, explorer } = setup();
    const writes = [];
    dom.window.__injection__ = {
      root: dom.window.document.createElement('div'),
      watcher: {
        write(path, value) {
          writes.push([path, value]);
          graph.game.upgrades.bakery.level = value;
          return { ok: true, value };
        },
      },
      select() {},
    };
    const adapter = connectInjection(explorer, dom.window);
    explorer.revealPath('game.upgrades.bakery.level');
    explorer.el.editInput.value = '12';
    explorer.applyEdit();
    assert.deepEqual(writes, [['game.upgrades.bakery.level', 12]]);
    assert.equal(graph.game.upgrades.bakery.level, 12);
    adapter.disconnect();
    explorer.destroy();
    dom.window.close();
  });
});
