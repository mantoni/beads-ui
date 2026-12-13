import { describe, expect, test } from 'vitest';
import {
  createHashRouter,
  parseHash,
  parseView,
  parseWorkspace
} from './router.js';
import { createStore } from './state.js';

describe('router', () => {
  test('parseHash extracts id', () => {
    expect(parseHash('#/issues?issue=UI-5')).toBe('UI-5');
    expect(parseHash('#/issue/UI-5')).toBe('UI-5');
    expect(parseHash('#/anything')).toBeNull();
  });

  test('router updates store and gotoIssue updates hash', () => {
    document.body.innerHTML = '<div></div>';
    const store = createStore();
    const router = createHashRouter(store);
    router.start();

    window.location.hash = '#/issue/UI-10';
    // Trigger handler synchronously
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(store.getState().selected_id).toBe('UI-10');

    router.gotoIssue('UI-11');
    expect(window.location.hash).toBe('#/issues?issue=UI-11');
    router.stop();
  });

  test('parseWorkspace extracts workspace path', () => {
    expect(parseWorkspace('#/board?workspace=/a/b&issue=UI-5')).toBe('/a/b');
    expect(parseWorkspace('#/issues?issue=UI-5&workspace=/a/b')).toBe('/a/b');
    expect(parseWorkspace('#/epics?workspace=/a%20b')).toBe('/a b');
    expect(parseWorkspace('#/board?issue=UI-5')).toBeNull();
    expect(parseWorkspace('#/issue/UI-5')).toBeNull();
    expect(parseWorkspace('#/board?workspace=')).toBeNull();
    expect(parseWorkspace('')).toBeNull();
  });

  test('legacy rewrite keeps the workspace', () => {
    document.body.innerHTML = '<div></div>';
    const store = createStore();
    const router = createHashRouter(store);
    window.location.hash = '#/issue/UI-12?workspace=/a b';

    router.start();

    expect(window.location.hash).toBe(
      '#/issues?issue=UI-12&workspace=%2Fa%20b'
    );
    expect(parseWorkspace(window.location.hash)).toBe('/a b');
    router.stop();
  });

  test('parseView resolves from hash and defaults to issues', () => {
    expect(parseView('#/issues')).toBe('issues');
    expect(parseView('#/epics')).toBe('epics');
    expect(parseView('#/board')).toBe('board');
    expect(parseView('')).toBe('issues');
    expect(parseView('#/unknown')).toBe('issues');
  });
});
