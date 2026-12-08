import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  kindOf,
  tagOf,
  safeGet,
  childrenOf,
  childCountOf,
  walkTree,
  parsePath,
  formatPath,
  escapeSegment,
  resolvePath,
  writePath,
  parseQuery,
  matchesQuery,
  searchTree,
  snapshot,
  validateValueInput,
  isEditableKind,
  formatValue,
  kindTag,
  copyExpression,
  descriptorInfo,
  findAliases,
  parseNumberStrict,
} from '../src/tree.js';

describe('kindOf / tagOf', () => {
  it('classifies every primitive kind', () => {
    assert.equal(kindOf(42), 'number');
    assert.equal(kindOf('x'), 'string');
    assert.equal(kindOf(true), 'boolean');
    assert.equal(kindOf(null), 'null');
    assert.equal(kindOf(undefined), 'undefined');
    assert.equal(kindOf(10n), 'bigint');
    assert.equal(kindOf(Symbol('s')), 'symbol');
    assert.equal(
      kindOf(() => {}),
      'function',
    );
    assert.equal(kindOf([]), 'array');
    assert.equal(kindOf({}), 'object');
  });

  it('tags built-ins', () => {
    assert.equal(tagOf(new Date()), 'Date');
    assert.equal(tagOf(new Map()), 'Map');
    assert.equal(tagOf(/x/), 'RegExp');
    assert.equal(tagOf(new Error('e')), 'Error');
    assert.equal(tagOf({}), 'Object');
  });

  it('safeGet never throws', () => {
    const obj = {};
    Object.defineProperty(obj, 'boom', {
      get() {
        throw new Error('nope');
      },
      enumerable: true,
    });
    assert.equal(safeGet(obj, 'boom').ok, false);
    assert.equal(safeGet(obj, 'boom').error.message, 'nope');
    assert.deepEqual(safeGet({ a: 1 }, 'a'), { ok: true, value: 1 });
  });
});

describe('childrenOf', () => {
  it('lists one level of children with kinds and counts', () => {
    const root = { a: 1, b: { c: 2 }, d: [1, 2, 3] };
    const { children, total, truncated } = childrenOf(root);
    assert.equal(total, 3);
    assert.equal(truncated, false);
    assert.deepEqual(
      children.map((c) => [c.name, c.kind]),
      [
        ['a', 'number'],
        ['b', 'object'],
        ['d', 'array'],
      ],
    );
    assert.equal(children[1].childCount, 1);
    assert.equal(children[1].hasChildren, true);
    assert.equal(children[2].childCount, 3);
    assert.equal(children[0].hasChildren, false);
  });

  it('includes non-enumerable keys and symbol keys', () => {
    const root = {};
    Object.defineProperty(root, 'hidden', { value: 1, enumerable: false });
    const sym = Symbol('tag');
    root[sym] = 2;
    const { children } = childrenOf(root);
    const names = children.map((c) => c.name);
    assert.ok(names.includes('hidden'));
    assert.ok(names.includes('Symbol(tag)'));
  });

  it('skips array length', () => {
    const { children } = childrenOf([10, 20]);
    assert.deepEqual(
      children.map((c) => c.name),
      ['0', '1'],
    );
  });

  it('caps children and reports truncation', () => {
    const root = {};
    for (let i = 0; i < 10; i += 1) root[`k${i}`] = i;
    const { children, total, truncated } = childrenOf(root, { maxChildren: 3 });
    assert.equal(children.length, 3);
    assert.equal(total, 10);
    assert.equal(truncated, true);
  });

  it('turns a throwing getter into an error child instead of throwing', () => {
    const root = { ok: 1 };
    Object.defineProperty(root, 'bad', {
      get() {
        throw new Error('getter exploded');
      },
      enumerable: true,
    });
    const { children } = childrenOf(root);
    const bad = children.find((c) => c.name === 'bad');
    assert.equal(bad.kind, 'error');
    assert.equal(bad.error, 'getter exploded');
    assert.equal(children.find((c) => c.name === 'ok').kind, 'number');
  });

  it('returns empty for primitives', () => {
    assert.deepEqual(childrenOf(42), { children: [], total: 0, truncated: false });
    assert.deepEqual(childrenOf(null), { children: [], total: 0, truncated: false });
  });
});

describe('childCountOf', () => {
  it('counts own keys and array length', () => {
    assert.equal(childCountOf({ a: 1, b: 2 }), 2);
    assert.equal(childCountOf([1, 2, 3]), 3);
    assert.equal(childCountOf(5), 0);
    assert.equal(childCountOf(null), 0);
  });
});

describe('walkTree', () => {
  it('walks pre-order with dotted paths', () => {
    const root = { a: { b: 1 }, c: 2 };
    const { nodes, capped, truncated } = walkTree(root);
    assert.deepEqual(
      nodes.map((n) => n.path),
      ['', 'a', 'a.b', 'c'],
    );
    assert.equal(capped, false);
    assert.equal(truncated, false);
    assert.equal(nodes[0].name, 'root');
  });

  it('flags circular references and does not loop', () => {
    const root = { name: 'root' };
    root.self = root;
    const { nodes } = walkTree(root);
    const self = nodes.find((n) => n.path === 'self');
    assert.equal(self.circular, true);
    assert.equal(self.hasChildren, true);
    // No infinite descent: root + name + self (flagged circular, not descended).
    assert.equal(nodes.length, 3);
  });

  it('walks a DAG twice (ancestor-based cycle detection)', () => {
    const shared = { x: 1 };
    const root = { a: shared, b: shared };
    const { nodes } = walkTree(root);
    assert.ok(nodes.some((n) => n.path === 'a.x'));
    assert.ok(nodes.some((n) => n.path === 'b.x'));
    assert.equal(nodes.find((n) => n.path === 'a').circular, false);
    assert.equal(nodes.find((n) => n.path === 'b').circular, false);
  });

  it('respects the depth cap and reports it', () => {
    const root = { a: { b: { c: { d: 1 } } } };
    const { nodes, truncated } = walkTree(root, { maxDepth: 2 });
    assert.ok(nodes.some((n) => n.path === 'a.b'));
    assert.ok(!nodes.some((n) => n.path === 'a.b.c'));
    assert.equal(nodes.find((n) => n.path === 'a.b').depthLimited, true);
    assert.equal(truncated, true);
  });

  it('respects the node cap and reports it', () => {
    const root = {};
    for (let i = 0; i < 50; i += 1) root[`k${i}`] = i;
    const { nodes, capped } = walkTree(root, { maxNodes: 10 });
    assert.equal(nodes.length, 10);
    assert.equal(capped, true);
  });

  it('escapes dotted keys in paths', () => {
    const root = { 'a.b': { c: 1 } };
    const { nodes } = walkTree(root);
    assert.ok(nodes.some((n) => n.path === 'a\\.b.c'));
  });
});

describe('paths', () => {
  it('round-trips segments through format/parse', () => {
    const segments = ['game', 'a.b', 'back\\slash', '0', ''];
    assert.deepEqual(parsePath(formatPath(segments)), segments);
  });

  it('parses the empty path as the root', () => {
    assert.deepEqual(parsePath(''), []);
    assert.equal(formatPath([]), '');
  });

  it('escapeSegment escapes dots and backslashes', () => {
    assert.equal(escapeSegment('a.b'), 'a\\.b');
    assert.equal(escapeSegment('a\\b'), 'a\\\\b');
    assert.equal(escapeSegment('plain'), 'plain');
  });

  it('parsePath rejects non-strings', () => {
    assert.throws(() => parsePath(42), TypeError);
  });
});

describe('resolvePath', () => {
  it('resolves a nested path to parent/key/value', () => {
    const root = { game: { level: 3 } };
    const r = resolvePath(root, 'game.level');
    assert.equal(r.ok, true);
    assert.equal(r.parent, root.game);
    assert.equal(r.key, 'level');
    assert.equal(r.value, 3);
  });

  it('resolves the empty path to the root', () => {
    const root = { a: 1 };
    const r = resolvePath(root, '');
    assert.equal(r.ok, true);
    assert.equal(r.parent, null);
    assert.equal(r.value, root);
  });

  it('fails honestly for missing segments', () => {
    const root = { a: { b: 1 } };
    assert.equal(resolvePath(root, 'a.missing').ok, false);
    assert.match(resolvePath(root, 'a.missing').reason, /does not exist/);
    assert.equal(resolvePath(root, 'missing.deep').ok, false);
  });

  it('fails when descending into a primitive', () => {
    const root = { a: 5 };
    const r = resolvePath(root, 'a.b');
    assert.equal(r.ok, false);
    assert.match(r.reason, /cannot read "b" of a number/);
  });

  it('distinguishes an explicit undefined from a missing key', () => {
    const root = { a: undefined };
    const r = resolvePath(root, 'a');
    assert.equal(r.ok, true);
    assert.equal(r.value, undefined);
  });

  it('reports a throwing getter', () => {
    const root = {};
    Object.defineProperty(root, 'boom', {
      get() {
        throw new Error('kaboom');
      },
      enumerable: true,
    });
    const r = resolvePath(root, 'boom');
    assert.equal(r.ok, false);
    assert.match(r.reason, /threw: kaboom/);
  });
});

describe('writePath', () => {
  it('writes and verifies', () => {
    const root = { a: { b: 1 } };
    const r = writePath(root, 'a.b', 2);
    assert.equal(r.ok, true);
    assert.equal(root.a.b, 2);
  });

  it('refuses to replace the root', () => {
    const r = writePath({ a: 1 }, '', 5);
    assert.equal(r.ok, false);
    assert.match(r.reason, /root/);
  });

  it('refuses non-writable properties', () => {
    const root = {};
    Object.defineProperty(root, 'locked', { value: 1, writable: false });
    const r = writePath(root, 'locked', 2);
    assert.equal(r.ok, false);
    assert.match(r.reason, /not writable/);
    assert.equal(root.locked, 1);
  });

  it('fails when the assignment does not take effect', () => {
    const root = {};
    Object.defineProperty(root, 'stubborn', {
      get: () => 1,
      set: () => {},
      enumerable: true,
      configurable: true,
    });
    const r = writePath(root, 'stubborn', 2);
    assert.equal(r.ok, false);
    assert.match(r.reason, /did not take effect/);
  });

  it('re-resolves: an edit lands on the live object after the page replaces it', () => {
    const root = { game: { level: 1 } };
    const staleParent = root.game;
    root.game = { level: 9 }; // SPA/game loop replaces the object
    const r = writePath(root, 'game.level', 42);
    assert.equal(r.ok, true);
    assert.equal(root.game.level, 42);
    assert.equal(staleParent.level, 1, 'the stale object must not absorb the edit');
  });

  it('fails for missing paths', () => {
    assert.equal(writePath({ a: 1 }, 'a.b.c', 2).ok, false);
  });
});

describe('parseQuery / matchesQuery', () => {
  const node = (overrides) => ({
    path: 'game.upgrades.bakery.level',
    name: 'level',
    kind: 'number',
    value: 150,
    ...overrides,
  });

  it('parses bare words', () => {
    const q = parseQuery('level');
    assert.equal(q.ok, true);
    assert.deepEqual(q.terms, [{ field: null, op: 'contains', value: 'level', numeric: null }]);
  });

  it('parses field operators', () => {
    const q = parseQuery('name~="bakery" kind=number value>100');
    assert.equal(q.ok, true);
    assert.equal(q.terms.length, 3);
    assert.equal(q.terms[0].field, 'name');
    assert.equal(q.terms[0].op, '~=');
    assert.equal(q.terms[0].value, 'bakery');
    assert.equal(q.terms[1].field, 'kind');
    assert.equal(q.terms[2].field, 'value');
    assert.equal(q.terms[2].op, '>');
    assert.equal(q.terms[2].numeric, 100);
  });

  it('accepts type as an alias for kind', () => {
    const q = parseQuery('type=string');
    assert.equal(q.terms[0].field, 'kind');
  });

  it('rejects unterminated quotes and unknown fields', () => {
    assert.equal(parseQuery('name~="oops').ok, false);
    const bad = parseQuery('bogus=1');
    assert.equal(bad.ok, false);
    assert.match(bad.reason, /unknown field/);
  });

  it('matches bare words against name or string value', () => {
    const terms = parseQuery('level').terms;
    assert.equal(matchesQuery(node(), terms), true);
    assert.equal(matchesQuery(node({ name: 'other' }), terms), false);
    const strNode = node({ name: 'title', kind: 'string', value: 'level up!' });
    assert.equal(matchesQuery(strNode, terms), true);
  });

  it('matches name operators', () => {
    assert.equal(matchesQuery(node(), parseQuery('name="level"').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('name^="lev"').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('name$="vel"').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('name*="eve"').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('name!="level"').terms), false);
    assert.equal(matchesQuery(node(), parseQuery('name="LEVEL"').terms), true, 'case-insensitive');
  });

  it('matches kind equality', () => {
    assert.equal(matchesQuery(node(), parseQuery('kind=number').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('kind=string').terms), false);
    assert.equal(matchesQuery(node(), parseQuery('kind!=string').terms), true);
  });

  it('matches numeric value comparisons', () => {
    assert.equal(matchesQuery(node(), parseQuery('value>100').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('value>=150').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('value<100').terms), false);
    assert.equal(matchesQuery(node(), parseQuery('value<=150').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('value=150').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('value!=150').terms), false);
    assert.equal(
      matchesQuery(node(), parseQuery('value>abc').terms),
      false,
      'non-numeric RHS never matches',
    );
  });

  it('matches string value operators and rejects ordering on strings', () => {
    const s = node({ name: 'title', kind: 'string', value: 'Bakery' });
    assert.equal(matchesQuery(s, parseQuery('value~="bake"').terms), true);
    assert.equal(matchesQuery(s, parseQuery('value="bakery"').terms), true);
    assert.equal(matchesQuery(s, parseQuery('value>1').terms), false);
  });

  it('matches boolean/null/undefined values', () => {
    assert.equal(
      matchesQuery(node({ kind: 'boolean', value: true }), parseQuery('value=true').terms),
      true,
    );
    assert.equal(
      matchesQuery(node({ kind: 'boolean', value: true }), parseQuery('value=false').terms),
      false,
    );
    assert.equal(
      matchesQuery(node({ kind: 'null', value: null }), parseQuery('value=null').terms),
      true,
    );
    assert.equal(
      matchesQuery(
        node({ kind: 'undefined', value: undefined }),
        parseQuery('value=undefined').terms,
      ),
      true,
    );
  });

  it('ANDs multiple terms', () => {
    const q = parseQuery('kind=number value>100 name="level"');
    assert.equal(matchesQuery(node(), q.terms), true);
    assert.equal(matchesQuery(node({ value: 50 }), q.terms), false);
  });

  it('matches path terms', () => {
    assert.equal(matchesQuery(node(), parseQuery('path~="bakery"').terms), true);
    assert.equal(matchesQuery(node(), parseQuery('path="game.upgrades.bakery.level"').terms), true);
  });
});

describe('searchTree', () => {
  it('finds matching nodes with paths', () => {
    const root = { game: { level: 5, name: 'idle' }, other: { level: 99 } };
    const r = searchTree(root, 'kind=number value>10');
    assert.equal(r.ok, true);
    assert.deepEqual(
      r.results.map((n) => n.path),
      ['other.level'],
    );
    assert.ok(r.scanned > 0);
  });

  it('reports query errors', () => {
    const r = searchTree({}, 'bogus=1');
    assert.equal(r.ok, false);
    assert.match(r.reason, /unknown field/);
  });

  it('reports capped scans honestly', () => {
    const root = {};
    for (let i = 0; i < 100; i += 1) root[`k${i}`] = i;
    const r = searchTree(root, 'kind=number', { maxNodes: 5 });
    assert.equal(r.ok, true);
    assert.equal(r.capped, true);
    assert.equal(r.scanned, 5);
  });
});

describe('snapshot', () => {
  it('serializes plain structures', () => {
    assert.deepEqual(snapshot({ a: 1, b: [true, 'x'] }), { a: 1, b: [true, 'x'] });
  });

  it('marks cycles instead of looping', () => {
    const root = { a: 1 };
    root.self = root;
    const snap = snapshot(root);
    assert.equal(snap.self, '[Circular]');
    assert.equal(snap.a, 1);
  });

  it('marks functions, symbols, bigints and undefined', () => {
    const snap = snapshot({
      fn: function named() {},
      sym: Symbol('s'),
      big: 42n,
      und: undefined,
    });
    assert.equal(snap.fn, '[Function named]');
    assert.equal(snap.sym, '[Symbol(s)]');
    assert.equal(snap.big, '42n');
    assert.equal(snap.und, '[undefined]');
  });

  it('handles Date, RegExp, Map and Set', () => {
    const snap = snapshot({
      d: new Date('2020-01-02T03:04:05.000Z'),
      re: /ab+c/gi,
      m: new Map([['k', 1]]),
      s: new Set([1, 2]),
    });
    assert.equal(snap.d, '2020-01-02T03:04:05.000Z');
    assert.equal(snap.re, '/ab+c/gi');
    assert.deepEqual(snap.m, [['k', 1]]);
    assert.deepEqual(snap.s, [1, 2]);
  });

  it('respects the depth cap', () => {
    const snap = snapshot({ a: { b: { c: { d: 1 } } } }, { maxDepth: 2 });
    assert.equal(snap.a.b, '[Max depth]');
  });

  it('always produces JSON-safe output', () => {
    const root = { fn: () => {}, big: 1n, und: undefined, sym: Symbol('x') };
    root.loop = root;
    const snap = snapshot(root);
    assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap);
  });
});

describe('validateValueInput', () => {
  it('accepts strict numbers and rejects guesses', () => {
    assert.deepEqual(validateValueInput('42', 'number'), { ok: true, value: 42 });
    assert.deepEqual(validateValueInput('-1.5e3', 'number'), { ok: true, value: -1500 });
    assert.deepEqual(validateValueInput('0', 'number'), { ok: true, value: 0 });
    for (const bad of ['007', '1.', '.5', '0x10', 'Infinity', 'NaN', '', '1e999', ' 1', '1 ']) {
      assert.equal(
        validateValueInput(bad, 'number').ok,
        false,
        `expected ${JSON.stringify(bad)} to fail`,
      );
    }
  });

  it('accepts only true/false for booleans', () => {
    assert.deepEqual(validateValueInput('true', 'boolean'), { ok: true, value: true });
    assert.deepEqual(validateValueInput('false', 'boolean'), { ok: true, value: false });
    for (const bad of ['no', 'yes', '1', '0', 'True', '']) {
      assert.equal(
        validateValueInput(bad, 'boolean').ok,
        false,
        `expected ${JSON.stringify(bad)} to fail`,
      );
    }
  });

  it('accepts any string for strings', () => {
    assert.deepEqual(validateValueInput('', 'string'), { ok: true, value: '' });
    assert.deepEqual(validateValueInput('007', 'string'), { ok: true, value: '007' });
  });

  it('accepts null/undefined/bigint literals', () => {
    assert.deepEqual(validateValueInput('null', 'null'), { ok: true, value: null });
    assert.deepEqual(validateValueInput('undefined', 'undefined'), { ok: true, value: undefined });
    assert.deepEqual(validateValueInput('42n', 'bigint'), { ok: true, value: 42n });
    assert.equal(validateValueInput('42', 'bigint').ok, false);
  });

  it('refuses non-editable kinds', () => {
    assert.equal(validateValueInput('{}', 'object').ok, false);
    assert.equal(validateValueInput('[]', 'array').ok, false);
    assert.equal(validateValueInput('x', 'function').ok, false);
  });

  it('isEditableKind agrees', () => {
    assert.equal(isEditableKind('number'), true);
    assert.equal(isEditableKind('object'), false);
  });

  it('parseNumberStrict shares the grammar', () => {
    assert.equal(parseNumberStrict('007'), null);
    assert.equal(parseNumberStrict('10'), 10);
    assert.equal(parseNumberStrict('abc'), null);
  });
});

describe('display helpers', () => {
  it('formatValue renders each kind', () => {
    assert.equal(formatValue('hi'), '"hi"');
    assert.equal(formatValue(42), '42');
    assert.equal(formatValue(true), 'true');
    assert.equal(formatValue(null), 'null');
    assert.equal(formatValue(undefined), 'undefined');
    assert.equal(formatValue(10n), '10n');
    assert.equal(formatValue([1, 2]), '[2 items]');
    assert.equal(formatValue([1]), '[1 item]');
    assert.equal(formatValue({ a: 1 }), '{1 key}');
    assert.equal(formatValue({ a: 1, b: 2 }), '{2 keys}');
    assert.equal(
      formatValue(function foo() {}),
      '[Function foo]',
    );
    assert.equal(formatValue(new Map([[1, 2]])), '[Map 1]');
  });

  it('formatValue truncates long strings', () => {
    const long = 'x'.repeat(200);
    const out = formatValue(long);
    assert.ok(out.length < 90);
    assert.ok(out.endsWith('…"'));
  });

  it('kindTag maps every kind', () => {
    assert.equal(kindTag('number'), 'num');
    assert.equal(kindTag('string'), 'str');
    assert.equal(kindTag('boolean'), 'bool');
    assert.equal(kindTag('array'), 'arr');
    assert.equal(kindTag('object'), 'obj');
    assert.equal(kindTag('function'), 'fn');
    assert.equal(kindTag('error'), 'err');
  });

  it('copyExpression builds valid JS with bracket notation when needed', () => {
    assert.equal(copyExpression('window', 'game.level'), 'window.game.level');
    assert.equal(copyExpression('window', 'a\\.b.c'), 'window["a.b"].c');
    assert.equal(copyExpression('window', ''), 'window');
    assert.equal(copyExpression('window', 'items.0'), 'window.items["0"]');
  });

  it('descriptorInfo reports flags', () => {
    const root = {};
    Object.defineProperty(root, 'ro', {
      value: 1,
      writable: false,
      enumerable: true,
      configurable: false,
    });
    const info = descriptorInfo(root, 'ro');
    assert.deepEqual(info, {
      writable: false,
      enumerable: true,
      configurable: false,
      hasGetter: false,
      hasSetter: false,
    });
    assert.equal(descriptorInfo(root, 'missing'), null);
    assert.equal(descriptorInfo(42, 'x'), null);
  });
});

describe('findAliases', () => {
  it('finds other paths to the same object', () => {
    const shared = { x: 1 };
    const root = { a: shared, deep: { b: shared } };
    const aliases = findAliases(root, shared);
    assert.deepEqual(aliases.sort(), ['a', 'deep.b']);
  });

  it('returns [] for primitives', () => {
    assert.deepEqual(findAliases({ a: 1 }, 1), []);
  });
});
