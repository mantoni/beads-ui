import { describe, expect, test } from 'vitest';
import { cmpByColumn } from './sort.js';

/**
 * Ids in the order a column sort leaves them.
 *
 * @param {any[]} issues
 * @param {import('./sort.js').SortSpec} spec
 * @returns {string[]}
 */
function idsSorted(issues, spec) {
  return issues
    .slice()
    .sort(cmpByColumn(spec))
    .map((it) => it.id);
}

describe('cmpByColumn', () => {
  test('sorts ids in natural order, so 9 comes before 10', () => {
    const issues = [{ id: 'bd-10' }, { id: 'bd-9' }, { id: 'bd-100' }];

    expect(idsSorted(issues, { column: 'id', direction: 'asc' })).toEqual([
      'bd-9',
      'bd-10',
      'bd-100'
    ]);
  });

  test('sorts titles ignoring case, and reverses them for desc', () => {
    const issues = [
      { id: 'a', title: 'banana' },
      { id: 'b', title: 'Apple' },
      { id: 'c', title: 'cherry' }
    ];

    expect(idsSorted(issues, { column: 'title', direction: 'asc' })).toEqual([
      'b',
      'a',
      'c'
    ]);
    expect(idsSorted(issues, { column: 'title', direction: 'desc' })).toEqual([
      'c',
      'a',
      'b'
    ]);
  });

  test('sorts status in workflow order, not by name', () => {
    const issues = [
      { id: 'a', status: 'closed' },
      { id: 'b', status: 'blocked' },
      { id: 'c', status: 'open' },
      { id: 'd', status: 'in_progress' }
    ];

    expect(idsSorted(issues, { column: 'status', direction: 'asc' })).toEqual([
      'c',
      'd',
      'b',
      'a'
    ]);
  });

  test('puts empty cells last whichever way the column runs', () => {
    const issues = [
      { id: 'a', assignee: 'zoe' },
      { id: 'b' },
      { id: 'c', assignee: 'amy' }
    ];

    expect(idsSorted(issues, { column: 'assignee', direction: 'asc' })).toEqual(
      ['c', 'a', 'b']
    );
    expect(
      idsSorted(issues, { column: 'assignee', direction: 'desc' })
    ).toEqual(['a', 'c', 'b']);
  });

  test('breaks ties by the default order: priority, then created, then id', () => {
    const issues = [
      { id: 'c', issue_type: 'task', priority: 1, created_at: 1 },
      { id: 'b', issue_type: 'task', priority: 0, created_at: 2 },
      { id: 'a', issue_type: 'task', priority: 0, created_at: 1 }
    ];

    expect(idsSorted(issues, { column: 'type', direction: 'asc' })).toEqual([
      'a',
      'b',
      'c'
    ]);
    // The tie-break doesn't reverse with the column.
    expect(idsSorted(issues, { column: 'type', direction: 'desc' })).toEqual([
      'a',
      'b',
      'c'
    ]);
  });

  test('sorts priority numerically, treating a missing one as P2', () => {
    const issues = [
      { id: 'a', priority: 3 },
      { id: 'b' },
      { id: 'c', priority: 0 }
    ];

    expect(
      idsSorted(issues, { column: 'priority', direction: 'desc' })
    ).toEqual(['a', 'b', 'c']);
  });

  test('sorts deps by what an issue waits on, then by what waits on it', () => {
    const issues = [
      { id: 'a', dependency_count: 1, dependent_count: 0 },
      { id: 'b', dependency_count: 0, dependent_count: 5 },
      { id: 'c', dependency_count: 1, dependent_count: 2 },
      { id: 'd' }
    ];

    expect(idsSorted(issues, { column: 'deps', direction: 'asc' })).toEqual([
      'd',
      'b',
      'a',
      'c'
    ]);
  });
});
