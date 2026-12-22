# FORGE 🔨

A free, multi-user file and data toolkit for Telegram Serverless.

> Status: Phase 2 processing infrastructure is under development. The current deployed baseline supports file inspection and text/data utilities. The Phase 2 branch adds an engine contract, bounded processing coordinator, ownership checks, safe output handling and explicit job-state transitions. No PDF, image or archive transformation engine is registered yet.

## Current baseline features
- /start and /help
- Telegram document, photo, audio, video, animation, voice, video note and sticker intake
- Signature-first identification for common formats
- SHA-256 checksum via Web Crypto
- 20 MiB conservative download ceiling
- Text/data commands: JSON format/minify, Base64, URL encode/decode, SHA-256 and CSV summary
- No intentional persistence of file bytes

## Phase 2 processing foundation
- Engine contract: `id`, `operations`, `inspect()`, `validate()` and `process()`
- Operation identifiers validated and checked for duplicate registration
- Explicit job lifecycle: PENDING, VALIDATING, QUEUED, PROCESSING and terminal outcomes
- Per-request Telegram user ownership check
- Input/output byte ceilings and filename sanitization
- Output shape validation before delivery
- Engine failures return bounded, sanitized error text

The coordinator currently runs a job within one Serverless invocation. It is **not** a durable queue and does not claim cross-invocation concurrency control, retries or cancellation. Those require a storage-backed metadata design and verified Serverless SDK primitives. File bytes must remain transient and must never be written to SQLite or logs.

## Development
Requires Node.js 20+ and npm.

```bash
npm install
npm run verify
```

Enable Serverless in @BotFather, then run `npx tgcloud login`, `npx tgcloud status`, and `npx tgcloud push`. Use the BotFather CLI Access token, not the Bot API token.

## GitHub Actions
CI validates structure and runs tests. Deploy runs on relevant main-branch changes and manual dispatch. Add the repository Actions secret `TGCLOUD_TOKEN` containing the Serverless CLI Access token. Migrations are never automatic.

See [deployment](docs/DEPLOYMENT.md), [architecture](docs/ARCHITECTURE.md), and [Phase 0 checklist](PHASE0.md).
