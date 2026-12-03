import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createSubscriptionIssueStore } from '../data/subscription-issue-store.js';
import { setCustomStatuses } from '../utils/status.js';
import { createBoardView } from './board.js';

function createTestIssueStores() {
  /** @type {Map<string, any>} */
  const stores = new Map();
  /**
   * @param {string} id
   * @returns {any}
   */
  function getStore(id) {
    let s = stores.get(id);
    if (!s) {
      s = createSubscriptionIssueStore(id);
      stores.set(id, s);
    }
    return s;
  }
  return {
    getStore,
    /** @param {string} id */
    snapshotFor(id) {
      return getStore(id).snapshot().slice();
    },
    subscribe() {
      return () => {};
    }
  };
}

/**
 * @param {string} id
 * @param {string} status
 * @param {number} [priority]
 */
function issue(id, status, priority = 2) {
  return {
    id,
    title: id.toLowerCase(),
    status,
    priority,
    created_at: 1,
    updated_at: 1,
    issue_type: 'task'
  };
}

/**
 * Mount a Board fed with the given per-subscription snapshots.
 *
 * @param {Record<string, any[]>} snapshots
 */
async function mountBoard(snapshots) {
  document.body.innerHTML = '<div id="m"></div>';
  const mount = /** @type {HTMLElement} */ (document.getElementById('m'));
  const issue_stores = createTestIssueStores();
  for (const [id, issues] of Object.entries(snapshots)) {
    issue_stores
      .getStore(id)
      .applyPush({ type: 'snapshot', id, revision: 1, issues });
  }
  /** @type {Array<[string, unknown]>} */
  const calls = [];
  const view = createBoardView(
    mount,
    null,
    () => {},
    undefined,
    undefined,
    issue_stores,
    async (type, payload) => {
      calls.push([type, payload]);
      return null;
    }
  );
  await view.load();
  return { mount, calls };
}

/**
 * @param {HTMLElement} mount
 * @param {string} col_id
 */
function cardIds(mount, col_id) {
  return Array.from(mount.querySelectorAll(`#${col_id} .board-card .mono`)).map(
    (el) => el.textContent?.trim()
  );
}

describe('views/board custom status columns', () => {
  beforeEach(() => {
    setCustomStatuses([
      { name: 'awaiting-owner', category: 'frozen' },
      { name: 'paused', category: 'active' },
      { name: 'resolved', category: 'done' }
    ]);
  });

  afterEach(() => {
    setCustomStatuses([]);
  });

  test('renders a column per open custom status before Closed', async () => {
    const { mount } = await mountBoard({});

    const titles = Array.from(
      mount.querySelectorAll('.board-column__title-text')
    ).map((el) => el.textContent?.trim());

    expect(titles).toEqual([
      'Blocked',
      'Ready',
      'In Progress',
      'Awaiting owner',
      'Paused',
      'Closed'
    ]);
  });

  test('places each custom status issue in its own column', async () => {
    const { mount } = await mountBoard({
      'tab:board:custom': [
        issue('P-1', 'paused'),
        issue('W-2', 'awaiting-owner', 3),
        issue('W-1', 'awaiting-owner', 1)
      ]
    });

    expect(cardIds(mount, 'status-col-awaiting-owner')).toEqual(['W-1', 'W-2']);
    expect(cardIds(mount, 'status-col-paused')).toEqual(['P-1']);
  });

  test('keeps custom status issues out of Ready', async () => {
    const { mount } = await mountBoard({
      'tab:board:ready': [issue('R-1', 'open'), issue('P-1', 'paused')],
      'tab:board:custom': [issue('P-1', 'paused')]
    });

    expect(cardIds(mount, 'ready-col')).toEqual(['R-1']);
  });

  test('dropping on a custom status column sets that status', async () => {
    const { mount, calls } = await mountBoard({});
    const col = /** @type {HTMLElement} */ (
      mount.querySelector('#status-col-awaiting-owner')
    );
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', {
      value: {
        getData() {
          return 'R-1';
        }
      }
    });

    col.dispatchEvent(ev);
    await Promise.resolve();

    expect(calls).toEqual([
      ['update-status', { id: 'R-1', status: 'awaiting-owner' }]
    ]);
  });

  test('renders no custom columns without custom statuses', async () => {
    setCustomStatuses([]);

    const { mount } = await mountBoard({});

    expect(mount.querySelectorAll('.board-column').length).toBe(4);
  });
});
