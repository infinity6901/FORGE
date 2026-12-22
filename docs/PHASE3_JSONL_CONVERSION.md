# Phase 3: JSONL file conversion

FORGE supports two bounded file conversions:

- Attach a JSON Lines file with caption `/jsonltojson` to produce a formatted JSON array.
- Attach a JSON array file with caption `/jsontojsonl` to produce compact JSON Lines.

Each non-empty JSONL record must contain one valid JSON value. Blank records are rejected, and parse errors identify the line number. JSON-to-JSONL requires a JSON array and writes one compact JSON value per line, including scalar, object, array and null values.

Both directions enforce strict UTF-8, a 1 MiB input ceiling, a 1 MiB encoded output ceiling, and sanitized output filenames. Conversion runs synchronously in the Serverless invocation. File bytes remain transient and are not stored in SQLite or logs. No migration or durable worker activation is required.
