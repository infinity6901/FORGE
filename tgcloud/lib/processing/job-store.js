import { db } from 'sdk';
import { and, eq, gt, isNull, lt, lte, or, sql } from 'sdk/db';
import { jobs } from '../../schema.js';
import { sanitizeJobError, validateJobMetadata } from './job-metadata.js';
import { staleLeaseDisposition, validateLeaseToken } from './worker-lifecycle.js';
export { validateJobMetadata } from './job-metadata.js';

const TERMINAL = new Set(['COMPLETED', 'FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED']);
const STATES = new Set(['PENDING', 'VALIDATING', 'QUEUED', 'PROCESSING', ...TERMINAL]);
const TRANSITIONS = Object.freeze({
  PENDING: new Set(['VALIDATING', 'REJECTED', 'EXPIRED', 'CANCELLED']),
  VALIDATING: new Set(['QUEUED', 'REJECTED', 'FAILED', 'EXPIRED', 'CANCELLED']),
  QUEUED: new Set(['PROCESSING', 'REJECTED', 'FAILED', 'EXPIRED', 'CANCELLED']),
  PROCESSING: new Set(['COMPLETED', 'FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED']),
  COMPLETED: new Set(), FAILED: new Set(), REJECTED: new Set(),
  EXPIRED: new Set(), CANCELLED: new Set(),
});

function cleanError(error) {
  return String(error?.message || error || 'Processing failed')
    .replace(/[\\r\\n\\u0000-\\u001f]/g, ' ').slice(0, 180);
}

export async function insertJobMetadata(input) {
  const row = validateJobMetadata(input);
  const result = await db.run(
    'INSERT OR IGNORE INTO forge_jobs ' +
    '(id, user_id, chat_id, source_file_id, source_file_name, source_mime, source_size, ' +
    'operation_id, params_json, idempotency_key, state, attempts, max_attempts, created_at, updated_at, expires_at) ' +
    'VALUES (:id, :userId, :chatId, :sourceFileId, :sourceFileName, :sourceMime, :sourceSize, ' +
    ':operationId, :paramsJson, :idempotencyKey, :state, :attempts, :maxAttempts, :createdAt, :updatedAt, :expiresAt)',
    Object.fromEntries(Object.entries(row).map(([key, value]) => [':' + key, value])),
  );

  if (result.rowsAffected === 1) return { inserted: true, id: row.id };

  // The unique (user_id, idempotency_key) constraint arbitrates concurrent
  // submissions. Read back the winner rather than returning our unused ID.
  const existing = await db.select({ id: jobs.id }).from(jobs).where(and(
    eq(jobs.userId, row.userId),
    eq(jobs.idempotencyKey, row.idempotencyKey),
  )).get();

  if (!existing?.id) throw new Error('Unable to resolve idempotent job submission');
  return { inserted: false, id: existing.id };
}

export async function getJobForOwner(jobId, userId) {
  return db.select().from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.userId, String(userId))))
    .get();
}

export async function claimQueuedJob(jobId, leaseToken, now = Date.now(), leaseMs = 30000) {
  if (!jobId || !Number.isSafeInteger(now) || !Number.isSafeInteger(leaseMs) || leaseMs < 1000) {
    throw new Error('Invalid job claim');
  }
  validateLeaseToken(leaseToken);
  const result = await db.update(jobs).set({
    state: 'PROCESSING', leaseToken,
    leaseExpiresAt: now + leaseMs, updatedAt: now,
    attempts: sql`${jobs.attempts} + 1`,
    nextAttemptAt: null,
  }).where(and(
    eq(jobs.id, jobId),
    eq(jobs.state, 'QUEUED'),
    gt(jobs.expiresAt, now),
    lt(jobs.attempts, jobs.maxAttempts),
    or(isNull(jobs.nextAttemptAt), lte(jobs.nextAttemptAt, now)),
  )).run();
  return result.rowsAffected === 1;
}

export async function transitionOwnedJob(jobId, userId, expectedState, nextState, patch = {}) {
  if (!STATES.has(expectedState) || !STATES.has(nextState)) throw new Error('Unknown job state');
  if (!TRANSITIONS[expectedState].has(nextState)) throw new Error('Invalid job transition');
  const values = { state: nextState, updatedAt: Date.now() };
  if (patch.lastError !== undefined) values.lastError = cleanError(patch.lastError);
  if (patch.nextAttemptAt !== undefined) values.nextAttemptAt = patch.nextAttemptAt;
  if (patch.leaseToken !== undefined) values.leaseToken = patch.leaseToken;
  if (patch.leaseExpiresAt !== undefined) values.leaseExpiresAt = patch.leaseExpiresAt;
  const result = await db.update(jobs).set(values)
    .where(and(eq(jobs.id, jobId), eq(jobs.userId, String(userId)), eq(jobs.state, expectedState)))
    .run();
  return result.rowsAffected === 1;
}

export async function cancelOwnedJob(jobId, userId) {
  const result = await db.update(jobs).set({ state: 'CANCELLED', updatedAt: Date.now() })
    .where(and(eq(jobs.id, jobId), eq(jobs.userId, String(userId)),
      or(eq(jobs.state, 'PENDING'), eq(jobs.state, 'VALIDATING'), eq(jobs.state, 'QUEUED'))))
    .run();
  return result.rowsAffected === 1;
}

export async function expireDueJobs(now = Date.now(), limit = 100) {
  const due = await db.select({ id: jobs.id }).from(jobs)
    .where(and(lt(jobs.expiresAt, now + 1),
      or(eq(jobs.state, 'PENDING'), eq(jobs.state, 'VALIDATING'), eq(jobs.state, 'QUEUED'))))
    .limit(Math.min(500, Math.max(1, limit))).all();
  let expired = 0;
  for (const row of due) {
    const result = await db.update(jobs).set({ state: 'EXPIRED', updatedAt: now })
      .where(and(eq(jobs.id, row.id), lt(jobs.expiresAt, now + 1),
        or(eq(jobs.state, 'PENDING'), eq(jobs.state, 'VALIDATING'), eq(jobs.state, 'QUEUED'))))
      .run();
    expired += result.rowsAffected === 1 ? 1 : 0;
  }
  return expired;
}

// Worker-only completion is guarded by the unguessable lease token. A stale
// worker cannot finalize a job after its lease has been replaced.
export async function transitionClaimedJob(jobId, leaseToken, nextState, patch = {}, now = Date.now()) {
  validateLeaseToken(leaseToken);
  if (!jobId || !['COMPLETED', 'FAILED', 'REJECTED'].includes(nextState) ||
      !Number.isSafeInteger(now)) {
    throw new Error('Invalid claimed job transition');
  }
  const values = {
    state: nextState, updatedAt: now,
    leaseToken: null, leaseExpiresAt: null,
  };
  if (patch.lastError !== undefined) values.lastError = cleanError(patch.lastError);
  const result = await db.update(jobs).set(values)
    .where(and(
      eq(jobs.id, jobId),
      eq(jobs.state, 'PROCESSING'),
      eq(jobs.leaseToken, leaseToken),
      gt(jobs.expiresAt, now),
    )).run();
  return result.rowsAffected === 1;
}

// Requeue valid stale leases. Malformed PROCESSING records fail closed because
// no worker can safely prove ownership without a valid lease token and expiry.
export async function recoverExpiredLeases(now = Date.now(), limit = 100) {
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(limit) || limit < 1) {
    throw new Error('Invalid lease recovery bounds');
  }
  const due = await db.select({
    id: jobs.id, leaseToken: jobs.leaseToken, leaseExpiresAt: jobs.leaseExpiresAt,
    expiresAt: jobs.expiresAt, attempts: jobs.attempts, maxAttempts: jobs.maxAttempts,
    state: jobs.state,
  }).from(jobs).where(and(
    eq(jobs.state, 'PROCESSING'),
    or(isNull(jobs.leaseExpiresAt), lt(jobs.leaseExpiresAt, now + 1)),
  )).limit(Math.min(500, limit)).all();

  let recovered = 0;
  for (const job of due) {
    const disposition = staleLeaseDisposition(job, now, { allowMalformedLease: true });
    if (!disposition) continue;
    const tokenCondition = job.leaseToken === null
      ? isNull(jobs.leaseToken)
      : eq(jobs.leaseToken, job.leaseToken);
    const expiryCondition = job.leaseExpiresAt === null
      ? isNull(jobs.leaseExpiresAt)
      : lt(jobs.leaseExpiresAt, now + 1);
    const result = await db.update(jobs).set({
      state: disposition.state,
      nextAttemptAt: disposition.nextAttemptAt,
      leaseToken: null, leaseExpiresAt: null,
      lastError: disposition.lastError,
      updatedAt: now,
    }).where(and(
      eq(jobs.id, job.id),
      eq(jobs.state, 'PROCESSING'),
      tokenCondition,
      expiryCondition,
    )).run();
    recovered += result.rowsAffected === 1 ? 1 : 0;
  }
  return recovered;
}
