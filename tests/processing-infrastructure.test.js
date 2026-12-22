import test from 'node:test';
import assert from 'node:assert/strict';
import { PROCESSING_LIMITS, assertBytePayload, sanitizeFilename } from '../tgcloud/lib/processing/limits.js';
import { createJob, transitionJob, isTerminalState } from '../tgcloud/lib/processing/job-state.js';
import { validateEngine, findEngineForOperation } from '../tgcloud/lib/processing/engine-contract.js';
import { runProcessingJob } from '../tgcloud/lib/processing/coordinator.js';

const engine = {
  id: 'test-engine',
  operations: ['test.copy'],
  async inspect(bytes) { return { size: bytes.byteLength }; },
  async validate({ params }) { return params.reject ? { ok: false, error: 'Rejected by test' } : { ok: true, params }; },
  async process({ inputBytes }) { return { bytes: new Uint8Array(inputBytes), mime: 'application/octet-stream', filename: '../result.bin' }; },
};

test('payload guard rejects wrong, empty and oversized inputs', () => {
  assert.throws(() => assertBytePayload('bytes'));
  assert.throws(() => assertBytePayload(new Uint8Array()));
  assert.throws(() => assertBytePayload(new Uint8Array(5), 'Input', 4));
  assert.equal(assertBytePayload(new Uint8Array([1])).byteLength, 1);
});

test('filename sanitizer strips path separators and control characters', () => {
  assert.equal(sanitizeFilename('../safe\\\nname.bin'), '.._safe__name.bin');
  assert.equal(sanitizeFilename(''), 'forge-output.bin');
  assert.ok(sanitizeFilename('x'.repeat(300)).length <= PROCESSING_LIMITS.maxFilenameLength);
});

test('job state machine permits valid transitions and blocks terminal reuse', () => {
  let job = createJob({ id: 'j1', userId: 42, operationId: 'test.copy', createdAt: 10 });
  job = transitionJob(job, 'VALIDATING', { now: 11 });
  job = transitionJob(job, 'QUEUED', { now: 12 });
  job = transitionJob(job, 'PROCESSING', { now: 13 });
  job = transitionJob(job, 'COMPLETED', { now: 14 });
  assert.equal(isTerminalState(job.state), true);
  assert.throws(() => transitionJob(job, 'PROCESSING', { now: 15 }));
  assert.throws(() => transitionJob(createJob({ id: 'j2', userId: 1, operationId: 'x' }), 'COMPLETED'));
  assert.throws(() => transitionJob(job, 'FAILED', { now: 1 }));
});

test('engine contract validates methods and operation uniqueness', () => {
  assert.equal(validateEngine(engine).id, 'test-engine');
  assert.equal(findEngineForOperation([engine], 'test.copy'), engine);
  assert.equal(findEngineForOperation([engine], 'missing'), null);
  assert.throws(() => validateEngine({ ...engine, operations: ['x', 'x'] }));
  assert.throws(() => validateEngine({ id: 'broken', operations: ['x'] }));
  assert.throws(() => findEngineForOperation([engine, engine], 'test.copy'));
});

test('coordinator runs a successful in-memory job and reports transitions', async () => {
  const states = [];
  const result = await runProcessingJob({
    id: 'j-success', userId: 7, requesterId: '7', operationId: 'test.copy',
    inputBytes: new Uint8Array([1, 2, 3]), engine,
    onState: async job => states.push(job.state),
  });
  assert.equal(result.job.state, 'COMPLETED');
  assert.deepEqual([...result.result.bytes], [1, 2, 3]);
  assert.equal(result.result.filename, '.._result.bin');
  assert.deepEqual(states, ['VALIDATING', 'QUEUED', 'PROCESSING', 'COMPLETED']);
});

test('coordinator rejects cross-user requests before processing', async () => {
  await assert.rejects(() => runProcessingJob({
    id: 'j-owner', userId: 7, requesterId: 8, operationId: 'test.copy',
    inputBytes: new Uint8Array([1]), engine,
  }), /ownership/);
});

test('coordinator rejects invalid input and engine validation failures', async () => {
  const badInput = await runProcessingJob({
    id: 'j-empty', userId: 1, requesterId: 1, operationId: 'test.copy',
    inputBytes: new Uint8Array(), engine,
  });
  assert.equal(badInput.job.state, 'FAILED');
  const rejected = await runProcessingJob({
    id: 'j-rejected', userId: 1, requesterId: 1, operationId: 'test.copy',
    inputBytes: new Uint8Array([1]), params: { reject: true }, engine,
  });
  assert.equal(rejected.job.state, 'REJECTED');
  assert.equal(rejected.error, 'Rejected by test');
});

test('coordinator rejects oversized output', async () => {
  const largeEngine = { ...engine, async process() { return { bytes: new Uint8Array(5), filename: 'large.bin' }; } };
  const result = await runProcessingJob({
    id: 'j-large', userId: 1, requesterId: 1, operationId: 'test.copy',
    inputBytes: new Uint8Array([1]), engine: largeEngine,
    limits: { ...PROCESSING_LIMITS, maxOutputBytes: 4 },
  });
  assert.equal(result.job.state, 'FAILED');
  assert.match(result.error, /size limit/);
});

test('coordinator fails cleanly when engine throws', async () => {
  const broken = { ...engine, async process() { throw new Error('synthetic failure'); } };
  const result = await runProcessingJob({
    id: 'j-error', userId: 1, requesterId: 1, operationId: 'test.copy',
    inputBytes: new Uint8Array([1]), engine: broken,
  });
  assert.equal(result.job.state, 'FAILED');
  assert.equal(result.error, 'synthetic failure');
});
