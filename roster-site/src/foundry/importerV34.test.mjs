import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('./importerV34.css', import.meta.url), 'utf8');
const tokens = JSON.parse(readFileSync(new URL('../../../docs/importer-v34/tokens.json', import.meta.url), 'utf8'));

test('V3.4 stylesheet declares exactly the token colours and uses no others', () => {
  const declared = Object.fromEntries([...css.matchAll(/--v-(canvas|surface|primary|confirmed|substitute|text|secondary|divider):\s*(#[0-9A-Fa-f]{6})/g)].map(match => [match[1], match[2].toUpperCase()]));
  assert.deepEqual(declared, Object.fromEntries(Object.entries(tokens.colors).map(([name, value]) => [name, value.toUpperCase()])));
  const used = new Set([...css.matchAll(/#[0-9a-f]{6}\b/gi)].map(match => match[0].toUpperCase()));
  assert.deepEqual([...used].filter(color => !Object.values(tokens.colors).map(value => value.toUpperCase()).includes(color)), []);
});

test('every font size the V3.4 stylesheet sets belongs to the token scale', () => {
  const allowed = new Set(Object.values(tokens.fontPx));
  const sizes = [...css.matchAll(/font-size:\s*(\d+)px/g)].map(match => Number(match[1]));
  // 16px is the input size that stops iOS zooming into fields; it is the one deliberate addition.
  assert.deepEqual([...new Set(sizes)].filter(size => !allowed.has(size) && size !== 16), []);
});

test('layout contract: 16px gutter, 760px measure, 44px targets, safe-area footer', () => {
  assert.match(css, /--v-pad-l: max\(16px,[^;]*760px\) \/ 2 \+ 16px\)/);
  assert.match(css, /\.stage9-action-footer \{[^}]*padding: 12px var\(--v-pad-r\) calc\(12px \+ env\(safe-area-inset-bottom/);
  assert.match(css, /button, [^{]*select \{[^}]*min-height: 44px/);
  assert.match(css, /text-size-adjust: 100%/);
  assert.doesNotMatch(css, /user-scalable|maximum-scale/);
});
