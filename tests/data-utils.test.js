import test from 'node:test';
import assert from 'node:assert/strict';
import { executeOperation, listOperations } from '../tgcloud/lib/operation-registry.js';

test('registry exposes the first data operations', () => {
  assert.ok(listOperations().includes('json.pretty'));
  assert.ok(listOperations().includes('csv.summary'));
});
test('pretty prints valid JSON', async () => {
  const result = await executeOperation('json.pretty', '{"x":1}');
  assert.equal(result.text, '{\n  "x": 1\n}');
});
test('rejects invalid JSON', async () => {
  await assert.rejects(() => executeOperation('json.pretty', '{bad}'));
});
test('base64 round-trips UTF-8', async () => {
  const encoded = await executeOperation('base64.encode', 'FORGE 🔨');
  const decoded = await executeOperation('base64.decode', encoded.text);
  assert.equal(decoded.text, 'FORGE 🔨');
});
test('rejects malformed Base64', async () => {
  await assert.rejects(() => executeOperation('base64.decode', '%%%'));
});
test('URL encode and decode round-trip', async () => {
  const encoded = await executeOperation('url.encode', 'a b&c');
  const decoded = await executeOperation('url.decode', encoded.text);
  assert.equal(decoded.text, 'a b&c');
});
test('CSV summary handles quoted commas', async () => {
  const result = await executeOperation('csv.summary', 'name,note\nAda,"hello, world"\nLinus,ok');
  assert.match(result.text, /Rows \(excluding header\): 2/);
  assert.match(result.text, /Columns: 2/);
});
test('rejects inconsistent CSV widths', async () => {
  await assert.rejects(() => executeOperation('csv.summary', 'a,b\n1,2,3'));
});
test('enforces input byte ceiling', async () => {
  await assert.rejects(() => executeOperation('json.pretty', 'x'.repeat(1024 * 1024 + 1)));
});
