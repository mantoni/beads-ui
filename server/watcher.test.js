import path from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { watchDb } from './watcher.js';

/** @type {{ dir: string, cb: (event: string, filename?: string) => void, w: { close: () => void } }[]} */
const watchers = [];
/**
 * The files that the mocked `node:fs` sees: path to content.
 *
 * @type {Map<string, string>}
 */
const fake_files = new Map();

/**
 * Replace `node:fs` with fake files, and with watchers that a test triggers by
 * hand.
 */
vi.mock('node:fs', () => {
  const watch = vi.fn((dir, _opts, cb) => {
    // Minimal event emitter interface for FSWatcher
    const handlers = /** @type {{ close: Array<() => void> }} */ ({
      close: []
    });
    const w = {
      close: () => handlers.close.forEach((fn) => fn())
    };
    watchers.push({ dir, cb, w });
    return /** @type {any} */ (w);
  });
  /**
   * Return the content of a fake file, or throw like a missing file does.
   *
   * @param {string} file_path
   */
  const readFileSync = (file_path) => {
    const content = fake_files.get(file_path);
    if (content === undefined) {
      throw new Error('ENOENT');
    }
    return content;
  };
  /**
   * A path is a directory when a fake file lies somewhere below it.
   *
   * @param {string} file_path
   */
  const statSync = (file_path) => ({
    isDirectory: () =>
      [...fake_files.keys()].some((key) => key.startsWith(file_path + path.sep))
  });
  const mocked = {
    watch,
    readFileSync,
    statSync,
    // only has to throw when the file is missing
    accessSync: readFileSync,
    constants: { F_OK: 0 }
  };
  return { default: mocked, ...mocked };
});

/**
 * Start each test without watchers and files, on a clock the test moves.
 */
beforeEach(() => {
  watchers.length = 0;
  fake_files.clear();
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('watchDb', () => {
  test('debounces rapid change events', () => {
    const calls = [];
    const handle = watchDb('/repo', () => calls.push(null), {
      debounce_ms: 100,
      explicit_db: '/repo/.beads/ui.db'
    });
    expect(watchers.length).toBe(1);
    const { cb } = watchers[0];

    // Fire multiple changes in quick succession
    cb('change', 'ui.db');
    cb('change', 'ui.db');
    cb('rename', 'ui.db');

    // Nothing yet until debounce passes
    expect(calls.length).toBe(0);
    vi.advanceTimersByTime(99);
    expect(calls.length).toBe(0);
    vi.advanceTimersByTime(1);
    expect(calls.length).toBe(1);

    // Cleanup
    handle.close();
  });

  test('ignores other filenames', () => {
    const calls = [];
    const handle = watchDb('/repo', () => calls.push(null), {
      debounce_ms: 50,
      explicit_db: '/repo/.beads/ui.db'
    });
    const { cb } = watchers[0];
    cb('change', 'something-else.db');
    vi.advanceTimersByTime(60);
    expect(calls.length).toBe(0);
    handle.close();
  });

  test('rebind attaches to new db path', () => {
    const calls = [];
    const handle = watchDb('/repo', () => calls.push(null), {
      debounce_ms: 50,
      explicit_db: '/repo/.beads/ui.db'
    });
    expect(watchers.length).toBe(1);
    const first = watchers[0];

    // Rebind to a different DB path
    handle.rebind({ explicit_db: '/other/.beads/alt.db' });

    // A new watcher is created
    expect(watchers.length).toBe(2);
    const second = watchers[1];

    // Old watcher should ignore new file name
    first.cb('change', 'ui.db');
    vi.advanceTimersByTime(60);
    expect(calls.length).toBe(0);

    // New watcher reacts
    second.cb('change', 'alt.db');
    vi.advanceTimersByTime(60);
    expect(calls.length).toBe(1);

    handle.close();
  });

  test('ignores changes during cooldown window', () => {
    const calls = [];
    const handle = watchDb('/repo', () => calls.push(null), {
      debounce_ms: 10,
      cooldown_ms: 100,
      explicit_db: '/repo/.beads/ui.db'
    });
    const { cb } = watchers[0];

    cb('change', 'ui.db');
    vi.advanceTimersByTime(10);
    expect(calls.length).toBe(1);

    cb('change', 'ui.db');
    vi.advanceTimersByTime(10);
    expect(calls.length).toBe(1);

    vi.advanceTimersByTime(100);
    cb('change', 'ui.db');
    vi.advanceTimersByTime(10);
    expect(calls.length).toBe(2);

    handle.close();
  });
});

/**
 * `bd` rewrites the manifest on reads too, so only its content tells whether
 * the database changed.
 */
describe('watchDb with embedded Dolt', () => {
  const root_dir = path.resolve('/dolt-repo');
  const beads_dir = path.join(root_dir, '.beads');
  const manifest_path = path.join(
    beads_dir,
    'embeddeddolt',
    'demo',
    '.dolt',
    'noms',
    'manifest'
  );

  /**
   * Create a workspace whose database is at its first root.
   */
  beforeEach(() => {
    vi.stubEnv('BEADS_DB', '');
    fake_files.set(
      path.join(beads_dir, 'metadata.json'),
      JSON.stringify({ dolt_mode: 'embedded', dolt_database: 'demo' })
    );
    fake_files.set(manifest_path, 'root-1');
  });

  /**
   * This was the endless loop: a read touched a file, which caused the next
   * read.
   */
  test('ignores reads that leave the database root unchanged', () => {
    const onChange = vi.fn();
    const handle = watchDb(root_dir, onChange);

    // every `bd show` writes this file
    watchers.forEach(({ cb }) => cb('change', 'last-touched'));
    vi.advanceTimersByTime(5000);

    expect(onChange).not.toHaveBeenCalled();
    handle.close();
  });

  /**
   * One write causes one refresh, however often the manifest is checked.
   */
  test('reports a changed database root once', () => {
    const onChange = vi.fn();
    const handle = watchDb(root_dir, onChange);

    fake_files.set(manifest_path, 'root-2');
    vi.advanceTimersByTime(5000);

    expect(onChange).toHaveBeenCalledTimes(1);
    handle.close();
  });

  /**
   * The cooldown may delay a change, but must not lose it.
   */
  test('reports a change made during the cooldown after it ends', () => {
    const onChange = vi.fn();
    const handle = watchDb(root_dir, onChange, {
      debounce_ms: 10,
      cooldown_ms: 100
    });
    fake_files.set(manifest_path, 'root-2');
    vi.advanceTimersByTime(10);

    fake_files.set(manifest_path, 'root-3');
    vi.advanceTimersByTime(90);
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20);

    expect(onChange).toHaveBeenCalledTimes(2);
    handle.close();
  });

  /**
   * `bd` replaces the file, so a check can fall in the moment it is missing.
   */
  test('keeps the last known root while the manifest is unreadable', () => {
    const onChange = vi.fn();
    const handle = watchDb(root_dir, onChange);

    fake_files.delete(manifest_path);
    vi.advanceTimersByTime(1000);
    fake_files.set(manifest_path, 'root-1');
    vi.advanceTimersByTime(1000);

    expect(onChange).not.toHaveBeenCalled();
    handle.close();
  });

  /**
   * A closed watcher must not leave its timer running.
   */
  test('stops checking after close', () => {
    const onChange = vi.fn();
    const handle = watchDb(root_dir, onChange);

    handle.close();
    fake_files.set(manifest_path, 'root-2');
    vi.advanceTimersByTime(5000);

    expect(onChange).not.toHaveBeenCalled();
  });

  /**
   * After switching workspaces, writes to the old one are of no interest.
   */
  test('stops checking the previous workspace after rebind', () => {
    const onChange = vi.fn();
    const handle = watchDb(root_dir, onChange);

    handle.rebind({ explicit_db: '/other/.beads/ui.db' });
    fake_files.set(manifest_path, 'root-2');
    vi.advanceTimersByTime(5000);

    expect(onChange).not.toHaveBeenCalled();
    handle.close();
  });
});
