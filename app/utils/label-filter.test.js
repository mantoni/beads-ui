import { describe, expect, test } from 'vitest';
import {
  filterByLabel,
  matchesLabel,
  normalizeLabelFilter
} from './label-filter.js';

describe('utils/label-filter', () => {
  test('normalizes a non-string to any label', () => {
    const result = normalizeLabelFilter(['frontend']);

    expect(result).toBe('');
  });

  test('trims a persisted label', () => {
    const result = normalizeLabelFilter('  frontend ');

    expect(result).toBe('frontend');
  });

  test('passes every issue when the filter is empty', () => {
    const issue = { id: 'UI-1' };

    const result = matchesLabel(issue, '');

    expect(result).toBe(true);
  });

  test('passes an issue that has the label', () => {
    const issue = { id: 'UI-1', labels: ['backend', 'frontend'] };

    const result = matchesLabel(issue, 'frontend');

    expect(result).toBe(true);
  });

  test('rejects an issue without labels', () => {
    const issue = { id: 'UI-1' };

    const result = matchesLabel(issue, 'frontend');

    expect(result).toBe(false);
  });

  test('matches the whole label only', () => {
    const issue = { id: 'UI-1', labels: ['frontend-legacy'] };

    const result = matchesLabel(issue, 'frontend');

    expect(result).toBe(false);
  });

  test('keeps only issues with the label', () => {
    const issues = [
      { id: 'UI-1', labels: ['frontend'] },
      { id: 'UI-2', labels: ['backend'] },
      { id: 'UI-3' }
    ];

    const result = filterByLabel(issues, 'frontend');

    expect(result.map((it) => it.id)).toEqual(['UI-1']);
  });

  test('returns the same array when the filter is empty', () => {
    const issues = [{ id: 'UI-1' }];

    const result = filterByLabel(issues, '');

    expect(result).toBe(issues);
  });
});
