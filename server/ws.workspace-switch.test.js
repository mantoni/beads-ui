import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { fetchListForSubscription } from './list-adapters.js';
import { registry } from './subscriptions.js';
import { handleMessage } from './ws.js';

vi.mock('./list-adapters.js', () => ({
  fetchListForSubscription: vi.fn()
}));

const mockedFetch = /** @type {import('vitest').Mock} */ (
  fetchListForSubscription
);
/** @type {string[]} */
const temp_dirs = [];

function createSocket() {
  return {
    sent: /** @type {string[]} */ ([]),
    readyState: 1,
    OPEN: 1,
    /** @param {string} msg */
    send(msg) {
      this.sent.push(String(msg));
    }
  };
}

function makeTempWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdui-switch-'));
  temp_dirs.push(dir);
  return dir;
}

function deferred() {
  /** @type {(value: any) => void} */
  let resolve = () => {};
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/**
 * @param {ReturnType<typeof createSocket>} sock
 * @param {string} req_id
 * @param {string} type
 * @param {Record<string, unknown>} payload
 */
function send(sock, req_id, type, payload) {
  return handleMessage(
    /** @type {any} */ (sock),
    Buffer.from(
      JSON.stringify({ id: req_id, type: /** @type {any} */ (type), payload })
    )
  );
}

/**
 * Issue ids of each snapshot sent for one subscription, in send order.
 *
 * @param {ReturnType<typeof createSocket>} sock
 * @param {string} client_id
 * @returns {string[][]}
 */
function snapshotsFor(sock, client_id) {
  return sock.sent
    .map((m) => JSON.parse(m))
    .filter((m) => m.type === 'snapshot' && m.payload.id === client_id)
    .map((m) => m.payload.issues.map((/** @type {any} */ it) => it.id));
}

afterEach(() => {
  registry.clear();
  mockedFetch.mockReset();
  for (const dir of temp_dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('workspace switch while a list subscription loads', () => {
  test('a list loaded for a workspace no longer selected is not sent; the selected one is', async () => {
    const hub = makeTempWorkspace();
    const other = makeTempWorkspace();
    const sock = createSocket();
    await send(sock, 'ws-hub', 'set-workspace', { path: hub });

    const hub_list = deferred();
    mockedFetch.mockImplementation(
      async (/** @type {any} */ _spec, /** @type {any} */ options) =>
        options && options.cwd === hub
          ? hub_list.promise
          : {
              ok: true,
              items: [{ id: 'tp-1', updated_at: 1, closed_at: null }]
            }
    );

    // The page subscribes on load; the hub list is slow to load.
    const late = send(sock, 'sub-1', 'subscribe-list', {
      id: 'tab:issues',
      type: 'all-issues'
    });
    // The user picks another project before it arrives, and the client
    // subscribes again for it.
    await send(sock, 'ws-other', 'set-workspace', { path: other });
    await send(sock, 'sub-2', 'subscribe-list', {
      id: 'tab:issues',
      type: 'all-issues'
    });
    // Now the hub list arrives.
    hub_list.resolve({
      ok: true,
      items: [{ id: 'hub-1', updated_at: 1, closed_at: null }]
    });
    await late;

    const snapshots = snapshotsFor(sock, 'tab:issues');
    expect(snapshots.length).toBeGreaterThan(0);
    expect(snapshots.flat()).not.toContain('hub-1');
    expect(snapshots[snapshots.length - 1]).toEqual(['tp-1']);
  });
});
