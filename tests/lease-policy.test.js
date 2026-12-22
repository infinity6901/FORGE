import test from 'node:test';
import assert from 'node:assert/strict';
import { leaseRecoveryDecision, retryDelayMs } from '../tgcloud/lib/processing/lease-policy.js';

const job = {
  state: 'PROCESSING', leaseExpiresAt: 1000, expiresAt: 10000,
  attempts: 1, maxAttempts: 3,
};

test('retry delay grows exponentially and is capped', () => {
  assert.equal(retryDelayMs(1), 2000);
  assert.equal(retryDelayMs(2), 4000);
  assert.equal(retryDelayMs(3), 8000);
  assert.equal(retryDelayMs(20), 300000);
  assert.throws(() => retryDelayMs(0), /attempt/);
});

test('active or non-processing leases are not recovered', () => {
  assert.deepEqual(leaseRecoveryDecision({ ...job, leaseExpiresAt: 1001 }, 1000), {
    recover: false, reason: 'lease-active',
  });
  assert.equal(leaseRecoveryDecision({ ...job, state: 'QUEUED' }, 1000).recover, false);
});

test('expired job terminates instead of retrying', () => {
  assert.deepEqual(leaseRecoveryDecision({ ...job, expiresAt: 1000 }, 1000), {
    recover: true, state: 'EXPIRED', nextAttemptAt: null,
  });
});

test('attempt-exhausted job fails and eligible job is requeued with delay', () => {
  assert.deepEqual(leaseRecoveryDecision({ ...job, attempts: 3 }, 1000), {
    recover: true, state: 'FAILED', nextAttemptAt: null,
  });
  assert.deepEqual(leaseRecoveryDecision(job, 1000), {
    recover: true, state: 'QUEUED', nextAttemptAt: 3000,
  });
});
