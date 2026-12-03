import { beforeEach, describe, expect, test, vi } from 'vitest';
import { runBd, runBdJson } from './bd.js';
import { getCustomStatuses } from './statuses.js';
import { handleMessage } from './ws.js';

vi.mock('./bd.js', () => ({ runBdJson: vi.fn(), runBd: vi.fn() }));
vi.mock('./statuses.js', () => ({ getCustomStatuses: vi.fn() }));

const CUSTOM_STATUSES = [
  { name: 'awaiting-owner', category: 'frozen' },
  { name: 'resolved', category: 'done' }
];

beforeEach(() => {
  /** @type {import('vitest').Mock} */ (runBd).mockReset();
  /** @type {import('vitest').Mock} */ (runBdJson).mockReset();
  /** @type {import('vitest').Mock} */ (getCustomStatuses).mockResolvedValue(
    CUSTOM_STATUSES
  );
});

function makeStubSocket() {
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

/**
 * Send one request and return the last reply.
 *
 * @param {{ id: string, type: string, payload?: unknown }} req
 */
async function request(req) {
  const ws = makeStubSocket();
  await handleMessage(
    /** @type {any} */ (ws),
    Buffer.from(JSON.stringify(req))
  );
  return JSON.parse(ws.sent[ws.sent.length - 1]);
}

describe('ws custom statuses', () => {
  test('get-statuses replies with the workspace custom statuses', async () => {
    const reply = await request({ id: 'r1', type: 'get-statuses' });

    expect(reply.ok).toBe(true);
    expect(reply.payload).toEqual({ custom_statuses: CUSTOM_STATUSES });
  });

  test('update-status sets a custom status', async () => {
    /** @type {import('vitest').Mock} */ (runBd).mockResolvedValueOnce({
      code: 0,
      stdout: '',
      stderr: ''
    });
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValueOnce({
      code: 0,
      stdoutJson: { id: 'UI-7', status: 'awaiting-owner' }
    });

    const reply = await request({
      id: 'r2',
      type: 'update-status',
      payload: { id: 'UI-7', status: 'awaiting-owner' }
    });

    expect(reply.ok).toBe(true);
    expect(
      /** @type {import('vitest').Mock} */ (runBd).mock.calls[0][0]
    ).toEqual(['update', 'UI-7', '--status', 'awaiting-owner']);
  });

  test('update-status rejects a status the workspace does not configure', async () => {
    const reply = await request({
      id: 'r3',
      type: 'update-status',
      payload: { id: 'UI-7', status: 'in_review' }
    });

    expect(reply.ok).toBe(false);
    expect(reply.error.message).toContain("'awaiting-owner'");
    expect(runBd).not.toHaveBeenCalled();
  });
});
