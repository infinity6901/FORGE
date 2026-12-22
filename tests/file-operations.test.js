import test from 'node:test';
import assert from 'node:assert/strict';
import { transformJsonFile } from '../tgcloud/lib/file-operations.js';

const encode = value => new TextEncoder().encode(value);
const decode = value => new TextDecoder().decode(value);

test('pretty-prints valid UTF-8 JSON into a named JSON file', () => {
  const result = transformJsonFile(encode('{"a":1,"b":[true,null]}'), 'json.file.pretty', 'sample.json');
  assert.equal(decode(result.bytes), '{\n  "a": 1,\n  "b": [\n    true,\n    null\n  ]\n}');
  assert.equal(result.filename, 'sample.pretty.json');
  assert.equal(result.mimeType, 'application/json');
});

test('minifies JSON without changing its parsed value', () => {
  const result = transformJsonFile(encode('{ "a": 1, "b": [ true, null ] }'), 'json.file.minify');
  assert.deepEqual(JSON.parse(decode(result.bytes)), { a: 1, b: [true, null] });
  assert.equal(result.filename, 'upload.min.json');
});

test('rejects invalid UTF-8, malformed JSON, empty input and unsupported operations', () => {
  assert.throws(() => transformJsonFile(new Uint8Array([0xff]), 'json.file.pretty'), /valid UTF-8 JSON/);
  assert.throws(() => transformJsonFile(encode('{bad'), 'json.file.pretty'), /valid UTF-8 JSON/);
  assert.throws(() => transformJsonFile(new Uint8Array(), 'json.file.pretty'), /empty/);
  assert.throws(() => transformJsonFile(encode('{}'), 'zip.extract'), /Unsupported/);
});

test('rejects files over the 1 MiB parsing limit', () => {
  assert.throws(
    () => transformJsonFile(new Uint8Array(1024 * 1024 + 1), 'json.file.pretty'),
    /limited to 1 MiB/,
  );
});

test('sanitizes path-like filenames before constructing output names', () => {
  const result = transformJsonFile(encode('{}'), 'json.file.pretty', '../private\\report.json');
  assert.equal(result.filename.includes('/'), false);
  assert.equal(result.filename.includes('\\'), false);
});
