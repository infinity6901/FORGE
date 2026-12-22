import { db } from 'sdk';
import { and, eq, gt, isNull, lt, lte, or, sql } from 'sdk/db';
import { jobs } from '../../schema.js';
import { validateJobMetadata } from './job-metadata.js';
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

// INSERT OR IGNORE plus the unique (user_id, idempotency_key) index makes
// duplicate submissions harmless without a read-then-write race.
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
  return { inserted: result.rowsAffected === 1, id: row.id };
}

export async function getJobForOwner(jobId, userId) {
  return db.select().from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.userId, String(userId))))
    .get();
}

// A claim is allowed only while the job is unexpired, due for retry and below
// its attempt ceiling. The conditional UPDATE is the atomic claim primitive:
// competing workers cannot both move the same QUEUED row to PROCESSING.
export async function claimQueuedJob(jobId, leaseToken, now = Date.now(), leaseMs = 30000) {
  if (!jobId || !leaseToken || !Number.isSafeInteger(now) || !Number.isSafeInteger(leaseMs) || leaseMs < 1000) {
    throw new Error('Invalid job claim');
  }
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


// Worker-only state changes are guarded by the unguessable lease token as well
// as the expected state. User-owned transitions must not be used by workers.
export async function transitionClaimedJob(jobId, leaseToken, nextState, patch = {}) {
  validateLeaseToken(leaseToken);
  if (!['COMPLETED', 'FAILED', 'REJECTED'].includes(nextState)) {
    throw new Error('Invalid claimed-job transition');
  }
  const values = { state: nextState, updatedAt: Date.now(), leaseToken: null, leaseExpiresAt: null };
  if (patch.lastError !== undefined) values.lastError = cleanError(patch.lastError);
  const result = await db.update(jobs).set(values)
    .where(and(eq(jobs.id, jobId), eq(jobs.state, 'PROCESSING'), eq(jobs.leaseToken, leaseToken)))
    .run();
  return result.rowsAffected === 1;
}

// Recover expired PROCESSING leases. Each row update rechecks the exact lease
// token and expiry so a late recovery scan cannot overwrite a renewed claim.
export async function recoverStaleLeases(now = Date.now(), limit = 100) {
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(limit) || limit < 1) {
    throw new Error('Invalid lease recovery bounds');
  }
  const stale = await db.select().from(jobs)
    .where(and(eq(jobs.state, 'PROCESSING'), lt(jobs.leaseExpiresAt, now + 1)))
    .limit(Math.min(500, limit)).all();
  let recovered = 0;
  for (const job of stale) {
    const disposition = staleLeaseDisposition(job, now);
    if (!disposition || !job.leaseToken) continue;
    const result = await db.update(jobs).set({
      state: disposition.state,
      nextAttemptAt: disposition.nextAttemptAt,
      lastError: disposition.lastError,
      leaseToken: null,
      leaseExpiresAt: null,
      updatedAt: now,
    }).where(and(
      eq(jobs.id, job.id),
      eq(jobs.state, 'PROCESSING'),
      eq(jobs.leaseToken, job.leaseToken),
      lt(jobs.leaseExpiresAt, now + 1),
    )).run();
    recovered += result.rowsAffected === 1 ? 1 : 0;
  }
  return recovered;
}
