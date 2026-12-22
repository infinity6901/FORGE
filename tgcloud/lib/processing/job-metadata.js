export function sanitizeJobError(error) {
  return String(error?.message || error || 'Processing failed')
    .replace(/[\\x00-\\x1F]/g, ' ').slice(0, 180);
}

export function validateJobMetadata(input) {
  if (!input || typeof input !== 'object') throw new Error('Job metadata is required');
  for (const key of ['id', 'userId', 'sourceFileId', 'sourceFileName', 'operationId', 'idempotencyKey']) {
    if (typeof input[key] !== 'string' || !input[key].trim()) throw new Error('Invalid job field: ' + key);
  }
  if (!Number.isSafeInteger(Number(input.chatId))) throw new Error('Invalid chat id');
  if (input.id.length > 100 || input.userId.length > 64 || input.sourceFileId.length > 2048 ||
      input.operationId.length > 80 || input.idempotencyKey.length > 200) {
    throw new Error('Job metadata field exceeds its limit');
  }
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
    sourceFileName: input.sourceFileName.replaceAll('/', '_').replaceAll('\\', '_').replace(/[\x00-\x1F]/g, '_').slice(0, 160) || 'upload',
    sourceMime: typeof input.sourceMime === 'string' ? input.sourceMime.slice(0, 120) : null,
    sourceSize: Number.isSafeInteger(input.sourceSize) && input.sourceSize >= 0 ? input.sourceSize : null,
    operationId: input.operationId, paramsJson: input.paramsJson || '{}',
    idempotencyKey: input.idempotencyKey, state: 'PENDING', attempts: 0,
    maxAttempts: Math.min(5, Math.max(1, Number(input.maxAttempts) || 3)),
    createdAt: now, updatedAt: now, expiresAt,
  });
}
