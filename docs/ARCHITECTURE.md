# FORGE architecture

FORGE is a free, multi-user Telegram file and data utility bot. All execution must remain inside Telegram Serverless. No VPS, external worker, or third-party processing backend is part of the design.

## Current implementation
- Telegram intake for documents, photos, audio, video, animation, voice, video notes and stickers.
- Signature-first format identification and conservative text heuristic.
- SHA-256 using Web Crypto.
- 20 MiB application download ceiling.
- No intentional persistence of file bytes.

## Processing contract
Future engines should expose `id`, `operations`, `inspect(bytes, context)`, `process(bytes, operation, options, context)`, and `validateOutput(bytes, operation, context)`. Engines accept byte arrays, return byte arrays/metadata, and never persist user files.

## Job lifecycle
Planned states: `PENDING`, `VALIDATING`, `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `REJECTED`, `EXPIRED`, optionally `CANCELLED`. Every job must be bound to its initiating Telegram user and chat. State transitions must be idempotent.

## Security
- Detect by magic bytes; never trust filename or MIME claims alone.
- Enforce limits before/after download and before output delivery.
- Treat archives as hostile: traversal, symlinks, nested archives, entry count, expanded size and compression ratio need independent limits.
- Never execute uploaded content.
- Validate callback ownership and payloads server-side.
- Never log file bytes, credentials, or sensitive user content.
- Keep only minimum metadata required for jobs and abuse prevention.
- Apply per-operation safety limits and load shedding.

## Platform boundaries
Deployable JavaScript belongs under `tgcloud/schema.js`, `tgcloud/lib/`, `tgcloud/handlers/`, `tgcloud/endpoints/`, and `tgcloud/tasks/`. Handler, endpoint and task directories remain flat.

## Roadmap
1. Validate Phase 0 in real Serverless runtime.
2. Measure runtime, memory, file transfer and output ceilings.
3. Prototype PDF, ZIP, QR, image, CSV, XML and JSON libraries.
4. Add only engines that pass runtime and security tests.
5. Add metadata/task orchestration when justified.
6. Expand supported formats incrementally; document unsupported heavy operations.
