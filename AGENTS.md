# Instructions for contributors and coding agents

- FORGE is a free, multi-user Telegram bot running exclusively on Telegram Serverless.
- Do not add VPS services, external worker servers, paid tiers, or arbitrary daily quotas.
- Respect Telegram platform ceilings, operation-specific safety limits and load shedding.
- Keep deployable JavaScript under `tgcloud/`; handlers, endpoints and tasks stay flat. Only `lib/` may use subdirectories.
- Use the official `sdk` package in runtime modules. Avoid unsupported Node-only APIs.
- File bytes are transient. Never persist uploaded or processed file contents.
- Validate magic bytes, sizes, ownership, callbacks and output bytes. Treat archives as hostile input.
- Never log file contents, credentials, or sensitive user content.
- Run `npm run verify` before committing.
- Never apply database migrations automatically in normal deployment.
- Do not claim an engine is supported until it passes deployed compatibility and security tests.
