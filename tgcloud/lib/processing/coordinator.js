import { assertBytePayload, PROCESSING_LIMITS, sanitizeFilename } from './limits.js';
import { createJob, transitionJob } from './job-state.js';
import { validateEngine } from './engine-contract.js';

function safeReason(error) {
  const message = String(error?.message || 'Processing failed');
  return message.replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 180);
}

/**
 * Runs one bounded job in the current invocation. This coordinator deliberately
 * does not claim to be a durable queue: callers must persist only job metadata
 * if/when a storage-backed queue is introduced. File bytes remain transient.
 */
export async function runProcessingJob({
  id, userId, requesterId, operationId, inputBytes, params = {},
  engine, now = () => Date.now(), onState = async () => {},
  limits = PROCESSING_LIMITS,
}) {
  if (String(userId) !== String(requesterId)) throw new Error('Job ownership check failed');
  const contract = validateEngine(engine);
  if (!contract.operations.includes(operationId)) throw new Error('Operation is not supported by this engine');
  let job = createJob({ id, userId, operationId, createdAt: now() });
  const publish = async (state, reason) => {
    job = transitionJob(job, state, { now: now(), reason });
    await onState(job);
  };

  try {
    await publish('VALIDATING');
    assertBytePayload(inputBytes, 'Input file', limits.maxInputBytes);
    const inspection = await engine.inspect(inputBytes);
    const validation = await engine.validate({ operationId, params, inspection, inputBytes });
    if (!validation || validation.ok !== true) {
      await publish('REJECTED', validation?.error || 'Input or parameters were rejected');
      return { job, error: job.reason };
    }

    await publish('QUEUED');
    await publish('PROCESSING');
    const startedAt = now();
    const output = await engine.process({
      operationId,
      params: validation.params ?? params,
      inspection,
      inputBytes,
    });
    const elapsed = now() - startedAt;
    if (elapsed > limits.maxProcessingMs) throw new Error('Processing time limit exceeded');
    assertBytePayload(output?.bytes, 'Output file', limits.maxOutputBytes);
    const result = Object.freeze({
      bytes: output.bytes,
      mime: typeof output.mime === 'string' ? output.mime.slice(0, 120) : 'application/octet-stream',
      filename: sanitizeFilename(output.filename),
    });
    await publish('COMPLETED');
    return { job, result };
  } catch (error) {
    const reason = safeReason(error);
    if (job.state === 'VALIDATING' || job.state === 'QUEUED' || job.state === 'PROCESSING') {
      await publish('FAILED', reason);
    }
    return { job, error: reason };
  }
}
