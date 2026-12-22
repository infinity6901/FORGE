import { sanitizeFilename } from './processing/limits.js';

const MAX_JSON_FILE_BYTES = 1024 * 1024;

export const JSON_FILE_OPERATIONS = Object.freeze({
  'json.file.pretty': Object.freeze({ label: 'Format JSON', suffix: '.pretty.json' }),
  'json.file.minify': Object.freeze({ label: 'Minify JSON', suffix: '.min.json' }),
});

export function transformJsonFile(bytes, operationId, filename = 'upload.json') {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Input must be a byte array');
  if (bytes.byteLength === 0) throw new TypeError('JSON file is empty');
  if (bytes.byteLength > MAX_JSON_FILE_BYTES) {
    throw new RangeError('JSON file operations are limited to 1 MiB');
  }
  if (!Object.hasOwn(JSON_FILE_OPERATIONS, operationId)) {
    throw new TypeError('Unsupported JSON file operation');
  }

  let parsed;
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(source);
  } catch {
    throw new TypeError('File is not valid UTF-8 JSON');
  }

  const outputText = operationId === 'json.file.pretty'
    ? JSON.stringify(parsed, null, 2)
    : JSON.stringify(parsed);
  const outputBytes = new TextEncoder().encode(outputText);
  const baseName = sanitizeFilename(filename).replace(/\\.(?:json|txt)$/i, '') || 'upload';
  const suffix = JSON_FILE_OPERATIONS[operationId].suffix;

  return Object.freeze({
    bytes: outputBytes,
    filename: baseName.slice(0, 160 - suffix.length) + suffix,
    mimeType: 'application/json',
  });
}
