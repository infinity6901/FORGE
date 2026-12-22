export const RECOVERY_SWEEP_LIMITS = Object.freeze({
  batchSize: 100,
  maxBatchSize: 500,
});

export function normalizeRecoverySweepInput(input = {}) {
  const requested = input.limit ?? RECOVERY_SWEEP_LIMITS.batchSize;
  if (!Number.isSafeInteger(requested) || requested < 1) {
    throw new Error('Recovery sweep limit must be a positive safe integer');
  }
  const now = input.now ?? Date.now();
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error('Recovery sweep time must be a non-negative safe integer');
  }
  return Object.freeze({
    now,
    limit: Math.min(requested, RECOVERY_SWEEP_LIMITS.maxBatchSize),
  });
}

export async function runRecoverySweep({
  expireDueJobs,
  recoverExpiredLeases,
  input,
}) {
  if (typeof expireDueJobs !== 'function' || typeof recoverExpiredLeases !== 'function') {
    throw new Error('Recovery sweep requires both durable recovery operations');
  }
  const { now, limit } = normalizeRecoverySweepInput(input);
  const expired = await expireDueJobs(now, limit);
  const recovered = await recoverExpiredLeases(now, limit);
  if (!Number.isSafeInteger(expired) || expired < 0 ||
      !Number.isSafeInteger(recovered) || recovered < 0) {
    throw new Error('Recovery operation returned an invalid count');
  }
  return Object.freeze({ expired, recovered, limit, now });
}
