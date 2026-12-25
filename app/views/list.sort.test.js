import { beforeEach, describe, expect, test } from 'vitest';
import { createSubscriptionIssueStore } from '../data/subscription-issue-store.js';
import { createListView } from './list.js';

/**
 * Mount a list view over the given issues.
 *
 * @param {any[]} issues - Issues delivered as the initial snapshot.
 * @param {any} [store] - Optional state store double.
 * @param {(hash: string) => void} [navigate] - Optional navigation double.
 */
async function mountList(issues, store, navigate = undefined) {
  document.body.innerHTML = '<aside id="mount" class="panel"></aside>';
  const mount = /** @type {HTMLElement} */ (document.getElementById('mount'));
  const sub = createSubscriptionIssueStore('tab:issues');
  sub.applyPush({ type: 'snapshot', id: 'tab:issues', revision: 1, issues });
  const issue_stores = {
    snapshotFor: () => sub.snapshot().slice(),
    /** @param {() => void} fn */
    subscribe: (fn) => sub.subscribe(fn)
  };
  const view = createListView(
    mount,
    async () => [],
    navigate,
    store,
    undefined,
    issue_stores
  );
  await view.load();
  return { mount, view };
}

/**
 * Minimal store double holding the list filters.
 *
 * @param {any} filters
 */
function createTestStore(filters) {
  const state = { selected_id: null, view: 'issues', filters };
  return {
    getState: () => state,
    setState: () => {},
    subscribe: () => () => {}
  };
}

/**
 * Ids of the rendered rows, top to bottom.
 *
 * @param {HTMLElement} mount
 * @returns {string[]}
 */
function rowIds(mount) {
  return Array.from(mount.querySelectorAll('tr.issue-row')).map(
    (el) => el.getAttribute('data-issue-id') || ''
  );
}

/**
 * The header cell of a column, found by its label.
 *
 * @param {HTMLElement} mount
 * @param {string} label
 * @returns {HTMLTableCellElement}
 */
function header(mount, label) {
  const th = Array.from(mount.querySelectorAll('thead th')).find((el) =>
    (el.textContent || '').trim().startsWith(label)
  );
  return /** @type {HTMLTableCellElement} */ (th);
}

/**
 * Click a column header's sort button.
 *
 * @param {HTMLElement} mount
 * @param {string} label
 */
function clickHeader(mount, label) {
  const button = /** @type {HTMLButtonElement} */ (
    header(mount, label).querySelector('button')
  );
  button.click();
}

const ISSUES = [
  { id: 'UI-1', title: 'Beta', status: 'open', priority: 1, created_at: 1 },
  { id: 'UI-2', title: 'alpha', status: 'closed', priority: 0, closed_at: 5 },
  { id: 'UI-3', title: 'Gamma', status: 'blocked', priority: 2, created_at: 2 }
];

describe('views/list: sorting by column', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('without a sort the list keeps its default order and no header is marked', async () => {
    const { mount } = await mountList(ISSUES);

    expect(rowIds(mount)).toEqual(['UI-2', 'UI-1', 'UI-3']);
    for (const th of Array.from(mount.querySelectorAll('thead th'))) {
      expect(th.getAttribute('aria-sort')).toBe('none');
    }
  });

  test('a click sorts ascending, a second descending, a third goes back to the default', async () => {
    const { mount } = await mountList(ISSUES);

    clickHeader(mount, 'Title');
    expect(rowIds(mount)).toEqual(['UI-2', 'UI-1', 'UI-3']);
    expect(header(mount, 'Title').getAttribute('aria-sort')).toBe('ascending');

    clickHeader(mount, 'Title');
    expect(rowIds(mount)).toEqual(['UI-3', 'UI-1', 'UI-2']);
    expect(header(mount, 'Title').getAttribute('aria-sort')).toBe('descending');

    clickHeader(mount, 'Title');
    expect(rowIds(mount)).toEqual(['UI-2', 'UI-1', 'UI-3']);
    expect(header(mount, 'Title').getAttribute('aria-sort')).toBe('none');
  });

  test('clicking another column starts it ascending', async () => {
    const { mount } = await mountList(ISSUES);

    clickHeader(mount, 'Title');
    clickHeader(mount, 'Title');
    clickHeader(mount, 'Status');

    expect(rowIds(mount)).toEqual(['UI-1', 'UI-3', 'UI-2']);
    expect(header(mount, 'Status').getAttribute('aria-sort')).toBe('ascending');
    expect(header(mount, 'Title').getAttribute('aria-sort')).toBe('none');
  });

  test('every column header can sort', async () => {
    const { mount } = await mountList(ISSUES);

    const labels = Array.from(mount.querySelectorAll('thead th')).map((th) =>
      (th.textContent || '').trim()
    );
    expect(labels).toEqual([
      'ID',
      'Type',
      'Title',
      'Status',
      'Assignee',
      'Priority',
      'Deps'
    ]);
    for (const th of Array.from(mount.querySelectorAll('thead th'))) {
      expect(th.querySelector('button')).not.toBeNull();
    }
  });

  test('the sort survives a reload', async () => {
    const first = await mountList(ISSUES);
    clickHeader(first.mount, 'Priority');
    clickHeader(first.mount, 'Priority');
    first.view.destroy();

    const { mount } = await mountList(ISSUES);

    expect(rowIds(mount)).toEqual(['UI-3', 'UI-1', 'UI-2']);
    expect(header(mount, 'Priority').getAttribute('aria-sort')).toBe(
      'descending'
    );
  });

  test('a stored sort that makes no sense is ignored', async () => {
    window.localStorage.setItem(
      'beads-ui.list-sort',
      JSON.stringify({ column: 'nonsense', direction: 'sideways' })
    );

    const { mount } = await mountList(ISSUES);

    expect(rowIds(mount)).toEqual(['UI-2', 'UI-1', 'UI-3']);
  });

  test('the closed list keeps newest closed first until a header is picked', async () => {
    const closed = [
      { id: 'C-1', title: 'Ant', status: 'closed', closed_at: 1 },
      { id: 'C-2', title: 'Zed', status: 'closed', closed_at: 3 },
      { id: 'C-3', title: 'Moth', status: 'closed', closed_at: 2 }
    ];
    const store = createTestStore({ status: ['closed'], search: '', type: '' });
    const { mount } = await mountList(closed, store);

    expect(rowIds(mount)).toEqual(['C-2', 'C-3', 'C-1']);

    clickHeader(mount, 'Title');
    expect(rowIds(mount)).toEqual(['C-1', 'C-3', 'C-2']);
  });

  test('the sort applies to the filtered rows', async () => {
    const store = createTestStore({ status: [], search: 'a', type: '' });
    const { mount } = await mountList(ISSUES, store);

    clickHeader(mount, 'Title');
    clickHeader(mount, 'Title');

    // "Beta", "alpha" and "Gamma" all contain an "a".
    expect(rowIds(mount)).toEqual(['UI-3', 'UI-1', 'UI-2']);
  });

  test('Enter on a header sorts and opens no issue', async () => {
    /** @type {string[]} */
    const navigated = [];
    const { mount } = await mountList(ISSUES, undefined, (hash) =>
      navigated.push(hash)
    );
    const button = /** @type {HTMLButtonElement} */ (
      header(mount, 'Title').querySelector('button')
    );

    const ev = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true
    });
    button.dispatchEvent(ev);

    // The browser turns an Enter the page didn't cancel into a click.
    expect(ev.defaultPrevented).toBe(false);
    expect(navigated).toEqual([]);
  });
});
