const MAX_BACKOFF_MS = 5 * 60 * 1000;
const BASE_BACKOFF_MS = 2000;

export function retryDelayMs(attempts) {
  if (!Number.isSafeInteger(attempts) || attempts < 1) {
    throw new Error('Invalid retry attempt');
  }
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * (2 ** Math.min(attempts - 1, 20)));
}

export function leaseRecoveryDecision(job, now = Date.now()) {
  if (!job || !Number.isSafeInteger(now)) throw new Error('Invalid lease recovery input');
  if (job.state !== 'PROCESSING' || !Number.isSafeInteger(job.leaseExpiresAt) || job.leaseExpiresAt > now) {
    return Object.freeze({ recover: false, reason: 'lease-active' });
  }
  if (!Number.isSafeInteger(job.expiresAt) || job.expiresAt <= now) {
    return Object.freeze({ recover: true, state: 'EXPIRED', nextAttemptAt: null });
  }
  if (!Number.isSafeInteger(job.attempts) || !Number.isSafeInteger(job.maxAttempts) ||
      job.attempts < 0 || job.maxAttempts < 1) {
    throw new Error('Invalid attempt metadata');
  }
  if (job.attempts >= job.maxAttempts) {
    return Object.freeze({ recover: true, state: 'FAILED', nextAttemptAt: null });
  }
  return Object.freeze({
    recover: true,
    state: 'QUEUED',
    nextAttemptAt: now + retryDelayMs(Math.max(1, job.attempts)),
  });
}
