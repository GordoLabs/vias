---
name: add-entity
description: Add a new kind of business record end to end, in order, as a SQL migration, a row-level security policy, an OpenAPI contract, generated types and database code, API routes, a generated client and contract tests. Use when a request introduces a record the system does not store yet. For a new attribute on a record that exists, use add-field.
metadata:
  tiers: core, pack, app
  priority: P0
---

# Add an entity

The table and the contract are written by hand. Everything between them is generated.

## Steps

1. Run `place-change`. One module owns the entity: its table, its contract and its routes. Find the module's language in its `AGENTS.md`. If none is chosen, run `choose-language` first.
2. Run `write-spec`. Write one requirement per thing a persona can do with the record (create it, read it, list it), and one per access rule. Take IDs from `skills/write-spec/scripts/next-id.ts`. They start `proposed`.
3. Create the migration. Never name one by hand:

   ```bash
   node skills/safe-migration/scripts/new-migration.ts create_issues
   ```

   In `-- migrate:up`, create the table in plain SQL. In `-- migrate:down`, drop it. A new table holds no data, so one migration is enough. Any change to a table that already exists goes through `safe-migration`.
4. Add row-level security in the same migration: `ALTER TABLE <table> ENABLE ROW LEVEL SECURITY`, then one `CREATE POLICY` per access rule from step 2. A table with row-level security on and no policy denies every row, which is the right starting point. The conventions a policy relies on (how it learns the current user and their roles, the columns every table carries) belong to `core/data` and `core/auth`, which are not built. Until they are, an app keeps a stand-in under its `internal/`, lists it in its `AGENTS.md` and records it with `write-adr`.
5. Dry-run the migration against a scratch database: up, rollback, up, as in `safe-migration` step 7.
6. Write the contract. Add the record's JSON Schema and one OpenAPI operation per route to the module's OpenAPI document under `contracts/`. The contract is the source of truth: nothing below is written before it. Give every operation an `operationId` and a `description` written for an agent (when to call it, what comes back, what is refused): the same contract becomes the app's MCP tools and CLI commands (ADR-0009, `add-agent-surface`).
7. Generate, do not hand-write, with the tool for the module's language:

   | Job                            | TypeScript               | Python                                 | Java              | Go             |
   | ------------------------------ | ------------------------ | -------------------------------------- | ----------------- | -------------- |
   | Contract types and validators  | openapi-typescript + Zod | datamodel-code-generator into Pydantic | OpenAPI Generator | oapi-codegen   |
   | Database code, from the schema | Drizzle                  | sqlacodegen into SQLAlchemy 2          | jOOQ              | sqlc + pgx     |
   | Routes                         | Hono                     | FastAPI                                | Spring Boot       | net/http + chi |
   | Tests                          | Vitest                   | pytest                                 | JUnit 5           | go test        |

   `templates/` is empty, so nothing wires these tools yet. Install and run each by its own documentation, and write the exact commands in the module's `AGENTS.md`. Generated files are listed there under "Do not touch".
8. Write the routes in the language's framework. Validate every request and response with the generated types. Run every query as the requesting user, so the policies from step 4 apply. No route filters rows in place of a policy.
9. Generate the client the UI calls from the same OpenAPI document with openapi-typescript. Screens that use it are `compose-screen`.
10. Write the contract tests under the module's `tests/golden/`, each with a requirement's `[ID]` in its title:
    - every operation accepts and returns what the contract says, and rejects what it forbids;
    - a user the policy excludes cannot read or change the row, tested through the database as a role that is neither superuser nor table owner.

    In the platform, `pnpm test` runs only the check CLI's tests today, so run a Core or pack module's own runner with its JUnit reporter writing into `.reports/junit/`. When a requirement's test passes, set it to `active`.
11. Make the record reachable by a person's assistant. In an app that has its agent surface, regenerate it and extend its golden test to the new operations; in one that does not, run `add-agent-surface`. If a persona's job now includes the record, run `write-user-skill`.
12. Run `update-context`: the module's `AGENTS.md` (status, commands, generated files, stand-ins) and the change file's requirement list.
13. Finish with `run-checks`.

## Next

`add-field` for later attributes, `add-role-permission` for access rules beyond the first policies.

## Never

- Stop at the screen. A record a person can use on the screen and their assistant cannot is half built.
- Hand-write or edit types, validators, database code or the client. Change the contract or the schema and regenerate.
- Create a table without row-level security enabled in the same migration.
- Enforce an access rule only in a route or in the UI.
- Add a table to a module in a lower tier than the one `place-change` chose.
- Use an ORM's or a language's own migration tool without a decision record.
