import { assertOperationId } from './limits.js';

export function validateEngine(engine) {
  if (!engine || typeof engine !== 'object') throw new Error('Engine must be an object');
  if (typeof engine.id !== 'string' || !engine.id.trim()) throw new Error('Engine id is required');
  for (const method of ['inspect', 'validate', 'process']) {
    if (typeof engine[method] !== 'function') throw new Error(`Engine ${engine.id} is missing ${method}()`);
  }
  if (!Array.isArray(engine.operations) || engine.operations.length === 0) {
    throw new Error(`Engine ${engine.id} must declare at least one operation`);
  }
  const seen = new Set();
  for (const operation of engine.operations) {
    const id = assertOperationId(operation);
    if (seen.has(id)) throw new Error(`Engine ${engine.id} declares duplicate operation ${id}`);
    seen.add(id);
  }
  return Object.freeze({ id: engine.id, operations: Object.freeze([...seen]) });
}

export function findEngineForOperation(engines, operationId) {
  assertOperationId(operationId);
  const matches = engines.filter(engine => engine.operations.includes(operationId));
  if (matches.length > 1) throw new Error(`Operation ${operationId} is registered by multiple engines`);
  return matches[0] || null;
}
