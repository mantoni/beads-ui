import { html, render } from 'lit-html';
import { normalizeLabelFilter } from '../utils/label-filter.js';
import { debug } from '../utils/logging.js';

/**
 * Create the label picker shown in the header. It sets the label filter that
 * the Issues, Board and Epics views share.
 *
 * The labels come from the server (`list-labels`). They're fetched when the
 * picker mounts, when the workspace changes, and each time the picker takes
 * focus, which picks up labels added since. With no labels in the workspace
 * and no label picked, the picker renders nothing.
 *
 * @param {HTMLElement} mount_element
 * @param {{ getState: () => any, setState: (patch: any) => void, subscribe: (fn: (s: any) => void) => () => void }} store
 * @param {(type: string, payload?: unknown) => Promise<unknown>} send
 */
export function createLabelPicker(mount_element, store, send) {
  const log = debug('views:label-picker');
  /** @type {string[]} */
  let labels = [];
  /** @type {string} */
  let workspace_path = store.getState().workspace?.current?.path || '';

  async function loadLabels() {
    try {
      const result = await send('list-labels', {});
      labels = Array.isArray(result)
        ? result.filter((it) => typeof it === 'string')
        : [];
    } catch (err) {
      log('list-labels failed: %o', err);
      labels = [];
    }
    doRender();
  }

  /**
   * @param {Event} ev
   */
  function onChange(ev) {
    const select = /** @type {HTMLSelectElement} */ (ev.target);
    log('label %s', select.value || '(any)');
    store.setState({ filters: { label: select.value } });
  }

  function template() {
    const current = normalizeLabelFilter(store.getState().filters?.label);
    if (labels.length === 0 && current === '') {
      return html``;
    }
    // Keep a picked label listed when this workspace doesn't use it,
    // so the select shows what is filtering the views
    const options =
      current !== '' && !labels.includes(current)
        ? [current, ...labels]
        : labels;
    return html`
      <div class="label-picker">
        <select
          class="label-picker__select ${current === '' ? '' : 'is-active'}"
          @change=${onChange}
          @focus=${() => void loadLabels()}
          aria-label="Filter by label"
          title="Show only issues with this label"
        >
          <option value="" ?selected=${current === ''}>All labels</option>
          ${options.map(
            (label) => html`
              <option value=${label} ?selected=${label === current}>
                ${label}
              </option>
            `
          )}
        </select>
      </div>
    `;
  }

  function doRender() {
    render(template(), mount_element);
  }

  doRender();
  void loadLabels();
  const unsubscribe = store.subscribe((s) => {
    const next_path = s.workspace?.current?.path || '';
    if (next_path !== workspace_path) {
      workspace_path = next_path;
      void loadLabels();
      return;
    }
    doRender();
  });

  return {
    destroy() {
      unsubscribe();
      render(html``, mount_element);
    }
  };
}
