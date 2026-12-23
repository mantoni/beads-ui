import { describe, expect, test, vi } from 'vitest';
import { createStore } from '../state.js';
import { createLabelPicker } from './label-picker.js';

/**
 * Mount a picker whose `list-labels` request answers with `labels`.
 *
 * @param {string[]} labels
 * @param {string} [label] - Label filter to start with
 */
async function setup(labels, label = '') {
  document.body.innerHTML = '<div id="m"></div>';
  const mount = /** @type {HTMLElement} */ (document.getElementById('m'));
  const store = createStore({
    filters: { status: [], search: '', type: '', label }
  });
  const send = vi.fn(async () => labels);
  const picker = createLabelPicker(mount, store, send);
  await Promise.resolve();
  await Promise.resolve();
  return { mount, store, send, picker };
}

/**
 * @param {HTMLElement} mount
 */
function optionValues(mount) {
  return Array.from(mount.querySelectorAll('option')).map((o) => o.value);
}

describe('views/label-picker', () => {
  test('requests the labels on mount', async () => {
    const { send } = await setup(['frontend']);

    expect(send).toHaveBeenCalledWith('list-labels', {});
  });

  test('offers any label and each label', async () => {
    const { mount } = await setup(['backend', 'frontend']);

    expect(optionValues(mount)).toEqual(['', 'backend', 'frontend']);
  });

  test('renders nothing when the workspace has no labels', async () => {
    const { mount } = await setup([]);

    expect(mount.querySelector('select')).toBeNull();
  });

  test('sets the label filter on change', async () => {
    const { mount, store } = await setup(['backend', 'frontend']);
    const select = /** @type {HTMLSelectElement} */ (
      mount.querySelector('select')
    );

    select.value = 'frontend';
    select.dispatchEvent(new Event('change'));

    expect(store.getState().filters.label).toBe('frontend');
  });

  test('keeps a picked label the workspace does not use', async () => {
    const { mount } = await setup(['backend'], 'frontend');

    expect(optionValues(mount)).toEqual(['', 'frontend', 'backend']);
  });

  test('requests the labels again when the workspace changes', async () => {
    const { store, send } = await setup(['frontend']);

    store.setState({ workspace: { current: { path: '/b', database: '' } } });

    expect(send).toHaveBeenCalledTimes(2);
  });
});
