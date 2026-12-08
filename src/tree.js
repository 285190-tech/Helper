/**
 * tree.js — pure traversal / search / filter logic for the Helper explorer.
 *
 * DOM-free and side-effect-free: every function here operates on plain
 * JavaScript values and returns plain data. The panel (panel.js) is the only
 * module that touches the DOM; everything testable lives here.
 *
 * Design rules (matched to the `injection` watcher):
 * - Explore by traversal, never by instrumentation (no Proxy interception).
 * - Re-resolve paths against the live tree on every call; never retain a
 *   `parent` reference between calls.
 * - Bound everything: children per node, nodes per walk, depth per walk.
 * - Report honestly: capped scans, truncated children, throwing getters and
 *   failed writes are surfaced as data, never swallowed.
 */

export const DEFAULT_MAX_CHILDREN = 1000;
export const DEFAULT_MAX_NODES = 5000;
export const DEFAULT_MAX_DEPTH = 8;
export const DEFAULT_MAX_RESULTS = 500;

/** Kinds whose values can be edited through validateValueInput + writePath. */
export const EDITABLE_KINDS = Object.freeze([
  'number',
  'string',
  'boolean',
  'null',
  'undefined',
  'bigint',
]);

/** True for values that can carry properties (objects, arrays, functions). */
export function isObjectLike(value) {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

/**
 * Classify a value into a stable kind string.
 * Cross-realm safe: uses typeof + Array.isArray, never instanceof.
 */
export function kindOf(value) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'number') return 'number';
  if (t === 'string') return 'string';
  if (t === 'boolean') return 'boolean';
  if (t === 'undefined') return 'undefined';
  if (t === 'bigint') return 'bigint';
  if (t === 'symbol') return 'symbol';
  if (t === 'function') return 'function';
  if (Array.isArray(value)) return 'array';
  return 'object';
}

/** Internal [[Class]]-style tag: 'Object', 'Date', 'Map', 'Window', ... */
export function tagOf(value) {
  try {
    return Object.prototype.toString.call(value).slice(8, -1);
  } catch {
    return 'Object';
  }
}

/** Read a property without ever throwing. */
export function safeGet(obj, key) {
  try {
    return { ok: true, value: obj[key] };
  } catch (error) {
    return { ok: false, error };
  }
}

function errorMessage(error) {
  return error && typeof error.message === 'string' ? error.message : String(error);
}

/** Number of own string keys (excluding array `length`). Best effort. */
export function childCountOf(value) {
  if (!isObjectLike(value)) return 0;
  try {
    if (Array.isArray(value)) return value.length;
    return Object.getOwnPropertyNames(value).length;
  } catch {
    return 0;
  }
}

/**
 * List the direct children of a value (one level only — lazy expansion).
 *
 * Includes non-enumerable own string keys (a debugger that hides them is
 * useless) and own symbol keys. Array `length` is skipped as noise.
 * A child whose getter throws becomes a `{ kind: 'error' }` child carrying
 * the error message, so one hostile property cannot break the whole tree.
 *
 * @returns {{ children: Array, total: number, truncated: boolean, error?: string }}
 *   child: { key, name, kind, value, childCount, hasChildren, error? }
 */
export function childrenOf(value, options = {}) {
  const maxChildren = options.maxChildren ?? DEFAULT_MAX_CHILDREN;
  const includeSymbols = options.includeSymbols ?? true;
  if (!isObjectLike(value)) {
    return { children: [], total: 0, truncated: false };
  }
  let names;
  try {
    names = Object.getOwnPropertyNames(value);
  } catch (error) {
    return { children: [], total: 0, truncated: false, error: errorMessage(error) };
  }
  if (Array.isArray(value)) {
    names = names.filter((name) => name !== 'length');
  }
  let symbols = [];
  if (includeSymbols) {
    try {
      symbols = Object.getOwnPropertySymbols(value);
    } catch {
      symbols = [];
    }
  }
  const total = names.length + symbols.length;
  const truncated = total > maxChildren;
  const keys = truncated ? [...names, ...symbols].slice(0, maxChildren) : [...names, ...symbols];
  const children = keys.map((key) => {
    const name =
      typeof key === 'symbol' ? (key.description ? `Symbol(${key.description})` : 'Symbol()') : key;
    const got = safeGet(value, key);
    if (!got.ok) {
      return {
        key,
        name,
        kind: 'error',
        value: undefined,
        childCount: 0,
        hasChildren: false,
        error: errorMessage(got.error),
      };
    }
    const childValue = got.value;
    const count = childCountOf(childValue);
    return {
      key,
      name,
      kind: kindOf(childValue),
      value: childValue,
      childCount: count,
      hasChildren: count > 0,
    };
  });
  return { children, total, truncated };
}

/**
 * Bounded pre-order walk of a whole subtree (used by search, snapshot and
 * alias finding — NOT by the lazy tree view, which uses childrenOf).
 *
 * Cycle detection is ancestor-based: the same object reachable twice via
 * different branches (a DAG) is walked twice, but an object that contains
 * itself is flagged `circular` and not descended into again.
 *
 * @returns {{ nodes: Array, scanned: number, capped: boolean, truncated: boolean }}
 *   node: { path, name, kind, value, depth, childCount, hasChildren,
 *           truncated, circular, depthLimited }
 */
export function walkTree(root, options = {}) {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
  const maxChildren = options.maxChildren ?? DEFAULT_MAX_CHILDREN;
  const rootName = options.rootName ?? 'root';
  const nodes = [];
  let capped = false;
  let truncated = false;
  const ancestors = new Set();

  function visit(value, path, name, depth) {
    if (capped) return;
    const kind = kindOf(value);
    const circular = isObjectLike(value) && ancestors.has(value);
    const listed = childrenOf(value, { maxChildren });
    if (listed.truncated) truncated = true;
    const node = {
      path,
      name,
      kind,
      value,
      depth,
      childCount: listed.total,
      hasChildren: listed.total > 0,
      truncated: listed.truncated,
      circular,
      depthLimited: false,
    };
    nodes.push(node);
    if (nodes.length >= maxNodes) {
      capped = true;
      return;
    }
    if (circular || listed.total === 0) return;
    if (depth >= maxDepth) {
      node.depthLimited = true;
      truncated = true;
      return;
    }
    ancestors.add(value);
    for (const child of listed.children) {
      const childPath =
        path === '' ? formatPath([child.name]) : `${path}.${formatPath([child.name])}`;
      visit(child.value, childPath, child.name, depth + 1);
      if (capped) break;
    }
    ancestors.delete(value);
  }

  visit(root, '', rootName, 0);
  return { nodes, scanned: nodes.length, capped, truncated };
}

/* ------------------------------------------------------------------ paths */

/**
 * Parse a dotted path into segments. `.` separates segments; `\` escapes the
 * next character (so `a\.b` is one segment `a.b`, `a\\b` is `a\b`).
 * The empty path parses to `[]` (the root itself).
 */
export function parsePath(path) {
  if (typeof path !== 'string') {
    throw new TypeError(`parsePath expects a string, got ${typeof path}`);
  }
  if (path === '') return [];
  const segments = [];
  let current = '';
  for (let i = 0; i < path.length; i += 1) {
    const ch = path[i];
    if (ch === '\\' && i + 1 < path.length) {
      current += path[i + 1];
      i += 1;
    } else if (ch === '.') {
      segments.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  segments.push(current);
  return segments;
}

/** Escape one path segment for use inside a dotted path. */
export function escapeSegment(segment) {
  return String(segment).replace(/\\/g, '\\\\').replace(/\./g, '\\.');
}

/** Join segments into a dotted path (inverse of parsePath). */
export function formatPath(segments) {
  return segments.map(escapeSegment).join('.');
}

/**
 * Re-resolve a dotted path against the live tree.
 * Never caches `parent`: the caller gets it fresh on every call, so a page
 * that replaces objects (SPAs, game loops) cannot silently absorb a write.
 *
 * @returns {{ ok: true, parent, key, value } | { ok: false, reason }}
 */
export function resolvePath(root, path) {
  const segments = parsePath(path);
  if (segments.length === 0) {
    return { ok: true, parent: null, key: null, value: root };
  }
  let current = root;
  let parent = null;
  let key = null;
  for (const segment of segments) {
    if (current === null || current === undefined) {
      return {
        ok: false,
        reason: `"${path}" does not exist (hit ${current === null ? 'null' : 'undefined'} before "${segment}")`,
      };
    }
    if (!isObjectLike(current)) {
      return {
        ok: false,
        reason: `cannot read "${segment}" of a ${kindOf(current)}`,
      };
    }
    if (!(segment in current)) {
      return { ok: false, reason: `"${path}" does not exist ("${segment}" is not a property)` };
    }
    const got = safeGet(current, segment);
    if (!got.ok) {
      return { ok: false, reason: `reading "${segment}" threw: ${errorMessage(got.error)}` };
    }
    parent = current;
    key = segment;
    current = got.value;
  }
  return { ok: true, parent, key, value: current };
}

/**
 * Write a value at a dotted path, re-resolving first and verifying the
 * assignment took effect. This is the standalone fallback used when the
 * `injection` watcher is absent; when it is present, writes go through
 * `watcher.write()` instead (see src/integration/injection.js).
 *
 * @returns {{ ok: true, value } | { ok: false, reason }}
 */
export function writePath(root, path, value) {
  const resolved = resolvePath(root, path);
  if (!resolved.ok) return resolved;
  if (resolved.parent === null) {
    return { ok: false, reason: 'cannot replace the root object itself' };
  }
  let descriptor = null;
  try {
    descriptor = Object.getOwnPropertyDescriptor(resolved.parent, resolved.key);
  } catch {
    descriptor = null;
  }
  if (descriptor && descriptor.writable === false && typeof descriptor.set !== 'function') {
    return { ok: false, reason: `"${path}" is not writable` };
  }
  try {
    resolved.parent[resolved.key] = value;
  } catch (error) {
    return { ok: false, reason: `assignment threw: ${errorMessage(error)}` };
  }
  const after = safeGet(resolved.parent, resolved.key);
  if (!after.ok) {
    return { ok: false, reason: `reading back "${path}" threw: ${errorMessage(after.error)}` };
  }
  if (!Object.is(after.value, value)) {
    return { ok: false, reason: 'assignment did not take effect' };
  }
  return { ok: true, value: after.value };
}

/* ----------------------------------------------------------------- search */

const QUERY_FIELDS = new Set(['name', 'kind', 'type', 'value', 'path']);
const QUERY_OPS = ['>=', '<=', '!=', '~=', '^=', '$=', '*=', '=', '>', '<'];

/**
 * Split a query into whitespace-separated tokens, respecting double quotes
 * (quotes stay in the token; they are stripped when the value is read).
 */
function tokenizeQuery(query) {
  const tokens = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < query.length; i += 1) {
    const ch = query[i];
    if (ch === '"' && (i === 0 || query[i - 1] !== '\\')) {
      inQuotes = !inQuotes;
      current += ch;
    } else if (!inQuotes && /\s/.test(ch)) {
      if (current !== '') {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (inQuotes) return { ok: false, reason: 'unterminated quote in query' };
  if (current !== '') tokens.push(current);
  return { ok: true, tokens };
}

function stripQuotes(text) {
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    return text.slice(1, -1).replace(/\\"/g, '"');
  }
  return text;
}

/** Strict number grammar shared by query parsing and edit validation. */
const NUMBER_GRAMMAR = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

export function parseNumberStrict(text) {
  if (typeof text !== 'string' || !NUMBER_GRAMMAR.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/**
 * Parse a Dex-style filter query into terms.
 *
 * Grammar (terms are whitespace-separated and ANDed):
 *   bare-word                 name contains it, or a string value contains it
 *   name="foo"  name~="foo"   exact / contains (also ^=, $=, *=, !=)
 *   path~="a.b"               same operators on the full dotted path
 *   kind=number  type=number  kind equality (also !=)
 *   value>100  value>=100     numeric comparisons (also <, <=, =, !=)
 *   value~="foo"              string contains (also =, !=, ^=, $=, *=)
 *
 * String matching is case-insensitive. `>`/`<` only match numeric values.
 *
 * @returns {{ ok: true, terms: Array } | { ok: false, reason }}
 */
export function parseQuery(query) {
  if (typeof query !== 'string') {
    return { ok: false, reason: 'query must be a string' };
  }
  const tokenized = tokenizeQuery(query);
  if (!tokenized.ok) return tokenized;
  const terms = [];
  for (const token of tokenized.tokens) {
    let field = null;
    let op = null;
    let rawValue = token;
    for (const candidate of QUERY_OPS) {
      const idx = token.indexOf(candidate);
      if (idx > 0) {
        field = token.slice(0, idx).toLowerCase();
        op = candidate;
        rawValue = token.slice(idx + candidate.length);
        break;
      }
    }
    if (field !== null) {
      if (!QUERY_FIELDS.has(field)) {
        return {
          ok: false,
          reason: `unknown field "${field}" (expected name, kind, value or path)`,
        };
      }
      if (rawValue === '') {
        return { ok: false, reason: `missing value after "${field}${op}"` };
      }
      terms.push({
        field: field === 'type' ? 'kind' : field,
        op,
        value: stripQuotes(rawValue),
        numeric: parseNumberStrict(stripQuotes(rawValue)),
      });
    } else {
      terms.push({ field: null, op: 'contains', value: stripQuotes(token), numeric: null });
    }
  }
  return { ok: true, terms };
}

function stringOpMatch(actual, op, expected) {
  const a = actual.toLowerCase();
  const e = expected.toLowerCase();
  switch (op) {
    case '=':
      return a === e;
    case '!=':
      return a !== e;
    case '~=':
    case '*=':
    case 'contains':
      return a.includes(e);
    case '^=':
      return a.startsWith(e);
    case '$=':
      return a.endsWith(e);
    default:
      return false;
  }
}

function matchValueTerm(value, kind, term) {
  const { op, value: expected, numeric } = term;
  if (kind === 'number' || kind === 'bigint') {
    const num = typeof value === 'bigint' ? Number(value) : value;
    if (op === '=' || op === '!=' || op === '>' || op === '>=' || op === '<' || op === '<=') {
      if (numeric === null) return false;
      switch (op) {
        case '=':
          return num === numeric;
        case '!=':
          return num !== numeric;
        case '>':
          return num > numeric;
        case '>=':
          return num >= numeric;
        case '<':
          return num < numeric;
        case '<=':
          return num <= numeric;
        default:
          return false;
      }
    }
    return stringOpMatch(String(value), op, expected);
  }
  if (kind === 'string') {
    if (op === '>' || op === '>=' || op === '<' || op === '<=') return false;
    return stringOpMatch(value, op, expected);
  }
  if (kind === 'boolean') {
    if (op === '=') return expected.toLowerCase() === String(value);
    if (op === '!=') return expected.toLowerCase() !== String(value);
    return false;
  }
  if (kind === 'null') {
    if (op === '=') return expected.toLowerCase() === 'null';
    if (op === '!=') return expected.toLowerCase() !== 'null';
    return false;
  }
  if (kind === 'undefined') {
    if (op === '=') return expected.toLowerCase() === 'undefined';
    if (op === '!=') return expected.toLowerCase() !== 'undefined';
    return false;
  }
  // Objects, arrays, functions, symbols, errors: value terms do not match,
  // except != which is trivially true.
  return op === '!=';
}

/** True when a walk node satisfies every term of a parsed query. */
export function matchesQuery(node, terms) {
  for (const term of terms) {
    if (term.field === null) {
      const byName = node.name.toLowerCase().includes(term.value.toLowerCase());
      const byValue =
        node.kind === 'string' &&
        typeof node.value === 'string' &&
        node.value.toLowerCase().includes(term.value.toLowerCase());
      if (!byName && !byValue) return false;
    } else if (term.field === 'name') {
      if (!stringOpMatch(node.name, term.op, term.value)) return false;
    } else if (term.field === 'path') {
      if (!stringOpMatch(node.path, term.op, term.value)) return false;
    } else if (term.field === 'kind') {
      if (term.op === '=') {
        if (node.kind !== term.value.toLowerCase()) return false;
      } else if (term.op === '!=') {
        if (node.kind === term.value.toLowerCase()) return false;
      } else {
        return false;
      }
    } else if (term.field === 'value') {
      if (!matchValueTerm(node.value, node.kind, term)) return false;
    }
  }
  return true;
}

/**
 * Search a subtree for nodes matching a Dex-style query.
 * The walk is bounded; `capped`/`truncated` report honestly when the scan
 * did not cover the whole tree.
 *
 * @returns {{ ok: true, results, scanned, capped, truncated, resultsTruncated }
 *         | { ok: false, reason }}
 */
export function searchTree(root, query, options = {}) {
  const parsed = parseQuery(query);
  if (!parsed.ok) return parsed;
  const maxResults = options.maxResults ?? DEFAULT_MAX_RESULTS;
  const walk = walkTree(root, {
    maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH,
    maxNodes: options.maxNodes ?? DEFAULT_MAX_NODES,
    maxChildren: options.maxChildren ?? DEFAULT_MAX_CHILDREN,
    rootName: options.rootName ?? 'root',
  });
  const results = [];
  let resultsTruncated = false;
  for (const node of walk.nodes) {
    if (node.path === '') continue; // the root itself is never a hit
    if (matchesQuery(node, parsed.terms)) {
      if (results.length >= maxResults) {
        resultsTruncated = true;
        break;
      }
      results.push(node);
    }
  }
  return {
    ok: true,
    results,
    scanned: walk.scanned,
    capped: walk.capped,
    truncated: walk.truncated || resultsTruncated,
    resultsTruncated,
  };
}

/* -------------------------------------------------------------- snapshot */

const SNAPSHOT_UNDEFINED = '[undefined]';
const SNAPSHOT_CIRCULAR = '[Circular]';
const SNAPSHOT_DEPTH = '[Max depth]';
const SNAPSHOT_TRUNCATED = '[Truncated]';

/**
 * Serialize a subtree into a JSON-safe structure (the Dex serializer
 * analogue). Functions, symbols, bigints, undefined, cycles, depth and node
 * caps all become documented string markers, so the result always survives
 * `JSON.stringify` unchanged.
 */
export function snapshot(value, options = {}) {
  const maxDepth = options.maxDepth ?? 10;
  const maxNodes = options.maxNodes ?? 2000;
  let count = 0;
  const ancestors = new Set();

  function snap(v, depth) {
    count += 1;
    if (count > maxNodes) return SNAPSHOT_TRUNCATED;
    if (v === null) return null;
    const t = typeof v;
    if (t === 'number' || t === 'string' || t === 'boolean') return v;
    if (t === 'undefined') return SNAPSHOT_UNDEFINED;
    if (t === 'bigint') return `${v.toString()}n`;
    if (t === 'symbol') return v.description ? `[Symbol(${v.description})]` : '[Symbol]';
    if (t === 'function') return v.name ? `[Function ${v.name}]` : '[Function]';
    if (ancestors.has(v)) return SNAPSHOT_CIRCULAR;
    if (depth >= maxDepth) return SNAPSHOT_DEPTH;
    const tag = tagOf(v);
    if (tag === 'Date') {
      const time = v.getTime();
      return Number.isNaN(time) ? '[Invalid Date]' : v.toISOString();
    }
    if (tag === 'RegExp') return String(v);
    if (tag === 'Error') return String(v);
    if (tag === 'Promise' || tag === 'WeakMap' || tag === 'WeakSet' || tag === 'DataView') {
      return `[${tag}]`;
    }
    if (tag === 'ArrayBuffer') return `[ArrayBuffer byteLength=${v.byteLength}]`;
    if (ArrayBuffer.isView(v)) {
      ancestors.add(v);
      const out = Array.from(v, (item) => snap(item, depth + 1));
      ancestors.delete(v);
      return out;
    }
    ancestors.add(v);
    let out;
    if (tag === 'Map') {
      out = [];
      for (const [k, val] of v) {
        out.push([snap(k, depth + 1), snap(val, depth + 1)]);
        if (count > maxNodes) break;
      }
    } else if (tag === 'Set') {
      out = [];
      for (const item of v) {
        out.push(snap(item, depth + 1));
        if (count > maxNodes) break;
      }
    } else if (Array.isArray(v)) {
      out = v.map((item) => snap(item, depth + 1));
    } else {
      out = {};
      let keys;
      try {
        keys = Object.keys(v);
      } catch (error) {
        ancestors.delete(v);
        return `[Getter threw: ${errorMessage(error)}]`;
      }
      for (const key of keys) {
        const got = safeGet(v, key);
        out[key] = got.ok
          ? snap(got.value, depth + 1)
          : `[Getter threw: ${errorMessage(got.error)}]`;
        if (count > maxNodes) break;
      }
    }
    ancestors.delete(v);
    return out;
  }

  return snap(value, 0);
}

/* ------------------------------------------------------------- validation */

/**
 * Validate user-typed edit input against a kind. Refuses to guess:
 * `"no"` is not `false`, `"007"` is not silently `7`, `"1."` is not `1`.
 *
 * @returns {{ ok: true, value } | { ok: false, reason }}
 */
export function validateValueInput(text, kind) {
  if (typeof text !== 'string') {
    return { ok: false, reason: 'input must be text' };
  }
  switch (kind) {
    case 'number': {
      const n = parseNumberStrict(text);
      if (n === null) {
        return {
          ok: false,
          reason: 'expected a finite number like 42, -1.5 or 1e3 (no leading zeros, no hex)',
        };
      }
      return { ok: true, value: n };
    }
    case 'boolean': {
      if (text === 'true') return { ok: true, value: true };
      if (text === 'false') return { ok: true, value: false };
      return { ok: false, reason: 'expected "true" or "false"' };
    }
    case 'string':
      return { ok: true, value: text };
    case 'null':
      if (text === 'null') return { ok: true, value: null };
      return { ok: false, reason: 'expected "null"' };
    case 'undefined':
      if (text === 'undefined') return { ok: true, value: undefined };
      return { ok: false, reason: 'expected "undefined"' };
    case 'bigint': {
      if (!/^-?(0|[1-9]\d*)n$/.test(text)) {
        return { ok: false, reason: 'expected an integer followed by n, like 42n' };
      }
      return { ok: true, value: BigInt(text.slice(0, -1)) };
    }
    default:
      return { ok: false, reason: `${kind} values are not editable` };
  }
}

export function isEditableKind(kind) {
  return EDITABLE_KINDS.includes(kind);
}

/* -------------------------------------------------------------- display */

const MAX_DISPLAY_STRING = 80;

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Short human-readable rendering of a value for tree rows / detail pane. */
export function formatValue(value, kind = kindOf(value)) {
  switch (kind) {
    case 'string':
      return `"${truncate(String(value), MAX_DISPLAY_STRING)}"`;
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
    case 'symbol':
      return value.description ? `Symbol(${value.description})` : 'Symbol()';
    case 'function':
      return value.name ? `[Function ${value.name}]` : '[Function]';
    case 'array':
      return value.length === 1 ? '[1 item]' : `[${value.length} items]`;
    case 'object': {
      const tag = tagOf(value);
      if (tag === 'Date') {
        const time = value.getTime();
        return Number.isNaN(time) ? '[Invalid Date]' : value.toISOString();
      }
      if (tag === 'RegExp') return String(value);
      if (tag === 'Map') return `[Map ${value.size}]`;
      if (tag === 'Set') return `[Set ${value.size}]`;
      if (tag === 'Error') return String(value);
      if (tag === 'Promise') return '[Promise]';
      let keys = 0;
      try {
        keys = Object.keys(value).length;
      } catch {
        keys = 0;
      }
      return keys === 1 ? '{1 key}' : `{${keys} keys}`;
    }
    default:
      return String(value);
  }
}

/** Short type tag shown next to a node name (Dex-style per-type coding). */
export function kindTag(kind) {
  switch (kind) {
    case 'number':
      return 'num';
    case 'string':
      return 'str';
    case 'boolean':
      return 'bool';
    case 'null':
      return 'null';
    case 'undefined':
      return 'und';
    case 'array':
      return 'arr';
    case 'object':
      return 'obj';
    case 'function':
      return 'fn';
    case 'symbol':
      return 'sym';
    case 'bigint':
      return 'big';
    case 'error':
      return 'err';
    default:
      return kind;
  }
}

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Build a valid JavaScript expression that reaches the node from the root,
 * e.g. `window.game.upgrades["bakery.level"]`. This is what the detail
 * pane's copy button puts on the clipboard.
 */
export function copyExpression(rootName, path) {
  const segments = parsePath(path);
  let expr = rootName || 'window';
  for (const segment of segments) {
    expr += IDENTIFIER.test(segment) ? `.${segment}` : `[${JSON.stringify(segment)}]`;
  }
  return expr;
}

/**
 * Own-property descriptor flags for the detail pane.
 * Returns null when there is no own descriptor (inherited or absent).
 */
export function descriptorInfo(parent, key) {
  if (!isObjectLike(parent)) return null;
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(parent, key);
  } catch {
    return null;
  }
  if (!descriptor) return null;
  return {
    writable: descriptor.writable === true,
    enumerable: descriptor.enumerable === true,
    configurable: descriptor.configurable === true,
    hasGetter: typeof descriptor.get === 'function',
    hasSetter: typeof descriptor.set === 'function',
  };
}

/**
 * Find other paths that reach the same object identity (aliases), via a
 * bounded walk. Only meaningful for objects/functions; primitives return [].
 * When the `injection` watcher is wired, its `aliasesFor` is preferred —
 * this is the standalone fallback.
 */
export function findAliases(root, target, options = {}) {
  if (!isObjectLike(target)) return [];
  const walk = walkTree(root, {
    maxDepth: options.maxDepth ?? 6,
    maxNodes: options.maxNodes ?? 2000,
    maxChildren: options.maxChildren ?? DEFAULT_MAX_CHILDREN,
    rootName: options.rootName ?? 'root',
  });
  const paths = [];
  for (const node of walk.nodes) {
    if (node.value === target) paths.push(node.path);
  }
  return paths;
}
