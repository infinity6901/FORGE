import { assertBytePayload, PROCESSING_LIMITS, sanitizeFilename } from './limits.js';
import { validateEngine } from './engine-contract.js';
import { validateLeaseToken } from './worker-lifecycle.js';

function safeFailure(error) {
  return String(error?.message || 'Processing failed')
    .replace(/[\x00-\x1F]/g, ' ')
    .slice(0, 180);
}

/**
 * Executes an already-claimed job. All adapters are injected so the worker
 * lifecycle can be tested without pretending the hosted SDK has been exercised.
 * Bytes stay invocation-local and are never included in task input or metadata.
 */
export async function runClaimedJob({
  job,
  leaseToken,
  getFileContent,
  resolveEngine,
  execute,
  deliver,
  complete,
  fail,
  limits = PROCESSING_LIMITS,
}) {
  validateLeaseToken(leaseToken);
  if (!job || typeof job.id !== 'string' || typeof job.userId !== 'string' ||
      job.state !== 'PROCESSING' || job.leaseToken !== leaseToken) {
    throw new TypeError('Claimed job does not match the active lease');
  }
  for (const [name, fn] of Object.entries({
    getFileContent, resolveEngine, execute, deliver, complete, fail,
  })) {
    if (typeof fn !== 'function') throw new TypeError('Worker dependency is missing: ' + name);
  }

  let deliveryStarted = false;
  try {
    if (!job.sourceFileId) throw new TypeError('Job source file is missing');
    const inputBytes = await getFileContent(job.sourceFileId);
    assertBytePayload(inputBytes, 'Input file', limits.maxInputBytes);

    const engine = await resolveEngine(job.operationId);
    validateEngine(engine);
    if (!engine.operations.includes(job.operationId)) {
      throw new TypeError('No engine supports the requested operation');
    }

    const output = await execute({ job, engine, inputBytes });
    assertBytePayload(output?.bytes, 'Output file', limits.maxOutputBytes);
    if (typeof output.filename !== 'string' || !output.filename.trim()) {
      throw new TypeError('Worker output filename is invalid');
    }
    const safeOutput = Object.freeze({
      ...output,
      filename: sanitizeFilename(output.filename),
    });

    deliveryStarted = true;
    await deliver({ job, output: safeOutput });
    const finalized = await complete(job.id, leaseToken);
    return Object.freeze({ state: finalized ? 'COMPLETED' : 'LEASE_LOST', delivered: true });
  } catch (error) {
    const reason = safeFailure(error);
    // Once delivery starts, its outcome can be ambiguous. Do not automatically
    // retry: that could send duplicate output if Telegram accepted the message.
    const state = deliveryStarted ? 'DELIVERY_UNCERTAIN' : 'FAILED';
    if (!deliveryStarted) await fail(job.id, leaseToken, reason);
    return Object.freeze({ state, delivered: deliveryStarted, error: reason });
  }
}
