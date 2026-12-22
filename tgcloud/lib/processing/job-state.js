export const JOB_STATES = Object.freeze([
  'PENDING', 'VALIDATING', 'QUEUED', 'PROCESSING',
  'COMPLETED', 'FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED',
]);

const TERMINAL = new Set(['COMPLETED', 'FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED']);
const TRANSITIONS = Object.freeze({
  PENDING: new Set(['VALIDATING', 'REJECTED', 'EXPIRED', 'CANCELLED']),
  VALIDATING: new Set(['QUEUED', 'REJECTED', 'FAILED', 'EXPIRED', 'CANCELLED']),
  QUEUED: new Set(['PROCESSING', 'REJECTED', 'FAILED', 'EXPIRED', 'CANCELLED']),
  PROCESSING: new Set(['COMPLETED', 'FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED']),
  COMPLETED: new Set(), FAILED: new Set(), REJECTED: new Set(),
  EXPIRED: new Set(), CANCELLED: new Set(),
});

export function createJob({ id, userId, operationId, createdAt = Date.now() }) {
  if (!id || typeof id !== 'string') throw new Error('Job id is required');
  if (userId === undefined || userId === null || String(userId).length === 0) throw new Error('Job owner is required');
  if (!operationId || typeof operationId !== 'string') throw new Error('Operation id is required');
  if (!Number.isFinite(createdAt)) throw new Error('Invalid job creation time');
  return Object.freeze({ id, userId: String(userId), operationId, state: 'PENDING', createdAt, updatedAt: createdAt });
}

export function transitionJob(job, nextState, { now = Date.now(), reason } = {}) {
  if (!job || !JOB_STATES.includes(job.state)) throw new Error('Invalid job record');
  if (!JOB_STATES.includes(nextState)) throw new Error('Unknown job state');
  if (!TRANSITIONS[job.state].has(nextState)) throw new Error(`Invalid job transition: ${job.state} -> ${nextState}`);
  if (!Number.isFinite(now) || now < job.updatedAt) throw new Error('Job timestamps must be monotonic');
  const next = { ...job, state: nextState, updatedAt: now };
  if (reason) next.reason = String(reason).slice(0, 200);
  return Object.freeze(next);
}

export function isTerminalState(state) {
  return TERMINAL.has(state);
}
