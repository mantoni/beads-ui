/**
 * @import { CustomStatus } from '../app/protocol.js'
 */
import { STATUSES } from '../app/protocol.js';
import { runBdJson } from './bd.js';
import { debug } from './logging.js';

const log = debug('statuses');

/**
 * How long a workspace's custom statuses are reused before `bd statuses` is
 * asked again. Short, so `bd config set status.custom` is picked up without
 * a restart, yet long enough that a burst of list refreshes shares one call.
 */
const CUSTOM_STATUSES_TTL_MS = 10_000;

/** @type {Map<string, { expires_at: number, value: Promise<CustomStatus[]> }>} */
const CACHE = new Map();

/**
 * Parse `bd statuses --json` output into the custom statuses it reports.
 *
 * Entries without a name, duplicates and names that shadow a built-in status
 * are dropped. A status configured without a category (bd's legacy format)
 * keeps an empty category.
 *
 * @param {unknown} value
 * @returns {CustomStatus[]}
 */
export function parseCustomStatuses(value) {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const raw = /** @type {{ custom_statuses?: unknown }} */ (value)
    .custom_statuses;
  if (!Array.isArray(raw)) {
    return [];
  }
  /** @type {CustomStatus[]} */
  const out = [];
  /** @type {Set<string>} */
  const seen = new Set(STATUSES);
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const any = /** @type {{ name?: unknown, category?: unknown }} */ (entry);
    const name = typeof any.name === 'string' ? any.name.trim() : '';
    if (name.length === 0 || seen.has(name)) {
      continue;
    }
    seen.add(name);
    const category = typeof any.category === 'string' ? any.category : '';
    out.push({ name, category });
  }
  return out;
}

/**
 * The custom statuses configured for a workspace (`status.custom`), as `bd
 * statuses --json` reports them. Resolves to an empty list when bd cannot
 * answer (e.g. a bd release without the `statuses` command), so callers fall
 * back to the built-in statuses.
 *
 * @param {{ cwd?: string }} [options]
 * @returns {Promise<CustomStatus[]>}
 */
export function getCustomStatuses(options = {}) {
  const key = options.cwd || '';
  const now = Date.now();
  const cached = CACHE.get(key);
  if (cached && cached.expires_at > now) {
    return cached.value;
  }
  const value = loadCustomStatuses(options.cwd);
  CACHE.set(key, { expires_at: now + CUSTOM_STATUSES_TTL_MS, value });
  return value;
}

/**
 * Forget cached custom statuses so the next lookup asks bd again.
 */
export function clearCustomStatusesCache() {
  CACHE.clear();
}

/**
 * @param {string | undefined} cwd
 * @returns {Promise<CustomStatus[]>}
 */
async function loadCustomStatuses(cwd) {
  try {
    const res = await runBdJson(['statuses', '--json'], { cwd });
    if (!res || res.code !== 0 || !('stdoutJson' in res)) {
      log('bd statuses failed code=%s', res?.code);
      return [];
    }
    return parseCustomStatuses(res.stdoutJson);
  } catch (err) {
    log('bd statuses threw: %o', err);
    return [];
  }
}
