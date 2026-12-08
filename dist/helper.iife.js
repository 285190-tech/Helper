(() => {
  // src/tree.js
  var DEFAULT_MAX_CHILDREN = 1e3;
  var DEFAULT_MAX_NODES = 5e3;
  var DEFAULT_MAX_DEPTH = 8;
  var DEFAULT_MAX_RESULTS = 500;
  var EDITABLE_KINDS = Object.freeze([
    "number",
    "string",
    "boolean",
    "null",
    "undefined",
    "bigint"
  ]);
  function isObjectLike(value) {
    return value !== null && (typeof value === "object" || typeof value === "function");
  }
  function kindOf(value) {
    if (value === null) return "null";
    const t = typeof value;
    if (t === "number") return "number";
    if (t === "string") return "string";
    if (t === "boolean") return "boolean";
    if (t === "undefined") return "undefined";
    if (t === "bigint") return "bigint";
    if (t === "symbol") return "symbol";
    if (t === "function") return "function";
    if (Array.isArray(value)) return "array";
    return "object";
  }
  function tagOf(value) {
    try {
      return Object.prototype.toString.call(value).slice(8, -1);
    } catch {
      return "Object";
    }
  }
  function safeGet(obj, key) {
    try {
      return { ok: true, value: obj[key] };
    } catch (error) {
      return { ok: false, error };
    }
  }
  function errorMessage(error) {
    return error && typeof error.message === "string" ? error.message : String(error);
  }
  function childCountOf(value) {
    if (!isObjectLike(value)) return 0;
    try {
      if (Array.isArray(value)) return value.length;
      return Object.getOwnPropertyNames(value).length;
    } catch {
      return 0;
    }
  }
  function childrenOf(value, options = {}) {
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
      names = names.filter((name) => name !== "length");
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
      const name = typeof key === "symbol" ? key.description ? `Symbol(${key.description})` : "Symbol()" : key;
      const got = safeGet(value, key);
      if (!got.ok) {
        return {
          key,
          name,
          kind: "error",
          value: void 0,
          childCount: 0,
          hasChildren: false,
          error: errorMessage(got.error)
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
        hasChildren: count > 0
      };
    });
    return { children, total, truncated };
  }
  function walkTree(root, options = {}) {
    const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
    const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
    const maxChildren = options.maxChildren ?? DEFAULT_MAX_CHILDREN;
    const rootName = options.rootName ?? "root";
    const nodes = [];
    let capped = false;
    let truncated = false;
    const ancestors = /* @__PURE__ */ new Set();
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
        depthLimited: false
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
        const childPath = path === "" ? formatPath([child.name]) : `${path}.${formatPath([child.name])}`;
        visit(child.value, childPath, child.name, depth + 1);
        if (capped) break;
      }
      ancestors.delete(value);
    }
    visit(root, "", rootName, 0);
    return { nodes, scanned: nodes.length, capped, truncated };
  }
  function parsePath(path) {
    if (typeof path !== "string") {
      throw new TypeError(`parsePath expects a string, got ${typeof path}`);
    }
    if (path === "") return [];
    const segments = [];
    let current = "";
    for (let i = 0; i < path.length; i += 1) {
      const ch = path[i];
      if (ch === "\\" && i + 1 < path.length) {
        current += path[i + 1];
        i += 1;
      } else if (ch === ".") {
        segments.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    segments.push(current);
    return segments;
  }
  function escapeSegment(segment) {
    return String(segment).replace(/\\/g, "\\\\").replace(/\./g, "\\.");
  }
  function formatPath(segments) {
    return segments.map(escapeSegment).join(".");
  }
  function resolvePath(root, path) {
    const segments = parsePath(path);
    if (segments.length === 0) {
      return { ok: true, parent: null, key: null, value: root };
    }
    let current = root;
    let parent = null;
    let key = null;
    for (const segment of segments) {
      if (current === null || current === void 0) {
        return {
          ok: false,
          reason: `"${path}" does not exist (hit ${current === null ? "null" : "undefined"} before "${segment}")`
        };
      }
      if (!isObjectLike(current)) {
        return {
          ok: false,
          reason: `cannot read "${segment}" of a ${kindOf(current)}`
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
  function writePath(root, path, value) {
    const resolved = resolvePath(root, path);
    if (!resolved.ok) return resolved;
    if (resolved.parent === null) {
      return { ok: false, reason: "cannot replace the root object itself" };
    }
    let descriptor = null;
    try {
      descriptor = Object.getOwnPropertyDescriptor(resolved.parent, resolved.key);
    } catch {
      descriptor = null;
    }
    if (descriptor && descriptor.writable === false && typeof descriptor.set !== "function") {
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
      return { ok: false, reason: "assignment did not take effect" };
    }
    return { ok: true, value: after.value };
  }
  var QUERY_FIELDS = /* @__PURE__ */ new Set(["name", "kind", "type", "value", "path"]);
  var QUERY_OPS = [">=", "<=", "!=", "~=", "^=", "$=", "*=", "=", ">", "<"];
  function tokenizeQuery(query) {
    const tokens = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < query.length; i += 1) {
      const ch = query[i];
      if (ch === '"' && (i === 0 || query[i - 1] !== "\\")) {
        inQuotes = !inQuotes;
        current += ch;
      } else if (!inQuotes && /\s/.test(ch)) {
        if (current !== "") {
          tokens.push(current);
          current = "";
        }
      } else {
        current += ch;
      }
    }
    if (inQuotes) return { ok: false, reason: "unterminated quote in query" };
    if (current !== "") tokens.push(current);
    return { ok: true, tokens };
  }
  function stripQuotes(text) {
    if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
      return text.slice(1, -1).replace(/\\"/g, '"');
    }
    return text;
  }
  var NUMBER_GRAMMAR = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
  function parseNumberStrict(text) {
    if (typeof text !== "string" || !NUMBER_GRAMMAR.test(text)) return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  function parseQuery(query) {
    if (typeof query !== "string") {
      return { ok: false, reason: "query must be a string" };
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
            reason: `unknown field "${field}" (expected name, kind, value or path)`
          };
        }
        if (rawValue === "") {
          return { ok: false, reason: `missing value after "${field}${op}"` };
        }
        terms.push({
          field: field === "type" ? "kind" : field,
          op,
          value: stripQuotes(rawValue),
          numeric: parseNumberStrict(stripQuotes(rawValue))
        });
      } else {
        terms.push({ field: null, op: "contains", value: stripQuotes(token), numeric: null });
      }
    }
    return { ok: true, terms };
  }
  function stringOpMatch(actual, op, expected) {
    const a = actual.toLowerCase();
    const e = expected.toLowerCase();
    switch (op) {
      case "=":
        return a === e;
      case "!=":
        return a !== e;
      case "~=":
      case "*=":
      case "contains":
        return a.includes(e);
      case "^=":
        return a.startsWith(e);
      case "$=":
        return a.endsWith(e);
      default:
        return false;
    }
  }
  function matchValueTerm(value, kind, term) {
    const { op, value: expected, numeric } = term;
    if (kind === "number" || kind === "bigint") {
      const num = typeof value === "bigint" ? Number(value) : value;
      if (op === "=" || op === "!=" || op === ">" || op === ">=" || op === "<" || op === "<=") {
        if (numeric === null) return false;
        switch (op) {
          case "=":
            return num === numeric;
          case "!=":
            return num !== numeric;
          case ">":
            return num > numeric;
          case ">=":
            return num >= numeric;
          case "<":
            return num < numeric;
          case "<=":
            return num <= numeric;
          default:
            return false;
        }
      }
      return stringOpMatch(String(value), op, expected);
    }
    if (kind === "string") {
      if (op === ">" || op === ">=" || op === "<" || op === "<=") return false;
      return stringOpMatch(value, op, expected);
    }
    if (kind === "boolean") {
      if (op === "=") return expected.toLowerCase() === String(value);
      if (op === "!=") return expected.toLowerCase() !== String(value);
      return false;
    }
    if (kind === "null") {
      if (op === "=") return expected.toLowerCase() === "null";
      if (op === "!=") return expected.toLowerCase() !== "null";
      return false;
    }
    if (kind === "undefined") {
      if (op === "=") return expected.toLowerCase() === "undefined";
      if (op === "!=") return expected.toLowerCase() !== "undefined";
      return false;
    }
    return op === "!=";
  }
  function matchesQuery(node, terms) {
    for (const term of terms) {
      if (term.field === null) {
        const byName = node.name.toLowerCase().includes(term.value.toLowerCase());
        const byValue = node.kind === "string" && typeof node.value === "string" && node.value.toLowerCase().includes(term.value.toLowerCase());
        if (!byName && !byValue) return false;
      } else if (term.field === "name") {
        if (!stringOpMatch(node.name, term.op, term.value)) return false;
      } else if (term.field === "path") {
        if (!stringOpMatch(node.path, term.op, term.value)) return false;
      } else if (term.field === "kind") {
        if (term.op === "=") {
          if (node.kind !== term.value.toLowerCase()) return false;
        } else if (term.op === "!=") {
          if (node.kind === term.value.toLowerCase()) return false;
        } else {
          return false;
        }
      } else if (term.field === "value") {
        if (!matchValueTerm(node.value, node.kind, term)) return false;
      }
    }
    return true;
  }
  function searchTree(root, query, options = {}) {
    const parsed = parseQuery(query);
    if (!parsed.ok) return parsed;
    const maxResults = options.maxResults ?? DEFAULT_MAX_RESULTS;
    const walk = walkTree(root, {
      maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH,
      maxNodes: options.maxNodes ?? DEFAULT_MAX_NODES,
      maxChildren: options.maxChildren ?? DEFAULT_MAX_CHILDREN,
      rootName: options.rootName ?? "root"
    });
    const results = [];
    let resultsTruncated = false;
    for (const node of walk.nodes) {
      if (node.path === "") continue;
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
      resultsTruncated
    };
  }
  var SNAPSHOT_UNDEFINED = "[undefined]";
  var SNAPSHOT_CIRCULAR = "[Circular]";
  var SNAPSHOT_DEPTH = "[Max depth]";
  var SNAPSHOT_TRUNCATED = "[Truncated]";
  function snapshot(value, options = {}) {
    const maxDepth = options.maxDepth ?? 10;
    const maxNodes = options.maxNodes ?? 2e3;
    let count = 0;
    const ancestors = /* @__PURE__ */ new Set();
    function snap(v, depth) {
      count += 1;
      if (count > maxNodes) return SNAPSHOT_TRUNCATED;
      if (v === null) return null;
      const t = typeof v;
      if (t === "number" || t === "string" || t === "boolean") return v;
      if (t === "undefined") return SNAPSHOT_UNDEFINED;
      if (t === "bigint") return `${v.toString()}n`;
      if (t === "symbol") return v.description ? `[Symbol(${v.description})]` : "[Symbol]";
      if (t === "function") return v.name ? `[Function ${v.name}]` : "[Function]";
      if (ancestors.has(v)) return SNAPSHOT_CIRCULAR;
      if (depth >= maxDepth) return SNAPSHOT_DEPTH;
      const tag = tagOf(v);
      if (tag === "Date") {
        const time = v.getTime();
        return Number.isNaN(time) ? "[Invalid Date]" : v.toISOString();
      }
      if (tag === "RegExp") return String(v);
      if (tag === "Error") return String(v);
      if (tag === "Promise" || tag === "WeakMap" || tag === "WeakSet" || tag === "DataView") {
        return `[${tag}]`;
      }
      if (tag === "ArrayBuffer") return `[ArrayBuffer byteLength=${v.byteLength}]`;
      if (ArrayBuffer.isView(v)) {
        ancestors.add(v);
        const out2 = Array.from(v, (item) => snap(item, depth + 1));
        ancestors.delete(v);
        return out2;
      }
      ancestors.add(v);
      let out;
      if (tag === "Map") {
        out = [];
        for (const [k, val] of v) {
          out.push([snap(k, depth + 1), snap(val, depth + 1)]);
          if (count > maxNodes) break;
        }
      } else if (tag === "Set") {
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
          out[key] = got.ok ? snap(got.value, depth + 1) : `[Getter threw: ${errorMessage(got.error)}]`;
          if (count > maxNodes) break;
        }
      }
      ancestors.delete(v);
      return out;
    }
    return snap(value, 0);
  }
  function validateValueInput(text, kind) {
    if (typeof text !== "string") {
      return { ok: false, reason: "input must be text" };
    }
    switch (kind) {
      case "number": {
        const n = parseNumberStrict(text);
        if (n === null) {
          return {
            ok: false,
            reason: "expected a finite number like 42, -1.5 or 1e3 (no leading zeros, no hex)"
          };
        }
        return { ok: true, value: n };
      }
      case "boolean": {
        if (text === "true") return { ok: true, value: true };
        if (text === "false") return { ok: true, value: false };
        return { ok: false, reason: 'expected "true" or "false"' };
      }
      case "string":
        return { ok: true, value: text };
      case "null":
        if (text === "null") return { ok: true, value: null };
        return { ok: false, reason: 'expected "null"' };
      case "undefined":
        if (text === "undefined") return { ok: true, value: void 0 };
        return { ok: false, reason: 'expected "undefined"' };
      case "bigint": {
        if (!/^-?(0|[1-9]\d*)n$/.test(text)) {
          return { ok: false, reason: "expected an integer followed by n, like 42n" };
        }
        return { ok: true, value: BigInt(text.slice(0, -1)) };
      }
      default:
        return { ok: false, reason: `${kind} values are not editable` };
    }
  }
  function isEditableKind(kind) {
    return EDITABLE_KINDS.includes(kind);
  }
  var MAX_DISPLAY_STRING = 80;
  function truncate(text, max) {
    return text.length > max ? `${text.slice(0, max)}…` : text;
  }
  function formatValue(value, kind = kindOf(value)) {
    switch (kind) {
      case "string":
        return `"${truncate(String(value), MAX_DISPLAY_STRING)}"`;
      case "number":
        return String(value);
      case "boolean":
        return value ? "true" : "false";
      case "null":
        return "null";
      case "undefined":
        return "undefined";
      case "bigint":
        return `${value.toString()}n`;
      case "symbol":
        return value.description ? `Symbol(${value.description})` : "Symbol()";
      case "function":
        return value.name ? `[Function ${value.name}]` : "[Function]";
      case "array":
        return value.length === 1 ? "[1 item]" : `[${value.length} items]`;
      case "object": {
        const tag = tagOf(value);
        if (tag === "Date") {
          const time = value.getTime();
          return Number.isNaN(time) ? "[Invalid Date]" : value.toISOString();
        }
        if (tag === "RegExp") return String(value);
        if (tag === "Map") return `[Map ${value.size}]`;
        if (tag === "Set") return `[Set ${value.size}]`;
        if (tag === "Error") return String(value);
        if (tag === "Promise") return "[Promise]";
        let keys = 0;
        try {
          keys = Object.keys(value).length;
        } catch {
          keys = 0;
        }
        return keys === 1 ? "{1 key}" : `{${keys} keys}`;
      }
      default:
        return String(value);
    }
  }
  function kindTag(kind) {
    switch (kind) {
      case "number":
        return "num";
      case "string":
        return "str";
      case "boolean":
        return "bool";
      case "null":
        return "null";
      case "undefined":
        return "und";
      case "array":
        return "arr";
      case "object":
        return "obj";
      case "function":
        return "fn";
      case "symbol":
        return "sym";
      case "bigint":
        return "big";
      case "error":
        return "err";
      default:
        return kind;
    }
  }
  var IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
  function copyExpression(rootName, path) {
    const segments = parsePath(path);
    let expr = rootName || "window";
    for (const segment of segments) {
      expr += IDENTIFIER.test(segment) ? `.${segment}` : `[${JSON.stringify(segment)}]`;
    }
    return expr;
  }
  function descriptorInfo(parent, key) {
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
      hasGetter: typeof descriptor.get === "function",
      hasSetter: typeof descriptor.set === "function"
    };
  }
  function findAliases(root, target, options = {}) {
    if (!isObjectLike(target)) return [];
    const walk = walkTree(root, {
      maxDepth: options.maxDepth ?? 6,
      maxNodes: options.maxNodes ?? 2e3,
      maxChildren: options.maxChildren ?? DEFAULT_MAX_CHILDREN,
      rootName: options.rootName ?? "root"
    });
    const paths = [];
    for (const node of walk.nodes) {
      if (node.value === target) paths.push(node.path);
    }
    return paths;
  }

  // src/panel.js
  var VERSION = "0.1.0";
  var HOST_ID = "helper-explorer-host";
  var Z_INDEX = 2147482e3;
  var STORAGE_KEY = "helper-explorer:v1";
  var HISTORY_KEY = "helper-explorer:history";
  var DEFAULT_WIDTH = 760;
  var DEFAULT_HEIGHT = 520;
  var MIN_WIDTH = 360;
  var MIN_HEIGHT = 260;
  var MAX_HISTORY = 20;
  var MAX_ALIASES_SHOWN = 5;
  var CSS = `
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
    if (text !== void 0 && text !== null) el.textContent = text;
    return el;
  }
  var ExplorerPanel = class {
    constructor(options = {}) {
      this.win = options.window ?? globalThis;
      this.doc = this.win.document;
      this.root = options.root ?? this.win;
      this.rootName = options.rootName ?? "window";
      this.storageKey = options.storageKey ?? STORAGE_KEY;
      this.zIndex = options.zIndex ?? Z_INDEX;
      this.autoRefresh = options.autoRefresh ?? true;
      this.refreshInterval = options.refreshInterval ?? 1e3;
      this.maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
      this.maxChildren = options.maxChildren ?? DEFAULT_MAX_CHILDREN;
      this.maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
      this.host = null;
      this.shadow = null;
      this.el = {};
      this.mounted = false;
      this.hidden = false;
      this.minimized = false;
      this.expanded = /* @__PURE__ */ new Set([""]);
      this.selectedPath = null;
      this.rows = /* @__PURE__ */ new Map();
      this.rowSigs = /* @__PURE__ */ new Map();
      this.searchResults = null;
      this.history = this.loadHistory();
      this.suggestionIndex = -1;
      this.timer = null;
      this.listeners = /* @__PURE__ */ new Map();
      this.watcher = null;
      this.revealHandler = null;
      this.aliasCache = { path: null, value: void 0, aliases: [] };
      this.lastBreadcrumbPath = void 0;
      this.editPath = null;
    }
    /* ------------------------------------------------------------ lifecycle */
    mount() {
      if (this.mounted) return this;
      const doc = this.doc;
      const host = doc.createElement("div");
      host.id = HOST_ID;
      host.style.position = "fixed";
      host.style.zIndex = String(this.zIndex);
      host.style.left = "24px";
      host.style.top = "24px";
      host.style.width = `${DEFAULT_WIDTH}px`;
      host.style.height = `${DEFAULT_HEIGHT}px`;
      this.shadow = host.attachShadow({ mode: "open" });
      const style = doc.createElement("style");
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
      this.host.style.display = "";
      this.el.body.classList.remove("minimized");
      if (this.timer === null) this.startAutoRefresh();
      this.refresh();
      this.el.tree.focus();
      return this;
    }
    hide() {
      if (!this.mounted) return this;
      this.hidden = true;
      this.host.style.display = "none";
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
          height: Math.round(rect.height)
        })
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
      if (!geo || typeof geo !== "object") return;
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
      titlebar.addEventListener("pointerdown", (event) => {
        if (event.target.closest("button")) return;
        const rect = this.host.getBoundingClientRect();
        drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
        try {
          titlebar.setPointerCapture(event.pointerId);
        } catch {
        }
      });
      titlebar.addEventListener("pointermove", (event) => {
        if (!drag) return;
        this.host.style.left = `${Math.round(event.clientX - drag.dx)}px`;
        this.host.style.top = `${Math.round(event.clientY - drag.dy)}px`;
      });
      const endDrag = () => {
        if (!drag) return;
        drag = null;
        this.saveGeometry();
      };
      titlebar.addEventListener("pointerup", endDrag);
      titlebar.addEventListener("pointercancel", endDrag);
      let resizing = null;
      resizeHandle.addEventListener("pointerdown", (event) => {
        const rect = this.host.getBoundingClientRect();
        resizing = { x: event.clientX, y: event.clientY, w: rect.width, h: rect.height };
        try {
          resizeHandle.setPointerCapture(event.pointerId);
        } catch {
        }
        event.preventDefault();
      });
      resizeHandle.addEventListener("pointermove", (event) => {
        if (!resizing) return;
        this.host.style.width = `${Math.max(MIN_WIDTH, Math.round(resizing.w + event.clientX - resizing.x))}px`;
        this.host.style.height = `${Math.max(MIN_HEIGHT, Math.round(resizing.h + event.clientY - resizing.y))}px`;
      });
      const endResize = () => {
        if (!resizing) return;
        resizing = null;
        this.saveGeometry();
      };
      resizeHandle.addEventListener("pointerup", endResize);
      resizeHandle.addEventListener("pointercancel", endResize);
    }
    /* ------------------------------------------------------------------ DOM */
    buildSkeleton() {
      const doc = this.doc;
      const root = this.shadow;
      const panel = h(doc, "div", "panel");
      root.appendChild(panel);
      const titlebar = h(doc, "div", "titlebar");
      titlebar.appendChild(h(doc, "span", "title-glyph", "⌗"));
      titlebar.appendChild(h(doc, "span", "title-text", "Helper"));
      titlebar.appendChild(h(doc, "span", "title-version", `v${VERSION}`));
      titlebar.appendChild(h(doc, "span", "title-spacer"));
      const minBtn = h(doc, "button", "btn", "–");
      minBtn.title = "Minimize";
      const closeBtn = h(doc, "button", "btn danger", "×");
      closeBtn.title = "Close";
      titlebar.appendChild(minBtn);
      titlebar.appendChild(closeBtn);
      panel.appendChild(titlebar);
      const body = h(doc, "div", "body");
      panel.appendChild(body);
      const breadcrumb = h(doc, "div", "breadcrumb");
      body.appendChild(breadcrumb);
      const main = h(doc, "div", "main");
      body.appendChild(main);
      const treePane = h(doc, "div", "tree-pane");
      main.appendChild(treePane);
      const treeToolbar = h(doc, "div", "tree-toolbar");
      treePane.appendChild(treeToolbar);
      const refreshBtn = h(doc, "button", "btn", "↻ Refresh");
      refreshBtn.title = "Re-scan the live tree";
      treeToolbar.appendChild(refreshBtn);
      const autoLabel = h(doc, "label");
      const autoBox = doc.createElement("input");
      autoBox.type = "checkbox";
      autoBox.checked = this.autoRefresh;
      autoLabel.appendChild(autoBox);
      autoLabel.appendChild(doc.createTextNode("Auto"));
      treeToolbar.appendChild(autoLabel);
      treeToolbar.appendChild(h(doc, "span", "root-label", this.rootName));
      const treeMeta = h(doc, "span", "tree-meta");
      treeToolbar.appendChild(treeMeta);
      const tree = h(doc, "div", "tree");
      tree.tabIndex = 0;
      tree.setAttribute("role", "tree");
      treePane.appendChild(tree);
      const detailPane = h(doc, "div", "detail-pane");
      main.appendChild(detailPane);
      const searchbar = h(doc, "div", "searchbar");
      body.appendChild(searchbar);
      const searchWrap = h(doc, "div", "search-wrap");
      const searchInput = doc.createElement("input");
      searchInput.type = "text";
      searchInput.placeholder = 'Search: name~="foo"  kind=number  value>100';
      searchInput.setAttribute("aria-label", "Search the object graph");
      searchWrap.appendChild(searchInput);
      const suggestions = h(doc, "div", "suggestions");
      suggestions.style.display = "none";
      searchWrap.appendChild(suggestions);
      searchbar.appendChild(searchWrap);
      const searchGo = h(doc, "button", "btn", "Search");
      searchbar.appendChild(searchGo);
      const searchClear = h(doc, "button", "btn", "Clear");
      searchClear.style.display = "none";
      searchbar.appendChild(searchClear);
      const searchMeta = h(doc, "span", "search-meta");
      searchbar.appendChild(searchMeta);
      const jumpWrap = h(doc, "div", "jump-wrap");
      const jumpInput = doc.createElement("input");
      jumpInput.type = "text";
      jumpInput.placeholder = "Jump to path…";
      jumpInput.setAttribute("aria-label", "Jump to path");
      jumpWrap.appendChild(jumpInput);
      const jumpGo = h(doc, "button", "btn", "Go");
      jumpWrap.appendChild(jumpGo);
      searchbar.appendChild(jumpWrap);
      const resizeHandle = h(doc, "div", "resize-handle");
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
        rootLabel: treeToolbar.querySelector(".root-label"),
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
        resizeHandle
      };
      minBtn.addEventListener("click", () => this.toggleMinimize());
      closeBtn.addEventListener("click", () => this.hide());
      refreshBtn.addEventListener("click", () => this.refresh());
      autoBox.addEventListener("change", () => {
        this.autoRefresh = autoBox.checked;
        if (this.autoRefresh) this.startAutoRefresh();
        else this.stopAutoRefresh();
      });
      tree.addEventListener("keydown", (event) => this.onTreeKeydown(event));
      tree.addEventListener("contextmenu", (event) => this.onTreeContextMenu(event));
      searchGo.addEventListener("click", () => this.runSearch(searchInput.value));
      searchClear.addEventListener("click", () => this.clearSearch());
      searchInput.addEventListener("keydown", (event) => this.onSearchKeydown(event));
      searchInput.addEventListener("input", () => this.updateSuggestions());
      jumpGo.addEventListener("click", () => this.jumpToPath(jumpInput.value));
      jumpInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") this.jumpToPath(jumpInput.value);
      });
      this.wireDragAndResize();
      this.buildDetail();
    }
    toggleMinimize() {
      this.minimized = !this.minimized;
      this.el.body.classList.toggle("minimized", this.minimized);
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
          error: void 0,
          inSearch: true
        }));
      }
      const rows = [];
      const ancestors = /* @__PURE__ */ new Set();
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
          listed
        });
        if (!this.expanded.has(path) || circular || listed.total === 0) return;
        ancestors.add(value);
        for (const child of listed.children) {
          const childPath = path === "" ? formatPath([child.name]) : `${path}.${formatPath([child.name])}`;
          visit(child.value, childPath, child.name, depth + 1);
        }
        ancestors.delete(value);
        if (listed.truncated) {
          rows.push({
            path: `${path}::more`,
            name: `… and ${listed.total - listed.children.length} more`,
            kind: "more",
            value: void 0,
            depth: depth + 1,
            childCount: 0,
            hasChildren: false,
            truncated: false,
            circular: false,
            error: void 0,
            more: true
          });
        }
      };
      visit(this.root, "", this.rootName, 0);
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
        row.depth
      ].join("|");
    }
    createRow(row) {
      const doc = this.doc;
      const el = h(doc, "div", "row");
      el.dataset.path = row.path;
      const toggle = h(doc, "span", "toggle");
      const tag = h(doc, "span", "kind-tag");
      const name = h(doc, "span", "row-name");
      const value = h(doc, "span", "row-value");
      const badge = h(doc, "span", "row-badge");
      const flag = h(doc, "span", "row-flag");
      el.appendChild(toggle);
      el.appendChild(tag);
      el.appendChild(name);
      el.appendChild(value);
      el.appendChild(badge);
      el.appendChild(flag);
      el.addEventListener("click", (event) => {
        if (row.more) return;
        if (event.target === toggle) {
          this.toggleExpand(row.path);
          return;
        }
        if (this.searchResults) this.revealPath(row.path);
        else this.select(row.path);
      });
      el.addEventListener("dblclick", () => {
        if (!row.more && row.hasChildren) this.toggleExpand(row.path);
      });
      el.addEventListener("contextmenu", (event) => {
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
      el.classList.toggle("selected", row.path === this.selectedPath);
      el.classList.toggle("more", !!row.more);
      toggle.textContent = row.more ? "" : row.hasChildren ? this.expanded.has(row.path) ? "▾" : "▸" : "·";
      tag.textContent = row.more ? "" : kindTag(row.kind);
      tag.className = `kind-tag kind-${row.kind}`;
      name.textContent = row.name;
      value.textContent = row.error ? `⚠ ${row.error}` : row.more ? "" : formatValue(row.value, row.kind);
      badge.textContent = !row.more && row.childCount > 0 && (row.kind === "array" || row.kind === "object") ? `[${row.childCount}]` : "";
      flag.textContent = row.circular ? "↺" : row.truncated ? "…" : "";
      flag.title = row.circular ? "Circular reference" : row.truncated ? "Children truncated" : "";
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
      for (const [path, el] of [...this.rows]) {
        if (!desiredPaths.has(path)) {
          el.remove();
          this.rows.delete(path);
          this.rowSigs.delete(path);
        }
      }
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
      this.el.treeMeta.textContent = this.searchResults ? `${desired.length} results` : `${desired.length} rows`;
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
      this.emit("select", path);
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
      if (el && typeof el.scrollIntoView === "function") {
        try {
          el.scrollIntoView({ block: "nearest" });
        } catch {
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
      const queue = [{ value: this.root, path: "", depth: 0 }];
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
              path: node.path === "" ? formatPath([child.name]) : `${node.path}.${formatPath([child.name])}`,
              depth: node.depth + 1
            });
          }
        }
      }
      this.render();
      this.setStatus(
        capped ? "Expand-all capped at the node budget" : "Expanded all (3 levels)",
        capped
      );
    }
    collapseAll() {
      this.expanded = /* @__PURE__ */ new Set([""]);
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
        case "ArrowDown": {
          const next = rows[Math.min(rows.length - 1, idx + 1)];
          if (next) this.select(next.path, { scrollIntoView: true });
          break;
        }
        case "ArrowUp": {
          const prev = rows[Math.max(0, idx - 1)];
          if (prev) this.select(prev.path, { scrollIntoView: true });
          break;
        }
        case "ArrowRight":
          if (current && current.hasChildren) {
            if (!this.expanded.has(current.path)) this.expand(current.path);
            else {
              const firstChild = rows[idx + 1];
              if (firstChild) this.select(firstChild.path, { scrollIntoView: true });
            }
          }
          break;
        case "ArrowLeft":
          if (current && this.expanded.has(current.path)) {
            this.collapse(current.path);
          } else if (current && current.path !== "") {
            const segments = parsePath(current.path);
            const parent = formatPath(segments.slice(0, -1));
            this.select(parent, { scrollIntoView: true });
          }
          break;
        case "Home":
          this.select(rows[0].path, { scrollIntoView: true });
          break;
        case "End":
          this.select(rows[rows.length - 1].path, { scrollIntoView: true });
          break;
        case "Enter":
          if (current && current.hasChildren) this.toggleExpand(current.path);
          else this.el.editInput?.focus();
          break;
        case " ":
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
      const menu = h(doc, "div", "context-menu");
      const panelRect = this.el.panel.getBoundingClientRect();
      menu.style.left = `${Math.round(event.clientX - panelRect.left)}px`;
      menu.style.top = `${Math.round(event.clientY - panelRect.top)}px`;
      const items = [
        ["Copy path JS", () => this.copyPathExpr(path)],
        ["Copy value", () => this.copyValue(path)],
        "sep",
        ["Expand all", () => this.expandAll()],
        ["Collapse all", () => this.collapseAll()],
        "sep",
        ["Snapshot subtree", () => this.copySnapshot(path)],
        ["Export JSON", () => this.exportJson(path)]
      ];
      if (this.revealHandler) {
        items.push(["Reveal in watcher", () => this.revealHandler(path)]);
      }
      for (const item of items) {
        if (item === "sep") {
          menu.appendChild(h(doc, "div", "context-sep"));
          continue;
        }
        const [label, action] = item;
        const el = h(doc, "div", "context-item", label);
        el.addEventListener("click", () => {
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
      const empty = h(doc, "div", "detail-empty", "Select a node in the tree to inspect it.");
      pane.appendChild(empty);
      const content = h(doc, "div", "detail-content");
      content.style.display = "none";
      pane.appendChild(content);
      const title = h(doc, "div", "detail-title");
      const titleTag = h(doc, "span", "kind-tag");
      const titleName = h(doc, "span", "name");
      title.appendChild(titleTag);
      title.appendChild(titleName);
      content.appendChild(title);
      const fields = doc.createElement("dl");
      fields.className = "detail-fields";
      content.appendChild(fields);
      const fieldEls = {};
      const fieldDefs = [
        ["path", "Path"],
        ["kind", "Kind"],
        ["value", "Value"],
        ["previous", "Previous"],
        ["changes", "Changes"],
        ["aliases", "Aliases"],
        ["descriptor", "Descriptor"]
      ];
      for (const [key, label] of fieldDefs) {
        const row = h(doc, "div", "field");
        row.appendChild(h(doc, "dt", "", label));
        const dd = h(doc, "dd");
        row.appendChild(dd);
        fields.appendChild(row);
        fieldEls[key] = dd;
      }
      const actions = h(doc, "div", "detail-actions");
      content.appendChild(actions);
      const copyExprBtn = h(doc, "button", "btn", "Copy path JS");
      const copyValueBtn = h(doc, "button", "btn", "Copy value");
      const snapshotBtn = h(doc, "button", "btn", "Snapshot");
      const exportBtn = h(doc, "button", "btn", "Export JSON");
      const revealBtn = h(doc, "button", "btn", "Reveal in watcher");
      revealBtn.style.display = "none";
      for (const btn of [copyExprBtn, copyValueBtn, snapshotBtn, exportBtn, revealBtn]) {
        actions.appendChild(btn);
      }
      const editRow = h(doc, "div", "edit-row");
      editRow.appendChild(h(doc, "span", "", "Edit"));
      const editInput = doc.createElement("input");
      editInput.type = "text";
      editInput.setAttribute("aria-label", "Edit value");
      const editApply = h(doc, "button", "btn", "Apply");
      editRow.appendChild(editInput);
      editRow.appendChild(editApply);
      content.appendChild(editRow);
      const editError = h(doc, "div", "edit-error");
      content.appendChild(editError);
      const editNote = h(doc, "div", "edit-note");
      content.appendChild(editNote);
      const statusNote = h(doc, "div", "status-note");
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
      copyExprBtn.addEventListener("click", () => {
        if (this.selectedPath !== null) this.copyPathExpr(this.selectedPath);
      });
      copyValueBtn.addEventListener("click", () => {
        if (this.selectedPath !== null) this.copyValue(this.selectedPath);
      });
      snapshotBtn.addEventListener("click", () => this.copySnapshot(this.selectedPath ?? ""));
      exportBtn.addEventListener("click", () => this.exportJson(this.selectedPath ?? ""));
      revealBtn.addEventListener("click", () => {
        if (this.revealHandler && this.selectedPath !== null) this.revealHandler(this.selectedPath);
      });
      editApply.addEventListener("click", () => this.applyEdit());
      editInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") this.applyEdit();
        if (event.key === "Escape") this.updateDetail();
      });
    }
    updateDetail() {
      if (!this.mounted) return;
      const { detailEmpty, detailContent, fieldEls } = this.el;
      if (this.selectedPath === null) {
        detailEmpty.style.display = "";
        detailContent.style.display = "none";
        return;
      }
      detailEmpty.style.display = "none";
      detailContent.style.display = "";
      const path = this.selectedPath;
      const resolved = resolvePath(this.root, path);
      const segments = parsePath(path);
      const displayName = segments.length > 0 ? segments[segments.length - 1] : this.rootName;
      this.el.revealBtn.style.display = this.revealHandler ? "" : "none";
      if (!resolved.ok) {
        this.el.titleTag.textContent = "err";
        this.el.titleTag.className = "kind-tag kind-error";
        this.el.titleName.textContent = displayName;
        fieldEls.path.textContent = path === "" ? this.rootName : path;
        fieldEls.kind.textContent = "—";
        fieldEls.value.textContent = resolved.reason;
        fieldEls.previous.textContent = "—";
        fieldEls.changes.textContent = "—";
        fieldEls.aliases.textContent = "—";
        fieldEls.descriptor.textContent = "—";
        this.el.editRow.style.display = "none";
        this.el.editNote.style.display = "";
        this.el.editNote.textContent = "This path no longer exists in the live tree.";
        return;
      }
      const { value, parent, key } = resolved;
      const kind = kindOf(value);
      this.el.titleTag.textContent = kindTag(kind);
      this.el.titleTag.className = `kind-tag kind-${kind}`;
      this.el.titleName.textContent = displayName;
      fieldEls.path.textContent = path === "" ? this.rootName : path;
      fieldEls.kind.textContent = kind;
      fieldEls.value.textContent = formatValue(value, kind);
      const change = this.getChangeInfo(path);
      fieldEls.previous.textContent = change ? formatValue(change.previous) : "—";
      fieldEls.changes.textContent = change ? String(change.count) : "—";
      const aliases = this.getAliases(path, value);
      fieldEls.aliases.textContent = aliases.length ? aliases.slice(0, MAX_ALIASES_SHOWN).join(", ") + (aliases.length > MAX_ALIASES_SHOWN ? ` … (+${aliases.length - MAX_ALIASES_SHOWN})` : "") : "—";
      const desc = parent === null ? null : descriptorInfo(parent, key);
      fieldEls.descriptor.textContent = desc ? `${desc.writable ? "writable" : "read-only"}${desc.enumerable ? ", enumerable" : ""}${desc.configurable ? ", configurable" : ""}${desc.hasGetter ? ", getter" : ""}${desc.hasSetter ? ", setter" : ""}` : "—";
      if (isEditableKind(kind)) {
        this.el.editRow.style.display = "";
        this.el.editNote.style.display = "none";
        if (this.doc.activeElement !== this.el.editInput) {
          this.el.editInput.value = editableText(value, kind);
        }
        this.editPath = path;
      } else {
        this.el.editRow.style.display = "none";
        this.el.editNote.style.display = "";
        this.el.editNote.textContent = `Not editable (kind: ${kind}).`;
      }
    }
    /** Previous value + change count from the watcher, when wired. */
    getChangeInfo(path) {
      if (!this.watcher || typeof this.watcher.rows !== "function") return null;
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
      }
      try {
        return pick(this.watcher.rows({ maxRows: 200 }));
      } catch {
        return null;
      }
    }
    /** Aliases: the watcher's aliasesFor when wired, else a bounded local walk. */
    getAliases(path, value) {
      if (this.watcher && typeof this.watcher.aliasesFor === "function") {
        try {
          const aliases2 = this.watcher.aliasesFor(path);
          if (Array.isArray(aliases2)) return aliases2;
        } catch {
        }
      }
      if (this.aliasCache.path === path && this.aliasCache.value === value) {
        return this.aliasCache.aliases;
      }
      const aliases = findAliases(this.root, value, {
        maxDepth: 6,
        maxNodes: 2e3,
        rootName: this.rootName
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
        this.setEditError(result.reason);
        return;
      }
      this.setEditError("");
      this.setStatus(
        `Wrote ${path === "" ? this.rootName : path} = ${formatValue(result.value, kind)}`
      );
      this.refresh();
    }
    /**
     * Write through the watcher when wired (it re-resolves, checks
     * writability, verifies, and keeps its baseline in sync), otherwise
     * through the standalone writePath. Never assigns directly.
     */
    write(path, value) {
      if (this.watcher && typeof this.watcher.write === "function") {
        try {
          const result = this.watcher.write(path, value);
          if (result && typeof result === "object" && "ok" in result) return result;
          return { ok: false, reason: "watcher.write returned an unexpected result" };
        } catch (error) {
          return { ok: false, reason: `watcher.write threw: ${error.message}` };
        }
      }
      return writePath(this.root, path, value);
    }
    /* ----------------------------------------------------------------- copy */
    async copyText(text, label) {
      const nav = this.win.navigator;
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
        try {
          await nav.clipboard.writeText(text);
          this.setStatus(`Copied ${label}`);
          return true;
        } catch {
        }
      }
      try {
        const ta = this.doc.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        this.el.panel.appendChild(ta);
        ta.select();
        const ok = this.doc.execCommand("copy");
        ta.remove();
        if (ok) {
          this.setStatus(`Copied ${label}`);
          return true;
        }
      } catch {
      }
      this.setStatus(`Clipboard blocked — copy manually: ${text}`, true);
      return false;
    }
    copyPathExpr(path) {
      return this.copyText(copyExpression(this.rootName, path), "path expression");
    }
    copyValue(path) {
      const resolved = resolvePath(this.root, path);
      if (!resolved.ok) {
        this.setStatus(resolved.reason, true);
        return Promise.resolve(false);
      }
      const kind = kindOf(resolved.value);
      const text = kind === "string" ? resolved.value : isEditableKind(kind) ? formatValue(resolved.value, kind) : JSON.stringify(
        snapshot(resolved.value, { maxDepth: this.maxDepth, maxNodes: this.maxNodes })
      );
      return this.copyText(text, "value");
    }
    /* ------------------------------------------------------- snapshot/export */
    snapshotSubtree(path = this.selectedPath ?? "") {
      const resolved = resolvePath(this.root, path);
      if (!resolved.ok) return { ok: false, reason: resolved.reason };
      return {
        ok: true,
        value: snapshot(resolved.value, { maxDepth: 10, maxNodes: 2e3 })
      };
    }
    copySnapshot(path) {
      const snap = this.snapshotSubtree(path);
      if (!snap.ok) {
        this.setStatus(snap.reason, true);
        return Promise.resolve(false);
      }
      return this.copyText(JSON.stringify(snap.value, null, 2), "snapshot JSON");
    }
    exportJson(path = this.selectedPath ?? "") {
      const snap = this.snapshotSubtree(path);
      if (!snap.ok) {
        this.setStatus(snap.reason, true);
        return false;
      }
      const json = JSON.stringify(snap.value, null, 2);
      const urlApi = this.win.URL;
      if (urlApi && typeof urlApi.createObjectURL === "function" && typeof this.win.Blob === "function") {
        try {
          const blob = new this.win.Blob([json], { type: "application/json" });
          const url = urlApi.createObjectURL(blob);
          const a = this.doc.createElement("a");
          a.href = url;
          a.download = `helper-snapshot-${path === "" ? "root" : path.replace(/[^A-Za-z0-9_.-]+/g, "_")}.json`;
          this.el.panel.appendChild(a);
          a.click();
          a.remove();
          if (typeof urlApi.revokeObjectURL === "function") urlApi.revokeObjectURL(url);
          this.setStatus(`Exported ${json.length} bytes of JSON`);
          return true;
        } catch (error) {
          this.setStatus(`Export failed: ${error.message} — copied JSON instead`, true);
        }
      }
      this.copyText(json, "snapshot JSON");
      return false;
    }
    /* ---------------------------------------------------------------- search */
    search(query) {
      this.el.searchInput.value = query;
      return this.runSearch(query);
    }
    runSearch(query) {
      const trimmed = (query ?? "").trim();
      if (trimmed === "") {
        this.clearSearch();
        return { ok: true, results: [] };
      }
      const result = searchTree(this.root, trimmed, {
        maxDepth: this.maxDepth,
        maxNodes: this.maxNodes,
        maxChildren: this.maxChildren,
        rootName: this.rootName
      });
      if (!result.ok) {
        this.el.searchMeta.textContent = result.reason;
        this.el.searchMeta.classList.add("error");
        return result;
      }
      this.searchResults = result.results;
      this.el.searchMeta.classList.remove("error");
      const notes = [`${result.results.length} results`, `scanned ${result.scanned} nodes`];
      if (result.capped) notes.push("scan capped");
      if (result.truncated) notes.push("truncated");
      this.el.searchMeta.textContent = notes.join(" · ");
      this.el.searchClear.style.display = "";
      this.pushHistory(trimmed);
      this.hideSuggestions();
      this.render();
      return result;
    }
    clearSearch() {
      this.searchResults = null;
      this.el.searchMeta.textContent = "";
      this.el.searchMeta.classList.remove("error");
      this.el.searchClear.style.display = "none";
      this.render();
    }
    loadHistory() {
      try {
        const raw = this.win.localStorage.getItem(HISTORY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, MAX_HISTORY) : [];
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
      if (value === "") {
        this.hideSuggestions();
        return;
      }
      const fromHistory = this.history.filter(
        (q) => q.toLowerCase().includes(value.toLowerCase()) && q !== value
      );
      const live = [];
      if (value.length >= 2) {
        const result = searchTree(this.root, `name~="${value.replace(/"/g, "")}"`, {
          maxDepth: 4,
          maxNodes: 500,
          maxResults: 8,
          rootName: this.rootName
        });
        if (result.ok) {
          for (const node of result.results) live.push(node.path);
        }
      }
      this.showSuggestions([.../* @__PURE__ */ new Set([...fromHistory, ...live])].slice(0, 8));
    }
    showSuggestions(suggestions) {
      const box = this.el.suggestions;
      box.textContent = "";
      this.suggestionIndex = -1;
      if (suggestions.length === 0) {
        box.style.display = "none";
        return;
      }
      for (const suggestion of suggestions) {
        const el = h(this.doc, "div", "suggestion", suggestion);
        el.addEventListener("click", () => {
          this.el.searchInput.value = suggestion;
          this.hideSuggestions();
          this.runSearch(suggestion);
        });
        box.appendChild(el);
      }
      box.style.display = "";
    }
    hideSuggestions() {
      this.el.suggestions.style.display = "none";
      this.suggestionIndex = -1;
    }
    onSearchKeydown(event) {
      const items = [...this.el.suggestions.children];
      if (event.key === "ArrowDown" && items.length > 0) {
        this.suggestionIndex = Math.min(items.length - 1, this.suggestionIndex + 1);
        items.forEach((el, i) => el.classList.toggle("active", i === this.suggestionIndex));
        event.preventDefault();
      } else if (event.key === "ArrowUp" && items.length > 0) {
        this.suggestionIndex = Math.max(0, this.suggestionIndex - 1);
        items.forEach((el, i) => el.classList.toggle("active", i === this.suggestionIndex));
        event.preventDefault();
      } else if (event.key === "Enter") {
        if (this.suggestionIndex >= 0 && items[this.suggestionIndex]) {
          this.el.searchInput.value = items[this.suggestionIndex].textContent;
        }
        this.hideSuggestions();
        this.runSearch(this.el.searchInput.value);
      } else if (event.key === "Escape") {
        this.hideSuggestions();
      }
    }
    /* ------------------------------------------------------------ navigation */
    jumpToPath(path) {
      const trimmed = (path ?? "").trim();
      if (trimmed === "") return { ok: false, reason: "empty path" };
      const result = this.revealPath(trimmed);
      if (!result.ok) this.setStatus(result.reason, true);
      return result;
    }
    renderBreadcrumb() {
      if (this.lastBreadcrumbPath === this.selectedPath) return;
      this.lastBreadcrumbPath = this.selectedPath;
      const crumb = this.el.breadcrumb;
      crumb.textContent = "";
      const segments = this.selectedPath === null ? [] : parsePath(this.selectedPath);
      const rootBtn = h(this.doc, "button", "crumb", this.rootName);
      rootBtn.addEventListener("click", () => this.select(""));
      crumb.appendChild(rootBtn);
      segments.forEach((segment, i) => {
        crumb.appendChild(h(this.doc, "span", "crumb-sep", "›"));
        const btn = h(this.doc, "button", "crumb", segment);
        btn.addEventListener("click", () => this.select(formatPath(segments.slice(0, i + 1))));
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
        if (active === this.el.searchInput || active === this.el.editInput || active === this.el.jumpInput) {
          return;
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
      this.aliasCache = { path: null, value: void 0, aliases: [] };
      this.updateDetail();
      return this;
    }
    setRevealHandler(fn) {
      this.revealHandler = typeof fn === "function" ? fn : null;
      this.updateDetail();
      return this;
    }
    /* ----------------------------------------------------------------- events */
    on(event, fn) {
      if (!this.listeners.has(event)) this.listeners.set(event, /* @__PURE__ */ new Set());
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
        }
      }
    }
    /* -------------------------------------------------------------- public API */
    setRoot(root, rootName) {
      this.root = root;
      if (rootName !== void 0) this.rootName = rootName;
      this.expanded = /* @__PURE__ */ new Set([""]);
      this.selectedPath = null;
      this.searchResults = null;
      this.aliasCache = { path: null, value: void 0, aliases: [] };
      this.lastBreadcrumbPath = void 0;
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
      this.el.statusNote.classList.toggle("error", !!isError);
    }
    setEditError(text) {
      if (this.el.editError) this.el.editError.textContent = text;
    }
  };
  function editableText(value, kind) {
    switch (kind) {
      case "string":
        return value;
      case "number":
        return String(value);
      case "boolean":
        return value ? "true" : "false";
      case "null":
        return "null";
      case "undefined":
        return "undefined";
      case "bigint":
        return `${value.toString()}n`;
      default:
        return "";
    }
  }
  function createExplorer(options = {}) {
    return new ExplorerPanel(options);
  }

  // src/boot.js
  var hostWindow = globalThis.window ?? globalThis;
  if (hostWindow.helper?.isMounted?.()) {
    hostWindow.helper.reveal();
  } else {
    const explorer = createExplorer({ window: hostWindow });
    explorer.mount();
    hostWindow.helper = explorer;
  }
})();
