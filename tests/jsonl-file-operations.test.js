import test from 'node:test';
import assert from 'node:assert/strict';
import { transformJsonlFile } from '../tgcloud/lib/file-operations.js';

const encode = value => new TextEncoder().encode(value);
const decode = value => new TextDecoder().decode(value);

test('converts JSONL values to a formatted JSON array', () => {
  const result = transformJsonlFile(encode('{"id":1}\n{"id":2}\n'), 'jsonl.file.tojson', 'events.jsonl');
  assert.equal(result.filename, 'events.json');
  assert.deepEqual(JSON.parse(decode(result.bytes)), [{ id: 1 }, { id: 2 }]);
});

test('converts JSON arrays to JSONL with one compact value per line', () => {
  const result = transformJsonlFile(encode('[{"id":1},null,["x",2]]'), 'json.file.tojsonl', 'events.json');
  assert.equal(result.filename, 'events.jsonl');
  assert.equal(decode(result.bytes), '{"id":1}\nnull\n["x",2]\n');
});

test('rejects malformed JSONL with the failing line number', () => {
  assert.throws(() => transformJsonlFile(encode('{"ok":true}\nnope'), 'jsonl.file.tojson'), /line 2/);
});

test('rejects blank JSONL records and non-array JSON roots', () => {
  assert.throws(() => transformJsonlFile(encode('{"a":1}\n\n{"b":2}'), 'jsonl.file.tojson'), /non-empty line/);
  assert.throws(() => transformJsonlFile(encode('{"a":1}'), 'json.file.tojsonl'), /JSON array/);
});

test('enforces UTF-8, input and output limits and safe filenames', () => {
  assert.throws(() => transformJsonlFile(new Uint8Array([0xff]), 'jsonl.file.tojson'), /UTF-8/);
  assert.throws(() => transformJsonlFile(new Uint8Array(1024 * 1024 + 1), 'jsonl.file.tojson'), /1 MiB/);
  const result = transformJsonlFile(encode('[]'), 'json.file.tojsonl', '../unsafe.json');
  assert.equal(result.filename, 'unsafe.jsonl');
  assert.throws(() => transformJsonlFile(encode('[]'), 'jsonl.file.tojson'), /JSONL/);
});
