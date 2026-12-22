# CSV and JSON file conversion

Attach a file and use the command in its caption:

- `/csvtojson`: convert a CSV with a header row into a JSON array of objects.
- `/jsontocsv`: convert a JSON array of objects into CSV.

Both operations enforce the 1 MiB parsing ceiling and strict UTF-8 decoding. CSV parsing handles quoted commas, escaped quotes and embedded newlines, and rejects malformed quoting, duplicate or empty headers, and inconsistent row widths. JSON-to-CSV requires an array of objects. Output filenames are sanitized and bounded.

The operation runs synchronously in the current Telegram Serverless invocation. Input and output bytes are transient and are not persisted. This is intentionally independent of the durable job queue until its hosted execution adapter is verified.


The converter also validates the encoded output against the same 1 MiB ceiling, rejects non-delimiter characters after a quoted CSV field, and removes leading dots from sanitized output basenames.

CSV output quotes string cells consistently for predictable round-tripping.

The output basename is normalized after path-separator removal to avoid leading punctuation.
