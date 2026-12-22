import { sanitizeFilename } from './processing/limits.js';

const MAX_JSON_FILE_BYTES = 1024 * 1024;

export const JSON_FILE_OPERATIONS = Object.freeze({
  'json.file.pretty': Object.freeze({ label: 'Format JSON', suffix: '.pretty.json' }),
  'json.file.minify': Object.freeze({ label: 'Minify JSON', suffix: '.min.json' }),
});

export function transformJsonFile(bytes, operationId, filename = 'upload.json') {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Input must be a byte array');
  if (bytes.byteLength === 0) throw new TypeError('JSON file is empty');
  if (bytes.byteLength > MAX_JSON_FILE_BYTES) throw new RangeError('JSON file operations are limited to 1 MiB');
  if (!Object.hasOwn(JSON_FILE_OPERATIONS, operationId)) throw new TypeError('Unsupported JSON file operation');
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new TypeError('File is not valid UTF-8 JSON');
  }
  const outputText = operationId === 'json.file.pretty' ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed);
  const outputBytes = new TextEncoder().encode(outputText);
  const baseName = sanitizeFilename(filename).replace(/\.(?:json|txt)$/i, '').replace(/^[_\.]+/, '') || 'upload';
  const suffix = JSON_FILE_OPERATIONS[operationId].suffix;
  return Object.freeze({
    bytes: outputBytes,
    filename: baseName.slice(0, 160 - suffix.length) + suffix,
    mimeType: 'application/json',
  });
}

export const TABULAR_FILE_OPERATIONS = Object.freeze({
  'csv.file.tojson': Object.freeze({ suffix: '.json', mimeType: 'application/json' }),
  'json.file.tocsv': Object.freeze({ suffix: '.csv', mimeType: 'text/csv' }),
});

function parseCsvDocument(source) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') { field += '"'; index++; }
        else { quoted = false; closedQuote = true; }
      } else field += char;
      continue;
    }
    if (closedQuote && char !== ',' && char !== '\n' && char !== '\r') {
      throw new TypeError('CSV has characters after a closing quote');
    }
    if (char === '"' && field.length === 0 && !closedQuote) { quoted = true; continue; }
    if (char === ',') { row.push(field); field = ''; closedQuote = false; continue; }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index++;
      row.push(field); rows.push(row); row = []; field = ''; closedQuote = false; continue;
    }
    if (closedQuote) throw new TypeError('CSV has characters after a closing quote');
    field += char;
  }
  if (quoted) throw new TypeError('CSV contains an unterminated quoted field');
  if (field.length || row.length || closedQuote) { row.push(field); rows.push(row); }
  return rows;
}

function csvCell(value) {
  if (value == null) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function transformTabularFile(bytes, operationId, filename = 'upload') {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Input must be a byte array');
  if (bytes.byteLength === 0) throw new TypeError('Input file is empty');
  if (bytes.byteLength > MAX_JSON_FILE_BYTES) throw new RangeError('Tabular file operations are limited to 1 MiB');
  if (!Object.hasOwn(TABULAR_FILE_OPERATIONS, operationId)) throw new TypeError('Unsupported tabular operation');
  let source;
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new TypeError('File is not valid UTF-8 text'); }

  let output;
  if (operationId === 'csv.file.tojson') {
    const rows = parseCsvDocument(source);
    if (!rows.length || !rows[0].length) throw new TypeError('CSV requires a header row');
    const headers = rows[0];
    if (headers.some(header => !header.trim()) || new Set(headers).size !== headers.length) {
      throw new TypeError('CSV headers must be non-empty and unique');
    }
    const records = rows.slice(1).filter(row => !(row.length === 1 && row[0] === ''));
    if (records.some(row => row.length !== headers.length)) throw new TypeError('CSV rows have inconsistent column counts');
    output = JSON.stringify(records.map(row => Object.fromEntries(headers.map((header, index) => [header, row[index]]))), null, 2);
  } else {
    let records;
    try { records = JSON.parse(source); } catch { throw new TypeError('File is not valid JSON'); }
    if (!Array.isArray(records) || records.some(record => !record || typeof record !== 'object' || Array.isArray(record))) {
      throw new TypeError('JSON must contain an array of objects');
    }
    const headers = [...new Set(records.flatMap(record => Object.keys(record)))];
    if (!headers.length) throw new TypeError('JSON objects must contain at least one field');
    output = [headers.map(csvCell).join(','), ...records.map(record => headers.map(header => csvCell(record[header])).join(','))].join('\r\n');
  }
  const suffix = TABULAR_FILE_OPERATIONS[operationId].suffix;
  const baseName = sanitizeFilename(filename).replace(/\.(?:csv|json|txt)$/i, '').replace(/^[_\.]+/, '') || 'upload';
  const outputBytes = new TextEncoder().encode(output);
  if (outputBytes.byteLength > MAX_JSON_FILE_BYTES) throw new RangeError('Converted output exceeds the 1 MiB limit');
  return Object.freeze({
    bytes: outputBytes,
    filename: baseName.slice(0, 160 - suffix.length) + suffix,
    mimeType: TABULAR_FILE_OPERATIONS[operationId].mimeType,
  });
}

export const JSONL_FILE_OPERATIONS = Object.freeze({
  'jsonl.file.tojson': Object.freeze({ suffix: '.json', mimeType: 'application/json' }),
  'json.file.tojsonl': Object.freeze({ suffix: '.jsonl', mimeType: 'application/x-ndjson' }),
});

export function transformJsonlFile(bytes, operationId, filename = 'upload.jsonl') {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Input must be a byte array');
  if (bytes.byteLength === 0) throw new TypeError('Input file is empty');
  if (bytes.byteLength > MAX_JSON_FILE_BYTES) throw new RangeError('JSONL operations are limited to 1 MiB');
  if (!Object.hasOwn(JSONL_FILE_OPERATIONS, operationId)) throw new TypeError('Unsupported JSONL operation');

  let source;
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new TypeError('File is not valid UTF-8 text'); }

  let output;
  if (operationId === 'jsonl.file.tojson') {
    const lines = source.split(/\\r?\\n/);
    if (lines.at(-1) === '') lines.pop();
    if (!lines.length || lines.some(line => line.trim() === '')) {
      throw new TypeError('JSONL must contain one JSON value per non-empty line');
    }
    const values = lines.map((line, index) => {
      try { return JSON.parse(line); }
      catch { throw new TypeError('JSONL line ' + (index + 1) + ' is not valid JSON'); }
    });
    output = JSON.stringify(values, null, 2);
  } else {
    let values;
    try { values = JSON.parse(source); }
    catch { throw new TypeError('File is not valid JSON'); }
    if (!Array.isArray(values)) throw new TypeError('JSON-to-JSONL requires a JSON array');
    output = values.map(value => JSON.stringify(value)).join('\\n');
    if (values.length) output += '\\n';
  }

  const suffix = JSONL_FILE_OPERATIONS[operationId].suffix;
  const baseName = sanitizeFilename(filename).replace(/\\.(?:jsonl|json|txt)$/i, '').replace(/^[_\\.]+/, '') || 'upload';
  const outputBytes = new TextEncoder().encode(output);
  if (outputBytes.byteLength > MAX_JSON_FILE_BYTES) throw new RangeError('Converted output exceeds the 1 MiB limit');
  return Object.freeze({
    bytes: outputBytes,
    filename: baseName.slice(0, 160 - suffix.length) + suffix,
    mimeType: JSONL_FILE_OPERATIONS[operationId].mimeType,
  });
}
