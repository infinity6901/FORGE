# Phase 2: Processing infrastructure

This phase establishes the execution boundary before any file-format engine is added.

## Modules

- `tgcloud/lib/processing/limits.js`: shared byte ceilings, operation ID validation and filename normalization.
- `tgcloud/lib/processing/job-state.js`: immutable job records and an explicit transition graph.
- `tgcloud/lib/processing/engine-contract.js`: validates engine shape and prevents ambiguous operation registration.
- `tgcloud/lib/processing/coordinator.js`: validates ownership and input, inspects and validates through the engine, runs the operation, checks output, and reports state changes.

## Engine contract

An engine must provide:

```js
{
  id: 'example-engine',
  operations: ['example.convert'],
  inspect(inputBytes) {},
  validate({ operationId, params, inspection, inputBytes }) {},
  process({ operationId, params, inspection, inputBytes }) {}
}
```

`validate()` must return `{ ok: true, params? }` or `{ ok: false, error }`. `process()` must return `{ bytes: Uint8Array, mime, filename }`. The coordinator rejects empty or oversized input/output and sanitizes the output filename.

## Job lifecycle

```text
PENDING -> VALIDATING -> QUEUED -> PROCESSING -> COMPLETED
                    |         |          |
                    +-> REJECTED / FAILED / EXPIRED / CANCELLED
```

Terminal states cannot be reopened. Invalid transitions and non-monotonic timestamps are rejected.

## Runtime and persistence boundary

The coordinator is deliberately invocation-local. A JavaScript object or module-level map is not a durable queue in a Serverless runtime, and this implementation does not pretend otherwise. It does not store input or output bytes, and it does not introduce a database migration.

Before adding durable queueing, verify the actual Serverless database/transaction and task semantics. Persist only minimal metadata, enforce owner-scoped reads and updates, and use atomic claims/idempotency to prevent duplicate work. Cross-invocation concurrency limits, retries, cancellation and stale-job recovery are not yet implemented.

## Resource policy

- Input ceiling: 20 MiB, matching the current conservative Telegram download boundary.
- Output ceiling: 45 MiB, leaving headroom below Telegram's 50 MB document upload limit.
- Text input ceiling remains 1 MiB in the existing data operation registry.
- Output names are normalized and path/control characters are replaced.
- The elapsed processing budget is checked after an engine returns. It is not an interruptible timeout; the Serverless runtime's own execution limits remain authoritative.

## Test coverage

The Phase 2 test suite covers payload limits, filename normalization, valid/invalid state transitions, engine contract validation, duplicate operation registration, successful processing, user ownership, engine validation rejection, oversized output and thrown engine errors.

No real file engine is included in this phase.
