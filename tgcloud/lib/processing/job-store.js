import { db } from 'sdk';
import { and, eq, lt, or } from 'sdk/db';
import { jobs } from '../../schema.js';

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
    .replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 180);
}

export function validateJobMetadata(input) {
  if (!input || typeof input !== 'object') throw new Error('Job metadata is required');
  for (const key of ['id', 'userId', 'sourceFileId', 'sourceFileName', 'operationId', 'idempotencyKey']) {
    if (typeof input[key] !== 'string' || !input[key].trim()) throw new Error('Invalid job field: ' + key);
  }
  if (!Number.isSafeInteger(Number(input.chatId))) throw new Error('Invalid chat id');
  if (input.paramsJson != null && (typeof input.paramsJson !== 'string' || input.paramsJson.length > 16384)) {
    throw new Error('Invalid operation parameters');
  }
  const now = Number(input.now ?? Date.now());
  const expiresAt = Number(input.expiresAt);
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(expiresAt) || expiresAt <= now) {
    throw new Error('Invalid job expiry');
  }
  return Object.freeze({
    id: input.id, userId: input.userId, chatId: Number(input.chatId),
    sourceFileId: input.sourceFileId,
    sourceFileName: input.sourceFileName.replace(/[\r\n\u0000-\u001f]/g, '').slice(0, 160) || 'upload',
    sourceMime: typeof input.sourceMime === 'string' ? input.sourceMime.slice(0, 120) : null,
    sourceSize: Number.isSafeInteger(input.sourceSize) && input.sourceSize >= 0 ? input.sourceSize : null,
    operationId: input.operationId, paramsJson: input.paramsJson || '{}',
    idempotencyKey: input.idempotencyKey, state: 'PENDING', attempts: 0,
    maxAttempts: Math.min(5, Math.max(1, Number(input.maxAttempts) || 3)),
    createdAt: now, updatedAt: now, expiresAt,
  });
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

// One conditional UPDATE is the claim primitive. Competing workers cannot
// both move the same QUEUED row to PROCESSING.
export async function claimQueuedJob(jobId, leaseToken, now = Date.now(), leaseMs = 30000) {
  if (!jobId || !leaseToken || !Number.isSafeInteger(now) || !Number.isSafeInteger(leaseMs) || leaseMs < 1000) {
    throw new Error('Invalid job claim');
  }
  const result = await db.update(jobs).set({
    state: 'PROCESSING', leaseToken,
    leaseExpiresAt: now + leaseMs, updatedAt: now,
  }).where(and(eq(jobs.id, jobId), eq(jobs.state, 'QUEUED'), lt(jobs.expiresAt, now + 1))).run();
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
