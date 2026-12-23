import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { createApp } from './app.js';
import { getConfig } from './config.js';

/**
 * Narrow to function type for basic checks.
 *
 * @param {unknown} value
 * @returns {value is Function}
 */
function isFunction(value) {
  return typeof value === 'function';
}

describe('server app wiring (no listen)', () => {
  test('createApp returns an express-like app', () => {
    const config = getConfig();
    const app = createApp(config);
    expect(isFunction(app.get)).toBe(true);
    expect(isFunction(app.use)).toBe(true);
  });

  test('index.html exists in configured app_dir', () => {
    const config = getConfig();
    const index_path = path.join(config.app_dir, 'index.html');
    expect(fs.existsSync(index_path)).toBe(true);
  });

  test('index.html links the favicon', () => {
    const config = getConfig();
    const index_html = fs.readFileSync(
      path.join(config.app_dir, 'index.html'),
      'utf8'
    );

    const has_link = index_html.includes(
      '<link rel="icon" type="image/svg+xml" href="./favicon.svg" />'
    );

    expect(has_link).toBe(true);
  });

  test('favicon.svg exists in configured app_dir', () => {
    const config = getConfig();

    const icon_path = path.join(config.app_dir, 'favicon.svg');

    expect(fs.existsSync(icon_path)).toBe(true);
  });

  test('package files include the favicon', () => {
    const package_json = JSON.parse(
      fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    );

    const files = package_json.files;

    expect(files).toContain('app/favicon.svg');
  });
});
