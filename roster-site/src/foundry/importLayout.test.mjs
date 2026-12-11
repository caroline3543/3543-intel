import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('./rosterImportPrepare.css', import.meta.url), 'utf8');
const base = readFileSync(new URL('./rosterScreenshot.css', import.meta.url), 'utf8');

test('the importer’s fixed footer and sheet respect iPhone safe areas', () => {
  // Bottom (home indicator) and side insets on the action bar; top inset on the header.
  assert.match(base, /\.stage9-import-header\{[^}]*env\(safe-area-inset-top/);
  assert.match(base, /\.stage9-import-workspace \.stage9-action-footer\{[^}]*env\(safe-area-inset-bottom/);
  assert.match(css, /\.stage9-import-workspace \.ri-footer \{[^}]*env\(safe-area-inset-left[^}]*env\(safe-area-inset-right/);
  assert.match(css, /\.stage9-import-content:has\(\.ri-footer\) \{ padding-bottom: calc\(210px \+ env\(safe-area-inset-bottom/);
});

test('the Prepare stage adds no colours outside the importer’s existing palette', () => {
  const allowed = new Set(['#101a28', '#1b2a3b', '#22344a', '#34465a', '#40546a', '#eef4fc', '#a8b8ca', '#d9b778', '#8fd3ae', '#9db8ee',
    '#5b4f36', '#f3d9a4', '#f1b0b0', '#8a5a5a', '#e29a9a']);
  const used = [...css.toLowerCase().matchAll(/#[0-9a-f]{6}\b/g)].map(match => match[0]);
  assert.deepEqual([...new Set(used)].filter(color => !allowed.has(color)), []);
});

test('interactive controls in the Prepare stage keep a 44px minimum touch target', () => {
  assert.match(css, /\.ri-actions button[^{]*\{[^}]*min-height: 48px/);
  assert.match(css, /\.ri-disclosure > summary \{[^}]*min-height: 48px/);
});
