import { leaseRecoveryDecision, retryDelayMs as policyRetryDelayMs } from './lease-policy.js';

// Keep the worker-facing lifecycle API separate from the policy calculation.
// The lease policy is shared with the durable recovery implementation.
export function retryDelayMs(attempts) {
  return policyRetryDelayMs(attempts);
}

export function staleLeaseDisposition(job, now = Date.now(), options = {}) {
  if (!job || job.state !== 'PROCESSING') return null;

  const malformedLease = !Number.isSafeInteger(job.leaseExpiresAt) ||
    typeof job.leaseToken !== 'string' ||
    job.leaseToken.length < 16 ||
    job.leaseToken.length > 200;

  if (malformedLease) {
    if (!options?.allowMalformedLease) return null;
    return Object.freeze({
      state: 'FAILED',
      nextAttemptAt: null,
      lastError: 'Processing lease metadata was invalid',
    });
  }

  const decision = leaseRecoveryDecision(job, now);
  if (!decision.recover) return null;
  if (decision.state === 'FAILED') {
    return Object.freeze({
      state: 'FAILED',
      nextAttemptAt: null,
      lastError: 'Processing lease expired after final attempt',
    });
  }
  if (decision.state === 'EXPIRED') {
    return Object.freeze({
      state: 'EXPIRED',
      nextAttemptAt: null,
      lastError: 'Job expired while processing lease was inactive',
    });
  }
  return Object.freeze({
    state: 'QUEUED',
    nextAttemptAt: decision.nextAttemptAt,
    lastError: 'Processing lease expired; job scheduled for retry',
  });
}

export function validateLeaseToken(token) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 200) {
    throw new Error('Invalid lease token');
  }
  return token;
}
