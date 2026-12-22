import { table, text, integer, index, uniqueIndex } from 'sdk/db';

// File bytes are deliberately excluded. Telegram file_id is retained only so a
// future worker can request the bytes again from Telegram when processing starts.
export const jobs = table('forge_jobs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  chatId: integer('chat_id').notNull(),
  sourceFileId: text('source_file_id').notNull(),
  sourceFileName: text('source_file_name').notNull(),
  sourceMime: text('source_mime'),
  sourceSize: integer('source_size'),
  operationId: text('operation_id').notNull(),
  paramsJson: text('params_json').notNull().default('{}'),
  idempotencyKey: text('idempotency_key').notNull(),
  state: text('state').notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  nextAttemptAt: integer('next_attempt_at'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: integer('lease_expires_at'),
  lastError: text('last_error'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, (t) => ({
  idempotency: uniqueIndex('uq_forge_jobs_idempotency').on(t.userId, t.idempotencyKey),
  stateDue: index('idx_forge_jobs_state_due').on(t.state, t.nextAttemptAt),
  expiry: index('idx_forge_jobs_expiry').on(t.expiresAt),
}));
