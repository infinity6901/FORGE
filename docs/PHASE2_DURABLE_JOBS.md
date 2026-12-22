# Phase 2: Durable jobs and worker lifecycle

## Data boundary

The SQLite job table stores Telegram file IDs, owner/chat identifiers, operation
metadata, state, attempts, lease metadata, timestamps and bounded error text.
It never stores uploaded or processed bytes. A future worker retrieves source
bytes from Telegram when it starts processing.

## Concurrency and idempotency

- (user_id, idempotency_key) is unique.
- Job insertion uses one INSERT OR IGNORE statement.
- Claiming is one conditional UPDATE and increments attempts atomically.
- Claims require a due QUEUED job, an unexpired job and attempts below max.
- Worker claims and completion transitions require bounded opaque lease tokens.
- Completion is guarded by job ID, PROCESSING state and the current lease token.
- Stale lease recovery rechecks the observed lease token and expiry in its
  conditional update, so an old scan cannot overwrite a newer claim.
- No multi-statement transaction is assumed.

## Retry and recovery policy

- Retry delay grows exponentially from 2 seconds and is capped at 5 minutes.
- An expired processing lease is requeued only if the job remains unexpired and
  has attempts remaining.
- An expired job becomes EXPIRED. A job at its attempt ceiling becomes FAILED.
- Recovery scans are bounded and each row is updated conditionally.
- The worker lifecycle helpers are policy primitives, not a registered worker.

## Task behavior and deployment boundary

Telegram Serverless tasks run at most once and have no automatic retries.
They can enqueue themselves again with a delay. Task IDs cannot be listed or
cancelled. SQLite remains the source of truth; task enqueueing is only a
best-effort trigger.

No worker is registered or scheduled by this increment. No migration is
executed automatically. Before enabling workers, review migration SQL and
verify conditional update semantics, simultaneous claims, lease recovery and
task enqueue failure behavior against the hosted Serverless SQLite adapter.

## Deliberately not included

- No file bytes in SQLite, KV, cache, task payloads or logs.
- No automatic migration.
- No worker registration or job scheduling.
- No file transformation engine.
- No claim of exactly-once processing or Telegram delivery.

## Phase 2.4: scheduled recovery orchestration

The `forgeRecoverJobs` task is registered in `tgcloud/tasks/` and scheduled
every five minutes in UTC, but is deployed disabled until the jobs
schema migration has been explicitly applied. Once enabled, each run:
1. expires up to 100 due non-processing jobs;
2. recovers up to 100 stale or malformed processing leases;
3. relies on conditional database updates so overlapping/manual invocations
   cannot overwrite a newer state or lease.

The sweep is bounded to 500 records per operation even if invoked with a larger
input. It stores no file bytes and logs only aggregate counts. The cron tick is
a recovery safety net, not a job processor: no file engine is registered and
no queued job is claimed for processing in this phase. A scheduled tick can be
skipped while its previous run is still active; the next tick retries the
database sweep. Recovery is therefore eventual/best-effort, not real-time.

The schedule is deployed with a full `tgcloud push`. It is intentionally
configured with `enabled: false` because the jobs table still requires its
explicit database migration. After the migration is applied and verified, set
the schedule to enabled and deploy the config. This phase does not run that
migration.
