import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  FILTERABLE_STATUSES,
  SETTABLE_STATUSES,
  STATUSES,
  filterableStatuses,
  getCustomStatuses,
  isDoneStatus,
  isEditableStatus,
  isSettableStatus,
  normalizeStatusFilters,
  openCustomStatuses,
  setCustomStatuses,
  statusLabel,
  statusOptions
} from './status.js';

describe('utils/status custom statuses', () => {
  beforeEach(() => {
    setCustomStatuses([
      { name: 'awaiting-owner', category: 'frozen' },
      { name: 'resolved', category: 'done' }
    ]);
  });

  afterEach(() => {
    setCustomStatuses([]);
  });

  test('labels a custom status from its name', () => {
    expect(statusLabel('awaiting-owner')).toBe('Awaiting owner');
  });

  test('ignores entries without a name or shadowing a built-in status', () => {
    setCustomStatuses([
      { name: 'open', category: 'active' },
      { category: 'wip' },
      { name: 'paused', category: 'active' }
    ]);

    expect(getCustomStatuses()).toEqual([
      { name: 'paused', category: 'active' }
    ]);
  });

  test('reports whether the registered statuses changed', () => {
    const same = setCustomStatuses([
      { name: 'awaiting-owner', category: 'frozen' },
      { name: 'resolved', category: 'done' }
    ]);

    const changed = setCustomStatuses([]);

    expect([same, changed]).toEqual([false, true]);
  });

  test('offers custom statuses after the built-in filter statuses', () => {
    expect(filterableStatuses()).toEqual([
      ...FILTERABLE_STATUSES,
      'awaiting-owner',
      'resolved'
    ]);
  });

  test('offers custom statuses in the status editor', () => {
    expect(statusOptions('open')).toEqual([
      ...SETTABLE_STATUSES,
      'awaiting-owner',
      'resolved'
    ]);
  });

  test('lets a human set a custom status but not a machine-managed one', () => {
    expect(isEditableStatus('awaiting-owner')).toBe(true);
    expect(isEditableStatus('open')).toBe(true);
    expect(isEditableStatus('hooked')).toBe(false);
    expect(isEditableStatus('in_review')).toBe(false);
  });

  test('keeps a registered custom status in a status filter', () => {
    expect(normalizeStatusFilters(['awaiting-owner', 'bogus'])).toEqual([
      'awaiting-owner'
    ]);
  });

  test('treats a done custom status as finished', () => {
    expect(isDoneStatus('resolved')).toBe(true);
    expect(isDoneStatus('closed')).toBe(true);
    expect(isDoneStatus('awaiting-owner')).toBe(false);
  });

  test('lists the custom statuses that are not done', () => {
    expect(openCustomStatuses()).toEqual(['awaiting-owner']);
  });
});

describe('utils/status', () => {
  test('STATUSES lists every bd status in canonical order', () => {
    expect(STATUSES).toEqual([
      'open',
      'in_progress',
      'blocked',
      'deferred',
      'closed',
      'pinned',
      'hooked'
    ]);
  });

  test('SETTABLE_STATUSES omits the machine-managed statuses', () => {
    expect(SETTABLE_STATUSES).toEqual([
      'open',
      'in_progress',
      'blocked',
      'deferred',
      'closed'
    ]);
    expect(SETTABLE_STATUSES).not.toContain('pinned');
    expect(SETTABLE_STATUSES).not.toContain('hooked');
    for (const s of SETTABLE_STATUSES) {
      expect(STATUSES).toContain(s);
    }
  });

  test('labels every known status', () => {
    const labels = [
      ['open', 'Open'],
      ['in_progress', 'In progress'],
      ['blocked', 'Blocked'],
      ['deferred', 'Deferred'],
      ['closed', 'Closed'],
      ['pinned', 'Pinned'],
      ['hooked', 'Hooked']
    ];
    for (const [status, label] of labels) {
      expect(statusLabel(status)).toBe(label);
    }
  });

  test('titleizes unknown statuses instead of masquerading as Open', () => {
    expect(statusLabel('in_review')).toBe('In review');
    expect(statusLabel('wibble')).toBe('Wibble');
  });

  test('reports missing status as Unknown, never Open', () => {
    expect(statusLabel('')).toBe('Unknown');
    expect(statusLabel(null)).toBe('Unknown');
    expect(statusLabel(undefined)).toBe('Unknown');
  });

  test('statusOptions offers the settable statuses', () => {
    expect(statusOptions('open')).toEqual(SETTABLE_STATUSES);
    expect(statusOptions('')).toEqual(SETTABLE_STATUSES);
    expect(statusOptions(undefined)).toEqual(SETTABLE_STATUSES);
  });

  test('statusOptions appends a current status outside the settable set', () => {
    expect(statusOptions('pinned')).toEqual([...SETTABLE_STATUSES, 'pinned']);
    expect(statusOptions('hooked')).toEqual([...SETTABLE_STATUSES, 'hooked']);
  });

  test('isSettableStatus gates exactly the human-settable statuses', () => {
    /** @type {readonly string[]} */
    const settable = SETTABLE_STATUSES;
    for (const s of STATUSES) {
      expect(isSettableStatus(s)).toBe(settable.includes(s));
    }
    expect(isSettableStatus('pinned')).toBe(false);
    expect(isSettableStatus('hooked')).toBe(false);
    expect(isSettableStatus('in_review')).toBe(false);
    expect(isSettableStatus('')).toBe(false);
  });
});
