# Phase 2.5: Claimed-job worker execution


## Phase 2.5: claimed-job worker execution core

Adds a dependency-injected worker runner for an already-claimed durable job.
It verifies the active lease, fetches Telegram bytes only inside the worker
invocation, validates the engine and operation, validates output bounds, and
delivers before attempting lease-scoped completion.

The runner intentionally does not register a task or enable a schedule yet:
there are no production file engines, and the hosted SQLite/task adapter still
needs an integration test for concurrent claims and lease transitions. The
runner's adapters are explicit so unit tests cannot be mistaken for proof of
hosted-runtime behavior.

A delivery exception is marked `DELIVERY_UNCERTAIN` and is not automatically
retried. Telegram may have accepted a send even when the caller observed a
network error; retrying could duplicate the output. This is a reporting result,
not a persisted job state. A production adapter must reconcile uncertain
delivery before any retry policy is enabled.

The runner never serializes file bytes into task payloads, SQLite metadata or
logs. It rejects missing engines, invalid leases, oversized inputs/outputs and
invalid output names before delivery.
