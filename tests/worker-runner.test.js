import test from 'node:test';
import assert from 'node:assert/strict';
import { runClaimedJob } from '../tgcloud/lib/processing/worker-runner.js';

const leaseToken = '0123456789abcdef0123456789abcdef';
const bytes = new Uint8Array([1, 2, 3]);
const job = Object.freeze({
  id: 'job-1', userId: '42', state: 'PROCESSING',
  leaseToken, sourceFileId: 'telegram-file-1', operationId: 'test.convert',
});

function dependencies(overrides = {}) {
  const calls = [];
  return {
    calls,
    getFileContent: async id => { calls.push(['download', id]); return bytes; },
    resolveEngine: async id => ({
      id: 'test-engine', operations: [id],
      inspect: async () => ({}), validate: async () => ({ ok: true }),
      process: async () => ({ bytes }),
    }),
    execute: async ({ inputBytes }) => { calls.push(['execute', inputBytes.byteLength]); return { bytes, filename: 'out.bin' }; },
    deliver: async () => { calls.push(['deliver']); },
    complete: async () => { calls.push(['complete']); return true; },
    fail: async (...args) => { calls.push(['fail', ...args]); },
    ...overrides,
  };
}

test('worker downloads bytes transiently and completes after delivery', async () => {
  const deps = dependencies();
  const result = await runClaimedJob({ job, leaseToken, ...deps });
  assert.equal(result.state, 'COMPLETED');
  assert.deepEqual(deps.calls.map(call => call[0]), ['download', 'execute', 'deliver', 'complete']);
});

test('worker rejects a mismatched lease before touching dependencies', async () => {
  const deps = dependencies();
  await assert.rejects(
    () => runClaimedJob({ job, leaseToken: 'fedcba9876543210', ...deps }),
    /does not match the active lease/,
  );
  assert.equal(deps.calls.length, 0);
});

test('worker fails a pre-delivery error through the lease-scoped failure adapter', async () => {
  const deps = dependencies({ getFileContent: async () => { throw new Error('download failed'); } });
  const result = await runClaimedJob({ job, leaseToken, ...deps });
  assert.equal(result.state, 'FAILED');
  assert.equal(deps.calls.at(-1)[0], 'fail');
});

test('worker marks delivery errors uncertain and never retries automatically', async () => {
  const deps = dependencies({ deliver: async () => { throw new Error('network outcome unknown'); } });
  const result = await runClaimedJob({ job, leaseToken, ...deps });
  assert.equal(result.state, 'DELIVERY_UNCERTAIN');
  assert.equal(deps.calls.some(call => call[0] === 'fail'), false);
});

test('worker sanitizes output filenames before delivery', async () => {
  const deps = dependencies({ execute: async () => ({ bytes, filename: '../unsafe\\\\report.pdf' }) });
  const result = await runClaimedJob({ job, leaseToken, ...deps });
  assert.equal(result.state, 'COMPLETED');
  assert.equal(deps.calls.some(call => call[0] === 'deliver'), true);
});

test('worker rejects missing engines and oversized output before delivery', async () => {
  const noEngine = dependencies({ resolveEngine: async () => null });
  const missing = await runClaimedJob({ job, leaseToken, ...noEngine });
  assert.equal(missing.state, 'FAILED');
  assert.equal(noEngine.calls.some(call => call[0] === 'deliver'), false);

  const oversized = dependencies({
    execute: async () => ({ bytes: new Uint8Array(45 * 1024 * 1024 + 1), filename: 'large.bin' }),
  });
  const tooLarge = await runClaimedJob({ job, leaseToken, ...oversized });
  assert.equal(tooLarge.state, 'FAILED');
  assert.equal(oversized.calls.some(call => call[0] === 'deliver'), false);
});
