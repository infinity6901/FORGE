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


## Lease lifecycle increment

- Worker completion transitions must match the current lease token. A worker
  holding an obsolete token cannot finalize a job after recovery/reclaim.
- Expired processing leases are conditionally recovered using the observed
  lease token and expiry timestamp.
- A non-expired job below its attempt ceiling is returned to QUEUED with
  bounded exponential backoff (2 seconds up to 5 minutes).
- An expired job becomes EXPIRED; a job at its attempt ceiling becomes FAILED.
- Recovery is a bounded scan and per-row conditional update, not a transaction.
  Duplicate scans are safe because only the still-current lease can be changed.

This increment still does not register a task worker or enqueue user jobs.
Before enabling workers, verify these conditional update semantics against the
actual Telegram Serverless SQLite adapter and test simultaneous claim/recovery
in the hosted runtime.
