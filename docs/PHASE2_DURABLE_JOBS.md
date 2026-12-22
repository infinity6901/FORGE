# Phase 2.1: Durable job metadata

This increment adds a metadata-only SQLite job table and guarded repository
operations. It does not add a file engine, task worker, or migration execution.

## Data boundary

The database stores Telegram's file_id, owner/chat identifiers, operation
metadata, state, attempts, lease metadata, timestamps and bounded error text.
It never stores uploaded or processed bytes. A future worker must retrieve
source bytes from Telegram when it starts processing.

## Concurrency and idempotency

- (user_id, idempotency_key) is unique.
- Job insertion uses one INSERT OR IGNORE statement.
- Claiming is one conditional UPDATE WHERE id = ? AND state = QUEUED.
  A successful claim updates exactly one row; competing claims should see zero.
- State transitions are conditional on owner, job ID and expected prior state.
- No multi-statement transaction is assumed.
- Leases are metadata only in this increment. Lease recovery and reclaim policy
  must be implemented and tested before a worker is allowed to execute jobs.

## Task behavior

Telegram Serverless tasks run at most once and have no automatic retries.
They can enqueue themselves again with a delay. Task IDs cannot be listed or
cancelled. Therefore task enqueueing must be treated as a best-effort trigger,
while SQLite remains the source of truth. A later worker increment must add
explicit retry scheduling and stale-lease recovery.

## Deliberately not included

- No file bytes in SQLite, KV, cache, task payloads or logs.
- No automatic migration.
- No worker that can claim and strand jobs.
- No file transformation engine.
- No claim of exactly-once Telegram delivery.
- No assumption of multi-statement transaction support.

## Validation required before deployment

1. Run unit tests and inspect generated migration SQL.
2. Review the migration before applying it with tgcloud migrate.
3. Exercise duplicate insert and simultaneous claim behavior in the actual
   Serverless runtime.
4. Verify task enqueue failure and delayed retry behavior before connecting
   task execution to this repository.

## Worker lifecycle primitives

The worker-lifecycle increment adds bounded exponential retry timing, stale
lease disposition, lease-token-guarded worker completion, and conditional stale
lease recovery. A stale job is requeued only while attempts remain; otherwise
it becomes FAILED. Recovery updates recheck the observed lease token and
expiry to avoid overwriting a newer claim.

These are repository primitives, not an enabled worker. Before scheduling
production work, verify SDK query semantics in the actual Serverless runtime,
run migration review, and test concurrent claims/recovery against the real
SQLite adapter. Telegram delivery remains at-least-once/best-effort unless a
separate idempotent delivery strategy is implemented.
