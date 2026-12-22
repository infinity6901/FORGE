import test from 'node:test';
import assert from 'node:assert/strict';
import { validateJobMetadata } from '../tgcloud/lib/processing/job-metadata.js';

const valid = {
  id: 'job-1', userId: '12345', chatId: 12345,
  sourceFileId: 'telegram-file-id', sourceFileName: '../report.pdf',
  sourceMime: 'application/pdf', sourceSize: 2048,
  operationId: 'pdf.inspect', paramsJson: '{}',
  idempotencyKey: 'message-123', now: 1000, expiresAt: 5000,
};

test('durable metadata validator normalizes and bounds metadata', () => {
  const row = validateJobMetadata(valid);
  assert.equal(row.state, 'PENDING');
  assert.equal(row.attempts, 0);
  assert.equal(row.maxAttempts, 3);
  assert.equal(row.sourceFileName, '.._report.pdf');
  assert.equal(row.createdAt, 1000);
  assert.equal(row.expiresAt, 5000);
  assert.equal(Object.isFrozen(row), true);
});

test('durable metadata validator rejects missing identity and invalid expiry', () => {
  assert.throws(() => validateJobMetadata(null), /required/);
  assert.throws(() => validateJobMetadata({ ...valid, userId: '' }), /userId/);
  assert.throws(() => validateJobMetadata({ ...valid, chatId: 'not-a-number' }), /chat id/);
  assert.throws(() => validateJobMetadata({ ...valid, expiresAt: 1000 }), /expiry/);
  assert.throws(() => validateJobMetadata({ ...valid, idempotencyKey: 'x'.repeat(201) }), /exceeds/);
});

test('durable metadata validator bounds untrusted fields', () => {
  const row = validateJobMetadata({
    ...valid, sourceFileName: 'a'.repeat(300) + '\\n', sourceMime: 'm'.repeat(200),
    sourceSize: -1, paramsJson: 'x'.repeat(16384), maxAttempts: 100,
  });
  assert.equal(row.sourceFileName.length, 160);
  assert.equal(row.sourceMime.length, 120);
  assert.equal(row.sourceSize, null);
  assert.equal(row.maxAttempts, 5);
  assert.throws(() => validateJobMetadata({ ...valid, paramsJson: 'x'.repeat(16385) }), /parameters/);
});

test('job error sanitizer strips control characters and bounds output', async () => {
  const { sanitizeJobError } = await import('../tgcloud/lib/processing/job-metadata.js');
  assert.equal(sanitizeJobError(new Error('line1\nline2\u0000tail')), 'line1 line2 tail');
  assert.equal(sanitizeJobError('x'.repeat(250)).length, 180);
});
