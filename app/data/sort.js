/**
 * Shared sort comparators for issues lists.
 * Centralizes sorting so views and stores stay consistent.
 */

/**
 * @import { Status } from '../protocol.js'
 */

/**
 * @typedef {{ id: string, title?: string, status?: Status, priority?: number, issue_type?: string, created_at?: number, updated_at?: number, closed_at?: number }} IssueLite
 */

/**
 * Compare by priority asc, then created_at asc, then id asc.
 *
 * @param {IssueLite} a
 * @param {IssueLite} b
 */
export function cmpPriorityThenCreated(a, b) {
  const pa = a.priority ?? 2;
  const pb = b.priority ?? 2;
  if (pa !== pb) {
    return pa - pb;
  }
  const ca = a.created_at ?? 0;
  const cb = b.created_at ?? 0;
  if (ca !== cb) {
    return ca < cb ? -1 : 1;
  }
  const ida = a.id;
  const idb = b.id;
  return ida < idb ? -1 : ida > idb ? 1 : 0;
}

/**
 * Compare by closed_at desc, then id asc for stability.
 *
 * @param {IssueLite} a
 * @param {IssueLite} b
 */
export function cmpClosedDesc(a, b) {
  const ca = a.closed_at ?? 0;
  const cb = b.closed_at ?? 0;
  if (ca !== cb) {
    return ca < cb ? 1 : -1;
  }
  const ida = a?.id;
  const idb = b?.id;
  return ida < idb ? -1 : ida > idb ? 1 : 0;
}

/**
 * Columns of the Issues list a person can sort by.
 *
 * @typedef {'id' | 'type' | 'title' | 'status' | 'assignee' | 'priority' | 'deps'} SortColumn
 */

/**
 * @typedef {{ column: SortColumn, direction: 'asc' | 'desc' }} SortSpec
 */

/** @type {readonly SortColumn[]} */
export const SORT_COLUMNS = [
  'id',
  'type',
  'title',
  'status',
  'assignee',
  'priority',
  'deps'
];

// Status sorts in workflow order, not by name: open comes before closed.
/** @type {readonly string[]} */
const STATUS_ORDER = [
  'open',
  'in_progress',
  'blocked',
  'deferred',
  'pinned',
  'hooked',
  'closed'
];

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
});

/**
 * The value a row sorts by in a column. `null` means the cell is empty.
 *
 * @param {IssueLite & { assignee?: string, dependency_count?: number, dependent_count?: number }} it
 * @param {SortColumn} column
 * @returns {string | number | number[] | null}
 */
function sortKey(it, column) {
  switch (column) {
    case 'id':
      return it.id || null;
    case 'type':
      return it.issue_type || null;
    case 'title':
      return it.title || null;
    case 'status': {
      if (!it.status) return null;
      const idx = STATUS_ORDER.indexOf(it.status);
      return idx < 0 ? STATUS_ORDER.length : idx;
    }
    case 'assignee':
      return it.assignee || null;
    case 'priority':
      return it.priority ?? 2;
    case 'deps':
      // What it waits on counts first, then what waits on it, as the cell reads.
      return [it.dependency_count || 0, it.dependent_count || 0];
  }
  return null;
}

/**
 * Compare two non-empty sort keys of the same column.
 *
 * @param {string | number | number[]} ka
 * @param {string | number | number[]} kb
 * @returns {number}
 */
function compareKeys(ka, kb) {
  if (Array.isArray(ka) && Array.isArray(kb)) {
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i]) return ka[i] - kb[i];
    }
    return 0;
  }
  if (typeof ka === 'number' && typeof kb === 'number') return ka - kb;
  return collator.compare(String(ka), String(kb));
}

/**
 * Build a comparator for a column and direction. Empty cells go last whichever
 * way the column runs, and ties fall back to the default order (priority, then
 * created, then id) so the list doesn't shuffle between renders.
 *
 * @param {SortSpec} spec
 * @returns {(a: any, b: any) => number}
 */
export function cmpByColumn(spec) {
  const sign = spec.direction === 'desc' ? -1 : 1;
  return (a, b) => {
    const ka = sortKey(a, spec.column);
    const kb = sortKey(b, spec.column);
    if (ka === null || kb === null) {
      if (ka !== kb) return ka === null ? 1 : -1;
    } else {
      const c = compareKeys(ka, kb);
      if (c !== 0) return sign * c;
    }
    return cmpPriorityThenCreated(a, b);
  };
}
