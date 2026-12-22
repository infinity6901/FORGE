import { runDataOperation } from './data-utils.js';

const operations = new Map([
  ['json.pretty', runDataOperation],
  ['json.minify', runDataOperation],
  ['base64.encode', runDataOperation],
  ['base64.decode', runDataOperation],
  ['url.encode', runDataOperation],
  ['url.decode', runDataOperation],
  ['sha256', runDataOperation],
  ['csv.summary', runDataOperation],
]);

export function listOperations() {
  return [...operations.keys()];
}

export async function executeOperation(id, input, context = {}) {
  const engine = operations.get(id);
  if (!engine) throw new Error('Unsupported operation');
  if (typeof input !== 'string') throw new Error('Text operation input must be a string');
  if (new TextEncoder().encode(input).byteLength > 1024 * 1024) {
    throw new Error('Text operation input exceeds the 1 MiB safety limit');
  }
  return engine(id, input, context);
}
