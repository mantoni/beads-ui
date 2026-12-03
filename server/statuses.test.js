import { beforeEach, describe, expect, test, vi } from 'vitest';
import { runBdJson } from './bd.js';
import {
  clearCustomStatusesCache,
  getCustomStatuses,
  parseCustomStatuses
} from './statuses.js';

vi.mock('./bd.js', () => ({ runBdJson: vi.fn() }));

const BD_STATUSES = {
  built_in_statuses: [{ name: 'open', category: 'active' }],
  custom_statuses: [
    { name: 'awaiting-owner', category: 'frozen' },
    { name: 'resolved', category: 'done' }
  ]
};

describe('custom statuses from bd', () => {
  beforeEach(() => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockReset();
    clearCustomStatusesCache();
  });

  test('parses the custom statuses of `bd statuses --json`', () => {
    expect(parseCustomStatuses(BD_STATUSES)).toEqual([
      { name: 'awaiting-owner', category: 'frozen' },
      { name: 'resolved', category: 'done' }
    ]);
  });

  test('drops unnamed, duplicate and built-in-shadowing entries', () => {
    const parsed = parseCustomStatuses({
      custom_statuses: [
        { name: 'closed', category: 'done' },
        { category: 'wip' },
        { name: 'paused' },
        { name: 'paused', category: 'active' }
      ]
    });

    expect(parsed).toEqual([{ name: 'paused', category: '' }]);
  });

  test('returns no custom statuses for unexpected output', () => {
    expect(parseCustomStatuses(null)).toEqual([]);
    expect(parseCustomStatuses({ custom_statuses: 'x' })).toEqual([]);
  });

  test('asks bd for the workspace statuses', async () => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 0,
      stdoutJson: BD_STATUSES
    });

    const statuses = await getCustomStatuses({ cwd: '/ws' });

    expect(statuses.map((s) => s.name)).toEqual(['awaiting-owner', 'resolved']);
    expect(runBdJson).toHaveBeenCalledWith(['statuses', '--json'], {
      cwd: '/ws'
    });
  });

  test('reuses one bd call for repeated lookups in a workspace', async () => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 0,
      stdoutJson: BD_STATUSES
    });

    await getCustomStatuses({ cwd: '/ws' });
    await getCustomStatuses({ cwd: '/ws' });

    expect(runBdJson).toHaveBeenCalledTimes(1);
  });

  test('falls back to no custom statuses when bd fails', async () => {
    /** @type {import('vitest').Mock} */ (runBdJson).mockResolvedValue({
      code: 1,
      stdout: '',
      stderr: 'unknown command "statuses"'
    });

    const statuses = await getCustomStatuses({ cwd: '/ws' });

    expect(statuses).toEqual([]);
  });
});
