import fs from 'node:fs';
import path from 'node:path';
import { findEmbeddedDoltManifest, resolveWorkspaceDatabase } from './db.js';
import { debug } from './logging.js';

/**
 * Watch the resolved workspace database target and invoke a callback after a
 * debounce window.
 *
 * For SQLite workspaces this watches the DB file's parent directory and filters
 * by file name. For embedded Dolt this compares the content of the database
 * manifest, because `bd` touches files in `.beads` even when it only reads. For
 * other backends this watches the workspace `.beads` directory.
 *
 * With embedded Dolt, `debounce_ms` is the time between two checks.
 *
 * @param {string} root_dir - Project root directory (starting point for resolution).
 * @param {() => void} onChange - Called when changes are detected.
 * @param {{ debounce_ms?: number, cooldown_ms?: number, explicit_db?: string }} [options]
 * @returns {{ close: () => void, rebind: (opts?: { root_dir?: string, explicit_db?: string }) => void, path: string }}
 */
export function watchDb(root_dir, onChange, options = {}) {
  const debounce_ms = options.debounce_ms ?? 250;
  const cooldown_ms = options.cooldown_ms ?? 1000;
  const log = debug('watcher');

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {fs.FSWatcher | undefined} */
  let watcher;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let manifest_timer;
  let cooldown_until = 0;
  let current_path = '';
  let current_dir = '';
  let current_file = '';

  /**
   * Schedule the debounced onChange callback.
   */
  const schedule = () => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      onChange();
      cooldown_until = Date.now() + cooldown_ms;
    }, debounce_ms);
    timer.unref();
  };

  /**
   * Call onChange when the content of a Dolt manifest changes. A change made
   * during the cooldown is reported once the cooldown is over.
   *
   * @param {string} manifest_path
   */
  const watchManifest = (manifest_path) => {
    let last_manifest = readManifest(manifest_path);
    manifest_timer = setInterval(() => {
      if (Date.now() < cooldown_until) {
        return;
      }
      const manifest = readManifest(manifest_path);
      if (manifest === null || manifest === last_manifest) {
        return;
      }
      last_manifest = manifest;
      log('dolt manifest changed');
      onChange();
      cooldown_until = Date.now() + cooldown_ms;
    }, debounce_ms);
    manifest_timer.unref();
  };

  /**
   * Attach a watcher to the directory containing the resolved DB path.
   *
   * @param {string} base_dir
   * @param {string | undefined} explicit_db
   */
  const bind = (base_dir, explicit_db) => {
    const resolved = resolveWorkspaceDatabase({ cwd: base_dir, explicit_db });
    current_path = resolved.path;
    if (pathIsDirectory(current_path)) {
      current_dir = current_path;
      current_file = '';
    } else {
      current_dir = path.dirname(current_path);
      current_file = path.basename(current_path);
    }
    if (!resolved.exists) {
      log(
        'resolved workspace database missing: %s – Hint: set --db, export BEADS_DB, or run `bd init` in your workspace.',
        current_path
      );
    }

    const manifest_path =
      resolved.source === 'metadata'
        ? findEmbeddedDoltManifest(current_dir)
        : null;
    if (manifest_path) {
      watchManifest(manifest_path);
      return;
    }

    // (Re)create watcher
    try {
      watcher = fs.watch(
        current_dir,
        { persistent: true },
        (event_type, filename) => {
          if (current_file && filename && String(filename) !== current_file) {
            return;
          }
          if (event_type === 'change' || event_type === 'rename') {
            if (Date.now() < cooldown_until) {
              return;
            }
            log('fs %s %s', event_type, filename || '');
            schedule();
          }
        }
      );
    } catch (err) {
      log('unable to watch directory %s %o', current_dir, err);
    }
  };

  // initial bind
  bind(root_dir, options.explicit_db);

  return {
    get path() {
      return current_path;
    },
    /**
     * Stop watching and drop a change that was not reported yet.
     */
    close() {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      clearInterval(manifest_timer);
      watcher?.close();
    },
    /**
     * Re-resolve and reattach watcher when root_dir or explicit_db changes.
     *
     * @param {{ root_dir?: string, explicit_db?: string }} [opts]
     */
    rebind(opts = {}) {
      const next_root = opts.root_dir ? String(opts.root_dir) : root_dir;
      const next_explicit = opts.explicit_db ?? options.explicit_db;
      const next_resolved = resolveWorkspaceDatabase({
        cwd: next_root,
        explicit_db: next_explicit
      });
      const next_path = next_resolved.path;
      if (next_path !== current_path) {
        // swap watcher
        clearInterval(manifest_timer);
        watcher?.close();
        cooldown_until = 0;
        bind(next_root, next_explicit);
      }
    }
  };
}

/**
 * @param {string} file_path
 */
function pathIsDirectory(file_path) {
  try {
    return fs.statSync(file_path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Read a Dolt manifest, which `bd` may be replacing at this moment.
 *
 * @param {string} manifest_path
 * @returns {string | null} The content, or null while it can't be read.
 */
function readManifest(manifest_path) {
  try {
    return fs.readFileSync(manifest_path, 'utf8');
  } catch {
    return null;
  }
}
