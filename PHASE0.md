# FORGE Phase 0 checklist

## P0.1 Bootstrap
- [ ] Initialize project with official `npx tgcloud init`
- [ ] Link bot using `npx tgcloud login`
- [ ] Preserve generated `tgcloud.jsonc` and SDK reference
- [ ] Deploy the inspection handler

## P0.2 Binary pipeline
- [ ] Test document upload at 100 KB, 1 MB, 5 MB and 10 MB
- [ ] Test photo, audio, video and archive inputs
- [ ] Compare SHA-256 against an independent local checksum
- [ ] Verify output report delivery
- [ ] Test malformed and empty files

## P0.3 Runtime compatibility
- [ ] Verify Web Crypto, Uint8Array and ArrayBuffer in cloud
- [ ] Measure memory and execution behavior
- [ ] Record actual runtime limits

## P0.4 Platform services
- [ ] Verify SQLite schema/migrations, cache, KV, tasks and cron

## P0.5 Engine feasibility
- [ ] PDF and ZIP library compatibility prototypes
- [ ] QR and image codec compatibility prototypes
- [ ] CSV/XML/JSON utility prototypes

## Exit criteria
- [ ] Cloud file intake and checksum verified
- [ ] Format detection verified against sample corpus
- [ ] No file contents in logs or persistent storage
- [ ] Runtime and memory constraints documented
- [ ] Go/no-go matrix approved for each processing engine
