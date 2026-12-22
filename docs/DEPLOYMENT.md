# Deployment and GitHub Actions

## One-time setup
1. In @BotFather, enable Telegram Serverless for the bot.
2. Open Serverless > CLI Access and copy the **CLI Access token**. This is not the Bot API token.
3. Add an Actions secret named `TGCLOUD_TOKEN`.
4. Run `npx tgcloud login` locally if desired. Local credentials are stored under `.tgcloud/`, ignored by Git.
5. Run `npx tgcloud status`, review the diff, then `npx tgcloud push` for the first deployment.

## Automation
- CI runs on main pushes, pull requests and manual dispatch.
- Deploy runs on relevant main pushes and manual dispatch.
- Deployment requires `TGCLOUD_TOKEN`.
- Migrations are not automatic. Manually dispatch deploy and enable `apply_migrations` only after reviewing the schema change.
- Configure the GitHub `production` environment with required reviewers for a human approval gate.

## Rollback
Use Telegram Serverless project history / CLI fetch and restore a reviewed revision. Do not use force push as a routine rollback. Plan forward-fix migrations for irreversible changes.
