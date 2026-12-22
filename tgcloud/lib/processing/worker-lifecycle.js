const MAX_RETRY_DELAY_MS = 15 * 60 * 1000;

export function retryDelayMs(attempts, baseDelayMs = 5000, maxDelayMs = MAX_RETRY_DELAY_MS) {
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 30 ||
      !Number.isSafeInteger(baseDelayMs) || baseDelayMs < 1000 ||
      !Number.isSafeInteger(maxDelayMs) || maxDelayMs < baseDelayMs) {
    throw new Error('Invalid retry policy input');
  }
  return Math.min(maxDelayMs, baseDelayMs * (2 ** Math.min(attempts - 1, 20)));
}

export function staleLeaseDisposition(job, now = Date.now()) {
  if (!job || job.state !== 'PROCESSING' ||
      !Number.isSafeInteger(job.leaseExpiresAt) || job.leaseExpiresAt > now) {
    return null;
  }
  if (!Number.isSafeInteger(job.attempts) || !Number.isSafeInteger(job.maxAttempts)) {
    throw new Error('Invalid persisted attempt metadata');
  }
  if (job.attempts >= job.maxAttempts) {
    return Object.freeze({ state: 'FAILED', nextAttemptAt: null, lastError: 'Processing lease expired after final attempt' });
  }
  return Object.freeze({
    state: 'QUEUED',
    nextAttemptAt: now + retryDelayMs(Math.max(1, job.attempts)),
    lastError: 'Processing lease expired; job scheduled for retry',
  });
}

export function validateLeaseToken(token) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 200) {
    throw new Error('Invalid lease token');
  }
  return token;
}
