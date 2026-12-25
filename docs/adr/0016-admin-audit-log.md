# 0016. The admin console's audit log lives in this schema

- **Status:** Accepted
- **Date:** 2026-12-25
- **Applies to:** `lib/db/schema.ts` (`adminAudit`), `lib/db/migrations/0006_admin-audit.sql`, `admin_shadow-garden/lib/db/schema.ts`, `admin_shadow-garden/lib/audit.ts`

## Context

Nothing in this app reads or writes `admin_audit`, so it looks like dead code. It is not. The admin console (`admin_shadow-garden`) writes a row for every guarded action (bans, Pro grants, feedback triage, email campaigns, voice briefs) and shows the log on its Operations page. Its expiry email job also reads the table to avoid sending the same notice twice.

The console owns no migrations. It carries an exact copy of `lib/db/schema.ts`, and its `bun run drift` fails when the two files differ. The table was here before and was removed with the account tables on 2026-08-08. The console still needs it.

## Decision

- `admin_audit` is declared and migrated here, because this repo is the only owner of the database schema.
- `target` has no foreign key. It holds a user id, a component slug or a fixed word, and a row must outlive the account it describes.
- `admin_audit_created_idx` serves the log page, which reads the newest rows first. `admin_audit_action_target_idx` serves the email job, which looks up one action and one target inside a date window.
- Row level security is on with no policy, like every other table here, so the public key cannot read the log.
- `account_favorites` was not brought back. Nobody can sign in, so nothing would write it.

## Consequences

- Do not remove the table because nothing here imports it. Check the console first.
- After a change to `lib/db/schema.ts`, copy the file to the console and run `bun run drift` there.
- `scripts/db-teardown-accounts.sql` drops `admin_audit`. It was written for one run against the old schema. Do not run it again.
