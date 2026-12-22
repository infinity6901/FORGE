import test from 'node:test';
import assert from 'node:assert/strict';
import { retryDelayMs, staleLeaseDisposition, validateLeaseToken } from '../tgcloud/lib/processing/worker-lifecycle.js';

test('retry delay grows exponentially and is capped', () => {
  assert.equal(retryDelayMs(1), 5000);
  assert.equal(retryDelayMs(2), 10000);
  assert.equal(retryDelayMs(3), 20000);
  assert.equal(retryDelayMs(30), 900000);
  assert.throws(() => retryDelayMs(0), /retry policy/);
});

test('live or non-processing leases are not recovered', () => {
  assert.equal(staleLeaseDisposition({ state: 'QUEUED', leaseExpiresAt: 1, attempts: 1, maxAttempts: 3 }, 10), null);
  assert.equal(staleLeaseDisposition({ state: 'PROCESSING', leaseExpiresAt: 11, attempts: 1, maxAttempts: 3 }, 10), null);
});

test('expired lease is requeued with a retry time before attempt ceiling', () => {
  const result = staleLeaseDisposition({ state: 'PROCESSING', leaseExpiresAt: 9, attempts: 2, maxAttempts: 3 }, 100);
  assert.deepEqual(result, {
    state: 'QUEUED',
    nextAttemptAt: 10100,
    lastError: 'Processing lease expired; job scheduled for retry',
  });
});

test('expired lease at attempt ceiling becomes terminal', () => {
  const result = staleLeaseDisposition({ state: 'PROCESSING', leaseExpiresAt: 9, attempts: 3, maxAttempts: 3 }, 100);
  assert.equal(result.state, 'FAILED');
  assert.equal(result.nextAttemptAt, null);
});

test('lease tokens are bounded opaque strings', () => {
  assert.equal(validateLeaseToken('0123456789abcdef'), '0123456789abcdef');
  assert.throws(() => validateLeaseToken('short'), /lease token/);
});
