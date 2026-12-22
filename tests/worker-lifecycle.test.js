import test from 'node:test';
import assert from 'node:assert/strict';
import { retryDelayMs, staleLeaseDisposition, validateLeaseToken } from '../tgcloud/lib/processing/worker-lifecycle.js';

test('retry delay follows the shared bounded exponential policy', () => {
  assert.equal(retryDelayMs(1), 2000);
  assert.equal(retryDelayMs(2), 4000);
  assert.equal(retryDelayMs(3), 8000);
  assert.equal(retryDelayMs(20), 300000);
  assert.throws(() => retryDelayMs(0), /attempt/);
});

test('live or non-processing leases are not recovered', () => {
  assert.equal(staleLeaseDisposition({
    state: 'QUEUED', leaseToken: '0123456789abcdef', leaseExpiresAt: 1,
    expiresAt: 1000, attempts: 1, maxAttempts: 3,
  }, 10), null);
  assert.equal(staleLeaseDisposition({
    state: 'PROCESSING', leaseToken: '0123456789abcdef', leaseExpiresAt: 11,
    expiresAt: 1000, attempts: 1, maxAttempts: 3,
  }, 10), null);
});

test('expired lease is requeued with retry time before attempt ceiling', () => {
  assert.deepEqual(staleLeaseDisposition({
    state: 'PROCESSING', leaseToken: '0123456789abcdef', leaseExpiresAt: 9,
    expiresAt: 10000, attempts: 2, maxAttempts: 3,
  }, 100), {
    state: 'QUEUED',
    nextAttemptAt: 4100,
    lastError: 'Processing lease expired; job scheduled for retry',
  });
});

test('expired job and exhausted attempts become terminal', () => {
  assert.deepEqual(staleLeaseDisposition({
    state: 'PROCESSING', leaseToken: '0123456789abcdef', leaseExpiresAt: 9,
    expiresAt: 100, attempts: 1, maxAttempts: 3,
  }, 100), {
    state: 'EXPIRED',
    nextAttemptAt: null,
    lastError: 'Job expired while processing lease was inactive',
  });
  assert.deepEqual(staleLeaseDisposition({
    state: 'PROCESSING', leaseToken: '0123456789abcdef', leaseExpiresAt: 9,
    expiresAt: 10000, attempts: 3, maxAttempts: 3,
  }, 100), {
    state: 'FAILED',
    nextAttemptAt: null,
    lastError: 'Processing lease expired after final attempt',
  });
});

test('malformed processing lease metadata fails closed during recovery', () => {
  for (const malformed of [
    { leaseToken: null, leaseExpiresAt: 10 },
    { leaseToken: 'short', leaseExpiresAt: 10 },
    { leaseToken: '0123456789abcdef', leaseExpiresAt: null },
  ]) {
    const job = {
      state: 'PROCESSING', expiresAt: 10000, attempts: 1, maxAttempts: 3,
      ...malformed,
    };
    assert.equal(staleLeaseDisposition(job, 100), null);
    assert.deepEqual(staleLeaseDisposition(job, 100, { allowMalformedLease: true }), {
      state: 'FAILED',
      nextAttemptAt: null,
      lastError: 'Processing lease metadata was invalid',
    });
  }
});

test('lease tokens are bounded opaque strings', () => {
  assert.equal(validateLeaseToken('0123456789abcdef'), '0123456789abcdef');
  assert.throws(() => validateLeaseToken('short'), /lease token/);
});
