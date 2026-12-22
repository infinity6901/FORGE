# FORGE 🔨

A free, multi-user file and data toolkit for Telegram Serverless.

> Status: Phase 0 prototype. The current code inspects incoming files, detects common formats and returns a SHA-256 report. PDF conversion, archive extraction, OCR, image transformations, audio conversion and video transcoding are not implemented yet.

## Current features
- /start and /help
- Telegram document, photo, audio, video, animation, voice, video note and sticker intake
- Signature-first identification for common formats
- SHA-256 checksum via Web Crypto
- 20 MiB conservative download ceiling
- No intentional persistence of file bytes

## Quick start
Requires Node.js 20+ and npm.

```bash
npm install
npm run verify
```

Enable Serverless in @BotFather, then run `npx tgcloud login`, `npx tgcloud status`, and `npx tgcloud push`. Use the BotFather CLI Access token, not the Bot API token.

## GitHub Actions
CI validates structure and runs tests. Deploy runs on relevant main-branch changes and manual dispatch. Add the repository Actions secret `TGCLOUD_TOKEN` containing the Serverless CLI Access token. Migrations are never automatic.

See [deployment](docs/DEPLOYMENT.md), [architecture](docs/ARCHITECTURE.md), and [Phase 0 checklist](PHASE0.md).
