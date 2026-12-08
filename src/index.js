/**
 * index.js — Helper library entry (ESM).
 *
 * Importing this module has NO side effects: it never mounts a panel and
 * never touches the DOM. Use `createExplorer()` to build an instance, or
 * load the IIFE/bookmarklet build which enters through `src/boot.js`.
 */

export {
  ExplorerPanel,
  createExplorer,
  VERSION,
  HOST_ID,
  Z_INDEX,
  STORAGE_KEY,
  HISTORY_KEY,
} from './panel.js';

export { connectInjection } from './integration/injection.js';

export {
  kindOf,
  tagOf,
  isObjectLike,
  safeGet,
  childCountOf,
  childrenOf,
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
  DEFAULT_MAX_CHILDREN,
  DEFAULT_MAX_NODES,
  DEFAULT_MAX_DEPTH,
  DEFAULT_MAX_RESULTS,
  EDITABLE_KINDS,
} from './tree.js';
