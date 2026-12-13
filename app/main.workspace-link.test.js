import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { bootstrap } from './main.js';
import { createWsClient } from './ws.js';

// Mock WS client before importing the app. The mock lists two projects and
// tracks which one the server is on, so a link naming the other project must
// trigger a switch before any detail lookup. Replies to tab subscriptions can
// be held back, the way a slow `bd` call lags behind `set-workspace`.
/** @type {Array<{ type: string, payload: any }>} */
const calls = [];
/** @type {Array<() => void>} */
const held = [];
const server = { current: '/ws/b', hold_tabs: false };
vi.mock('./ws.js', () => {
  /** @type {Record<string, (p:any)=>void>} */
  const handlers = {};
  const singleton = {
    /**
     * @param {string} type
     * @param {any} payload
     */
    send(type, payload) {
      calls.push({ type, payload });
      if (type === 'list-workspaces') {
        return Promise.resolve({
          workspaces: [
            { path: '/ws/a', database: '/ws/a/.beads' },
            { path: '/ws/b', database: '/ws/b/.beads' }
          ],
          current: {
            root_dir: server.current,
            db_path: `${server.current}/.beads`
          }
        });
      }
      if (type === 'set-workspace') {
        const changed = payload.path !== server.current;
        server.current = payload.path;
        return Promise.resolve({
          workspace: {
            root_dir: payload.path,
            db_path: `${payload.path}/.beads`
          },
          changed
        });
      }
      if (
        type === 'subscribe-list' &&
        server.hold_tabs &&
        String(payload.id).startsWith('tab:')
      ) {
        return new Promise((resolve) => {
          held.push(() => resolve(null));
        });
      }
      return Promise.resolve(null);
    },
    /**
     * @param {string} type
     * @param {(p:any)=>void} handler
     */
    on(type, handler) {
      handlers[type] = handler;
      return () => {};
    },
    // Test helper
    /**
     * @param {string} type
     * @param {any} payload
     */
    _trigger(type, payload) {
      if (handlers[type]) handlers[type](payload);
    },
    close() {},
    getState() {
      return 'open';
    }
  };
  return { createWsClient: () => singleton };
});

/**
 * Flush pending promise continuations.
 */
async function flush(times = 50) {
  for (let i = 0; i < times; i += 1) {
    await Promise.resolve();
  }
}

/**
 * Start the app on a hash, with a mount for the workspace picker.
 *
 * @param {string} hash
 */
function start(hash) {
  window.location.hash = hash;
  document.body.innerHTML =
    '<header><div id="workspace-picker"></div></header><main id="app"></main>';
  bootstrap(/** @type {HTMLElement} */ (document.getElementById('app')));
}

/**
 * Answer the tab subscriptions held back so far.
 */
function releaseHeld() {
  for (const release of held.splice(0)) {
    release();
  }
}

/**
 * List what was sent for one subscription id, in order.
 *
 * @param {string} id
 */
function sentFor(id) {
  return calls
    .filter((c) => c.payload && c.payload.id === id)
    .map((c) => c.type);
}

/**
 * List everything sent, in order: subscriptions by their id, the rest by
 * message type.
 */
function sent() {
  return calls.map((c) =>
    c.type === 'subscribe-list' ? String(c.payload.id) : c.type
  );
}

/**
 * List the workspaces the app asked the server to switch to.
 */
function switches() {
  return calls
    .filter((c) => c.type === 'set-workspace')
    .map((c) => c.payload.path);
}

/**
 * Push a Ready column snapshot holding one issue.
 *
 * @param {string} [id]
 */
function pushReadyIssue(id = 'A-1') {
  /** @type {any} */ (createWsClient())._trigger('snapshot', {
    type: 'snapshot',
    id: 'tab:board:ready',
    revision: 1,
    issues: [{ id, title: 'Ready', priority: 1, updated_at: 1 }]
  });
}

// Every bootstrap adds window listeners. Remove them after each test so the
// app of one test does not answer the hash change of the next.
/** @type {Array<[string, any]>} */
const listeners = [];

beforeEach(() => {
  calls.length = 0;
  held.length = 0;
  server.current = '/ws/b';
  server.hold_tabs = false;
  window.localStorage.clear();
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (/** @type {string} */ type, /** @type {any} */ fn) => {
      listeners.push([type, fn]);
      add(type, fn);
    }
  );
});

afterEach(() => {
  for (const [type, fn] of listeners.splice(0)) {
    window.removeEventListener(type, fn);
  }
});

describe('workspace in deep link (mantoni/beads-ui#122)', () => {
  test('switches to the linked workspace before subscribing to the issue', async () => {
    start('#/board?issue=UI-2&workspace=/ws/a');
    await flush();

    // Exactly one detail lookup, and it runs after the switch, or the
    // issue is looked up on the wrong project and fails as "not found".
    expect(switches()).toEqual(['/ws/a']);
    expect(sentFor('detail:UI-2')).toEqual(['subscribe-list']);
    expect(sent().indexOf('detail:UI-2')).toBeGreaterThan(
      sent().indexOf('set-workspace')
    );
  });

  test('switches before subscribing when the link arrives as a hash change', async () => {
    start('#/board');
    await flush();
    calls.length = 0;

    window.location.hash = '#/board?issue=UI-2&workspace=/ws/a';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await flush();

    expect(switches()).toEqual(['/ws/a']);
    expect(sentFor('detail:UI-2')).toEqual(['subscribe-list']);
    expect(sent().indexOf('detail:UI-2')).toBeGreaterThan(
      sent().indexOf('set-workspace')
    );
  });

  test('saves the linked workspace as the preference', async () => {
    start('#/board?issue=UI-2&workspace=/ws/a');
    await flush();

    expect(window.localStorage.getItem('beads-ui.workspace')).toBe('/ws/a');
  });

  test('saves the linked workspace when the server is already on it', async () => {
    server.current = '/ws/a';
    window.localStorage.setItem('beads-ui.workspace', '/ws/b');

    start('#/board?issue=UI-2&workspace=/ws/a');
    await flush();

    expect(switches()).toEqual([]);
    expect(window.localStorage.getItem('beads-ui.workspace')).toBe('/ws/a');
    // The lists were subscribed on this workspace, so they are left alone.
    expect(sentFor('tab:board:ready')).toEqual(['subscribe-list']);
  });

  test('removes the workspace from the hash once it is applied', async () => {
    start('#/board?issue=UI-2&workspace=/ws/a');
    await flush();

    expect(window.location.hash).toBe('#/board?issue=UI-2');
  });

  test('matches a linked workspace with a trailing slash', async () => {
    start('#/board?issue=UI-2&workspace=/ws/a/');
    await flush();

    expect(switches()).toEqual(['/ws/a']);
  });

  test('keeps the workspace of a legacy issue link', async () => {
    start('#/issue/UI-2?workspace=/ws/a');
    await flush();

    expect(switches()).toEqual(['/ws/a']);
    expect(window.location.hash).toBe('#/issues?issue=UI-2');
  });

  test('ignores a linked workspace the server does not know', async () => {
    start('#/board?issue=UI-2&workspace=/ws/missing');
    await flush();

    expect(switches()).toEqual([]);
    // The issue lookup still runs against the current project.
    expect(sentFor('detail:UI-2')).toEqual(['subscribe-list']);
  });

  test('restores the saved workspace when the link names none', async () => {
    window.localStorage.setItem('beads-ui.workspace', '/ws/a');

    start('#/board?issue=UI-2');
    await flush();

    expect(switches()).toEqual(['/ws/a']);
    expect(sentFor('detail:UI-2')).toEqual(['subscribe-list']);
    expect(sent().indexOf('detail:UI-2')).toBeGreaterThan(
      sent().indexOf('set-workspace')
    );
  });
});

describe('workspace switch', () => {
  test('shows the linked board when the switch overtakes its subscriptions', async () => {
    server.hold_tabs = true;
    start('#/board?issue=UI-2&workspace=/ws/a');
    await flush();
    releaseHeld();
    await flush();

    pushReadyIssue();
    await flush();

    expect(document.querySelectorAll('#ready-col .board-card')).toHaveLength(1);
  });

  test('shows the saved board when the switch overtakes its subscriptions', async () => {
    server.hold_tabs = true;
    window.localStorage.setItem('beads-ui.workspace', '/ws/a');
    start('#/board');
    await flush();
    releaseHeld();
    await flush();

    pushReadyIssue();
    await flush();

    expect(document.querySelectorAll('#ready-col .board-card')).toHaveLength(1);
  });

  test('shows the board when no switch is needed', async () => {
    server.hold_tabs = true;
    server.current = '/ws/a';
    start('#/board?issue=UI-2&workspace=/ws/a');
    await flush();
    releaseHeld();
    await flush();

    pushReadyIssue();
    await flush();

    expect(document.querySelectorAll('#ready-col .board-card')).toHaveLength(1);
  });

  test('subscribes the issues list again after a switch that overtook it', async () => {
    server.hold_tabs = true;
    start('#/issues?workspace=/ws/a');
    await flush();

    releaseHeld();
    await flush();

    // The first subscription was answered for the previous workspace, so it
    // is dropped and the list is requested again from the new one.
    expect(sentFor('tab:issues')).toEqual([
      'subscribe-list',
      'unsubscribe-list',
      'subscribe-list'
    ]);
  });

  test('subscribes the lists again when another client already moved the server to the linked workspace', async () => {
    start('#/board');
    await flush();
    pushReadyIssue('B-1');
    await flush();
    // Another client moves the server. This tab is not told.
    server.current = '/ws/a';
    calls.length = 0;

    window.location.hash = '#/board?issue=UI-2&workspace=/ws/a';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await flush();

    // The server is already on the linked workspace, so no switch is sent,
    // and the lists of the previous workspace are still replaced.
    expect(switches()).toEqual([]);
    expect(sentFor('tab:board:ready')).toEqual([
      'unsubscribe-list',
      'subscribe-list'
    ]);
    expect(sentFor('detail:UI-2')).toEqual(['subscribe-list']);

    pushReadyIssue('A-1');
    await flush();

    const cards = document.querySelectorAll('#ready-col .board-card');
    expect(Array.from(cards, (c) => c.getAttribute('data-issue-id'))).toEqual([
      'A-1'
    ]);
  });

  test('keeps the open dialog subscribed after a switch', async () => {
    start('#/board?issue=UI-2');
    await flush();
    const select = /** @type {HTMLSelectElement} */ (
      document.querySelector('.workspace-picker__select')
    );

    select.value = '/ws/a';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();

    // Subscribed on load and again for the new workspace. An unsubscribe
    // for the same id would cancel the subscription just made.
    expect(sentFor('detail:UI-2')).toEqual([
      'subscribe-list',
      'subscribe-list'
    ]);
  });
});
