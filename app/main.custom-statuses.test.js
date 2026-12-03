import { beforeEach, describe, expect, test, vi } from 'vitest';
import { bootstrap } from './main.js';
import { setCustomStatuses } from './utils/status.js';
import { createWsClient } from './ws.js';

/**
 * Open the status dropdown and return the labels of its status checkboxes.
 *
 * @returns {string[]}
 */
function statusOptionLabels() {
  const dropdown = document.querySelectorAll('.filter-dropdown')[0];
  return Array.from(
    dropdown.querySelectorAll('.filter-dropdown__option--status')
  ).map((opt) => (opt.textContent || '').trim());
}

/**
 * Click the status checkbox with the given label in the status dropdown.
 *
 * @param {string} label - Visible label of the checkbox.
 */
function toggleStatus(label) {
  const dropdown = document.querySelectorAll('.filter-dropdown')[0];
  const trigger = /** @type {HTMLButtonElement} */ (
    dropdown.querySelector('.filter-dropdown__trigger')
  );
  trigger.click();
  const option = Array.from(
    dropdown.querySelectorAll('.filter-dropdown__option--status')
  ).find((opt) => (opt.textContent || '').trim() === label);
  const checkbox = /** @type {HTMLInputElement} */ (
    option?.querySelector('input[type="checkbox"]')
  );
  checkbox.click();
}

/**
 * Labels of the status checkboxes that are currently checked.
 *
 * @returns {string[]}
 */
function checkedStatusLabels() {
  const dropdown = document.querySelectorAll('.filter-dropdown')[0];
  return Array.from(
    dropdown.querySelectorAll('.filter-dropdown__option--status')
  )
    .filter((opt) => {
      const box = /** @type {HTMLInputElement|null} */ (
        opt.querySelector('input[type="checkbox"]')
      );
      return Boolean(box && box.checked);
    })
    .map((opt) => (opt.textContent || '').trim());
}

/**
 * The spec type of the most recent subscription request for a client id.
 *
 * @param {string} client_id
 * @returns {string}
 */
function lastSpecType(client_id) {
  const subs = calls.filter(
    (c) => c.type === 'subscribe-list' && c.payload?.id === client_id
  );
  return subs.length > 0 ? String(subs[subs.length - 1].payload.type) : '';
}

/**
 * Ids of the currently rendered rows.
 *
 * @returns {string[]}
 */
function rowIds() {
  return Array.from(document.querySelectorAll('#list-root tr.issue-row')).map(
    (el) => el.getAttribute('data-issue-id') || ''
  );
}

/**
 * Let queued microtasks (subscriptions, store notifications) settle.
 */
async function settle() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
  }
}

const CUSTOM_STATUSES = [
  { name: 'awaiting-owner', category: 'frozen' },
  { name: 'resolved', category: 'done' }
];

const ALL_ISSUES = [
  { id: 'A-1', title: 'open one', status: 'open', created_at: 10 },
  { id: 'W-1', title: 'waiting', status: 'awaiting-owner', created_at: 20 }
];

// Mock WS client to drive push envelopes and record RPCs
/** @type {{ type: string, payload: any }[]} */
const calls = [];
vi.mock('./ws.js', () => {
  /** @type {Record<string, (p: any) => void>} */
  const handlers = {};
  const singleton = {
    /**
     * @param {import('./protocol.js').MessageType} type
     * @param {any} payload
     */
    async send(type, payload) {
      calls.push({ type, payload });
      if (type === 'get-statuses') {
        return { custom_statuses: CUSTOM_STATUSES };
      }
      return null;
    },
    /**
     * @param {import('./protocol.js').MessageType} type
     * @param {(p: any) => void} handler
     */
    on(type, handler) {
      handlers[type] = handler;
      return () => {
        delete handlers[type];
      };
    },
    /**
     * Test helper: trigger a server event.
     *
     * @param {import('./protocol.js').MessageType} type
     * @param {any} payload
     */
    _trigger(type, payload) {
      if (handlers[type]) {
        handlers[type](payload);
      }
    },
    onConnection() {
      return () => {};
    },
    close() {},
    getState() {
      return 'open';
    }
  };
  return { createWsClient: () => singleton };
});

/**
 * Bootstrap the app on a route.
 *
 * @param {string} hash
 */
async function start(hash) {
  window.location.hash = hash;
  document.body.innerHTML = '<main id="app"></main>';
  bootstrap(/** @type {HTMLElement} */ (document.getElementById('app')));
  await settle();
}

describe('custom statuses (bd status.custom)', () => {
  /** @type {any} */
  let client;

  beforeEach(() => {
    calls.length = 0;
    window.localStorage.clear();
    setCustomStatuses([]);
    client = /** @type {any} */ (createWsClient());
  });

  test('requests the custom statuses on bootstrap', async () => {
    await start('#/issues');

    expect(calls.some((c) => c.type === 'get-statuses')).toBe(true);
  });

  test('offers custom statuses in the status filter, labelled from their names', async () => {
    await start('#/issues');

    expect(statusOptionLabels()).toEqual([
      'Open',
      'In progress',
      'Blocked',
      'Deferred',
      'Closed',
      'Pinned',
      'Awaiting owner',
      'Resolved'
    ]);
  });

  test('narrows the list to a selected custom status', async () => {
    await start('#/issues');

    toggleStatus('Awaiting owner');
    await settle();
    client._trigger('snapshot', {
      type: 'snapshot',
      id: 'tab:issues',
      revision: 1,
      issues: ALL_ISSUES
    });
    await settle();

    expect(lastSpecType('tab:issues')).toBe('all-issues');
    expect(rowIds()).toEqual(['W-1']);
  });

  test('subscribes to closed issues for a done custom status alone', async () => {
    await start('#/issues');

    toggleStatus('Resolved');
    await settle();

    expect(lastSpecType('tab:issues')).toBe('closed-issues');
  });

  test('keeps a persisted custom status filter across a reload', async () => {
    window.localStorage.setItem(
      'beads-ui.statuses',
      JSON.stringify(CUSTOM_STATUSES)
    );
    window.localStorage.setItem(
      'beads-ui.filters',
      JSON.stringify({ status: ['awaiting-owner'], search: '', type: '' })
    );

    await start('#/issues');

    expect(checkedStatusLabels()).toEqual(['Awaiting owner']);
  });

  test('remembers the custom statuses for the next page load', async () => {
    await start('#/issues');

    expect(
      JSON.parse(window.localStorage.getItem('beads-ui.statuses') || '[]')
    ).toEqual(CUSTOM_STATUSES);
  });

  test('subscribes the Board to the custom status issues', async () => {
    await start('#/board');

    expect(lastSpecType('tab:board:custom')).toBe('custom-status-issues');
  });
});
