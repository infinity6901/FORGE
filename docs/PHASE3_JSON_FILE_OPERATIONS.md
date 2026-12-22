# Phase 3: JSON file operations

FORGE supports two small-file JSON transformations directly from Telegram.

## Use

Attach a JSON document and put one of these commands in its caption:

- `/jsonprettyfile`: validate and pretty-print the JSON.
- `/jsonminfile`: validate and minify the JSON.

FORGE returns a new `.pretty.json` or `.min.json` document. The original upload is not modified.

## Safety boundary

- Input must be valid UTF-8 JSON.
- Input is limited to 1 MiB for these operations.
- Telegram's normal file download ceiling remains 20 MiB for inspection.
- Output filenames are sanitized and bounded to 160 characters.
- File bytes remain in the current invocation only. They are not stored in SQLite, task payloads, cache or logs.
- Processing is synchronous within the Serverless message handler. This first vertical slice does not use the durable worker queue and does not require the jobs-table migration.

## Next work

Add additional engines behind the same bounded file-operation contract, then integrate durable worker execution only after hosted SQLite claims, task enqueueing and Telegram delivery behavior have been verified.
