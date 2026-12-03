import { beforeEach, describe, expect, test, vi } from 'vitest';
import { runBdJson } from './bd.js';
import {
  fetchListForSubscription,
  mapSubscriptionToBdArgs
} from './list-adapters.js';
import { getCustomStatuses } from './statuses.js';

vi.mock('./bd.js', () => ({ runBdJson: vi.fn() }));
vi.mock('./statuses.js', () => ({ getCustomStatuses: vi.fn() }));

const CUSTOM_STATUSES = [
  { name: 'awaiting-owner', category: 'frozen' },
  { name: 'paused', category: 'active' },
  { name: 'resolved', category: 'done' }
];

describe('list adapters for subscription types', () => {
  beforeEach(() => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockReset();
    /** @type {import('vitest').Mock} */ (getCustomStatuses).mockResolvedValue(
      []
    );
  });

  test('all-issues names every open status when custom statuses exist', () => {
    const args = mapSubscriptionToBdArgs(
      { type: 'all-issues' },
      CUSTOM_STATUSES
    );

    expect(args).toEqual([
      'list',
      '--json',
      '--tree=false',
      '--status',
      'open,in_progress,blocked,deferred,pinned,hooked,awaiting-owner,paused',
      '--limit',
      '0'
    ]);
  });

  test('all-issues keeps the default list when every custom status is done', () => {
    const args = mapSubscriptionToBdArgs({ type: 'all-issues' }, [
      { name: 'resolved', category: 'done' }
    ]);

    expect(args).toEqual(['list', '--json', '--tree=false', '--limit', '0']);
  });

  test('closed-issues includes the done custom statuses', () => {
    const args = mapSubscriptionToBdArgs(
      { type: 'closed-issues' },
      CUSTOM_STATUSES
    );

    expect(args).toEqual([
      'list',
      '--json',
      '--tree=false',
      '--status',
      'closed,resolved',
      '--limit',
      '1000'
    ]);
  });

  test('custom-status-issues lists the open custom statuses', () => {
    const args = mapSubscriptionToBdArgs(
      { type: 'custom-status-issues' },
      CUSTOM_STATUSES
    );

    expect(args).toEqual([
      'list',
      '--json',
      '--tree=false',
      '--status',
      'awaiting-owner,paused',
      '--limit',
      '0'
    ]);
  });

  test('custom-status-issues selects nothing without open custom statuses', () => {
    const args = mapSubscriptionToBdArgs({ type: 'custom-status-issues' });

    expect(args).toBe(null);
  });

  test('fetches all-issues with the workspace custom statuses', async () => {
    /** @type {import('vitest').Mock} */ (getCustomStatuses).mockResolvedValue(
      CUSTOM_STATUSES
    );
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 0,
      stdoutJson: []
    });

    await fetchListForSubscription({ type: 'all-issues' }, { cwd: '/ws' });

    expect(getCustomStatuses).toHaveBeenCalledWith({ cwd: '/ws' });
    expect(
      /** @type {import('vitest').Mock} */ (runBdJson).mock.calls[0][0]
    ).toContain(
      'open,in_progress,blocked,deferred,pinned,hooked,awaiting-owner,paused'
    );
  });

  test('answers custom-status-issues without bd when none are configured', async () => {
    const res = await fetchListForSubscription({
      type: 'custom-status-issues'
    });

    expect(res).toEqual({ ok: true, items: [] });
    expect(runBdJson).not.toHaveBeenCalled();
  });

  test('mapSubscriptionToBdArgs returns args for all-issues', () => {
    const args = mapSubscriptionToBdArgs({ type: 'all-issues' });
    // `--limit 0` = unlimited; without it bd list truncates at its default 50
    expect(args).toEqual(['list', '--json', '--tree=false', '--limit', '0']);
  });

  test('mapSubscriptionToBdArgs returns args for epics', () => {
    const args = mapSubscriptionToBdArgs({ type: 'epics' });
    expect(args).toEqual(['epic', 'status', '--json']);
  });

  test('mapSubscriptionToBdArgs returns args for blocked-issues', () => {
    const args = mapSubscriptionToBdArgs({ type: 'blocked-issues' });
    // We choose dedicated subcommand mapping for blocked
    expect(args).toEqual(['blocked', '--json']);
  });

  test('mapSubscriptionToBdArgs returns args for ready-issues', () => {
    const args = mapSubscriptionToBdArgs({ type: 'ready-issues' });
    expect(args).toEqual(['ready', '--limit', '1000', '--json']);
  });

  test('mapSubscriptionToBdArgs returns args for in-progress-issues', () => {
    const args = mapSubscriptionToBdArgs({ type: 'in-progress-issues' });
    // `--limit 0` = unlimited; without it bd list truncates at its default 50
    expect(args).toEqual([
      'list',
      '--json',
      '--tree=false',
      '--status',
      'in_progress',
      '--limit',
      '0'
    ]);
  });

  test('mapSubscriptionToBdArgs returns args for closed-issues', () => {
    const args = mapSubscriptionToBdArgs({ type: 'closed-issues' });
    expect(args).toEqual([
      'list',
      '--json',
      '--tree=false',
      '--status',
      'closed',
      '--limit',
      '1000'
    ]);
  });

  test('mapSubscriptionToBdArgs returns args for status-blocked-issues', () => {
    const args = mapSubscriptionToBdArgs({ type: 'status-blocked-issues' });
    // `bd blocked` only reports dependency-blocked issues, so issues whose
    // stored status is `blocked` need their own list query.
    // `--limit 0` = unlimited; without it bd list truncates at its default 50
    expect(args).toEqual([
      'list',
      '--json',
      '--tree=false',
      '--status',
      'blocked',
      '--limit',
      '0'
    ]);
  });

  test('mapSubscriptionToBdArgs returns args for issue-detail', () => {
    const args = mapSubscriptionToBdArgs({
      type: 'issue-detail',
      params: { id: 'UI-123' }
    });
    expect(args).toEqual(['show', 'UI-123', '--json', '--include-dependents']);
  });

  test('fetchListForSubscription returns normalized items (Date.parse)', async () => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 0,
      stdoutJson: [
        {
          id: 'A-1',
          updated_at: '2024-01-01T00:00:00.000Z',
          closed_at: null,
          extra: 'x'
        },
        {
          id: 'A-2',
          updated_at: '2024-01-01T00:00:01.000Z',
          closed_at: '2024-01-01T00:00:05.000Z'
        },
        { id: 3, updated_at: 'not-a-date' }
      ]
    });
    const res = await fetchListForSubscription({ type: 'all-issues' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.items.length).toBe(3);
      expect(res.items[0]).toMatchObject({
        id: 'A-1',
        updated_at: Date.parse('2024-01-01T00:00:00.000Z'),
        closed_at: null
      });
      expect(res.items[1]).toMatchObject({
        id: 'A-2',
        updated_at: Date.parse('2024-01-01T00:00:01.000Z'),
        closed_at: Date.parse('2024-01-01T00:00:05.000Z')
      });
      // id coerced to string, closed_at defaults to null
      expect(res.items[2]).toMatchObject({
        id: '3',
        updated_at: 0,
        closed_at: null
      });
    }
  });

  test('forwards bd scheduling priority', async () => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 0,
      stdoutJson: []
    });

    await fetchListForSubscription(
      { type: 'all-issues' },
      { cwd: '/workspace', priority: 'background' }
    );

    expect(runBdJson).toHaveBeenCalledWith(
      ['list', '--json', '--tree=false', '--limit', '0'],
      { cwd: '/workspace', priority: 'background' }
    );
  });

  test('filters tombstoned epics', async () => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 0,
      stdoutJson: [
        {
          epic: {
            id: 'E-1',
            status: 'open',
            issue_type: 'epic',
            created_at: '2024-01-01T00:00:00.000Z',
            updated_at: '2024-01-01T00:00:00.000Z',
            closed_at: null
          },
          total_children: 1,
          closed_children: 0,
          eligible_for_close: false
        },
        {
          epic: {
            id: 'E-2',
            status: 'tombstone',
            issue_type: 'epic',
            created_at: '2024-01-01T00:00:00.000Z',
            updated_at: '2024-01-01T00:00:00.000Z',
            closed_at: null,
            deleted_at: '2024-02-01T00:00:00.000Z'
          },
          total_children: 0,
          closed_children: 0,
          eligible_for_close: false
        }
      ]
    });

    const res = await fetchListForSubscription({ type: 'epics' });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.items).toHaveLength(1);
      expect(res.items[0]).toMatchObject({
        id: 'E-1',
        status: 'open'
      });
    }
  });

  test('fetchListForSubscription surfaces bd error', async () => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 2,
      stderr: 'boom'
    });
    const res = await fetchListForSubscription({ type: 'all-issues' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('bd_error');
      expect(res.error.message).toContain('boom');
      expect(res.error.details && res.error.details.exit_code).toBe(2);
    }
  });

  test('fetchListForSubscription returns error for unknown type', async () => {
    const res = await fetchListForSubscription(
      /** @type {any} */ ({ type: 'unknown' })
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('bad_request');
      expect(res.error.message).toMatch(/Unknown subscription type/);
    }
  });
});
