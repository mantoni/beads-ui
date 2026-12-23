/**
 * Label filter shared by the Issues, Board and Epics views.
 *
 * The filter holds one label, or the empty string for "any label". It narrows
 * rows on the client: every list `bd` returns already includes each issue's
 * `labels`, so the subscriptions stay the same whichever label is picked.
 */

/**
 * Coerce a stored or persisted value to a label filter.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeLabelFilter(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim();
}

/**
 * Whether an issue passes the label filter. An empty filter passes everything.
 *
 * @param {object} issue
 * @param {string} label
 */
export function matchesLabel(issue, label) {
  if (label === '') {
    return true;
  }
  const labels = /** @type {{ labels?: unknown }} */ (issue).labels;
  return Array.isArray(labels) && labels.includes(label);
}

/**
 * Keep the issues that pass the label filter.
 *
 * @template {object} T
 * @param {T[]} issues
 * @param {string} label
 * @returns {T[]}
 */
export function filterByLabel(issues, label) {
  if (label === '') {
    return issues;
  }
  return issues.filter((it) => matchesLabel(it, label));
}
