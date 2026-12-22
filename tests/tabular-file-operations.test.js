import test from 'node:test';
import assert from 'node:assert/strict';
import { transformTabularFile } from '../tgcloud/lib/file-operations.js';

const encode = value => new TextEncoder().encode(value);
const decode = value => new TextDecoder().decode(value);

test('converts CSV rows to JSON objects, preserving quoted commas and quotes', () => {
  const result = transformTabularFile(
    encode('name,note\r\nAda,"hello, ""world"""\r\nLin,"line one\nline two"'),
    'csv.file.tojson',
    'people.csv',
  );
  assert.equal(result.filename, 'people.json');
  assert.deepEqual(JSON.parse(decode(result.bytes)), [
    { name: 'Ada', note: 'hello, "world"' },
    { name: 'Lin', note: 'line one\nline two' },
  ]);
});

test('converts JSON object arrays to escaped CSV', () => {
  const result = transformTabularFile(
    encode('[{"name":"Ada","note":"hello, \\"world\\""},{"name":"Lin","note":"plain"}]'),
    'json.file.tocsv',
    'people.json',
  );
  assert.equal(result.filename, 'people.csv');
  assert.equal(decode(result.bytes), 'name,note\r\n"Ada","hello, ""world"""\r\n"Lin",plain');
});

test('rejects malformed CSV, duplicate headers and inconsistent row widths', () => {
  assert.throws(() => transformTabularFile(encode('a,b\n1,"bad'), 'csv.file.tojson'), /unterminated/);
  assert.throws(() => transformTabularFile(encode('a,a\n1,2'), 'csv.file.tojson'), /unique/);
  assert.throws(() => transformTabularFile(encode('a,b\n1'), 'csv.file.tojson'), /inconsistent/);
  assert.throws(() => transformTabularFile(encode('a,b\n1,"x"oops'), 'csv.file.tojson'), /after a closing quote/);
});

test('rejects unsupported JSON roots and oversized inputs', () => {
  assert.throws(() => transformTabularFile(encode('{"a":1}'), 'json.file.tocsv'), /array of objects/);
  assert.throws(() => transformTabularFile(encode('[1,2]'), 'json.file.tocsv'), /array of objects/);
  assert.throws(() => transformTabularFile(new Uint8Array(1024 * 1024 + 1), 'csv.file.tojson'), /1 MiB/);
});

test('rejects unsupported operation and sanitizes output filenames', () => {
  assert.throws(() => transformTabularFile(encode('a\n1'), 'zip.extract'), /Unsupported/);
  const result = transformTabularFile(encode('a\n1'), 'csv.file.tojson', '../unsafe.csv');
  assert.equal(result.filename.includes('/'), false);
  assert.equal(result.filename, 'unsafe.json');
});
