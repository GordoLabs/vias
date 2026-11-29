---
name: safe-migration
description: Change a schema that holds live data without downtime or loss, using the expand/contract pattern, a batched backfill and reversible plain SQL migrations that are dry-run before they ship. Use for any change to an existing table, column, constraint, index or policy, and whenever add-field or add-role-permission touches a table that already has rows.
metadata:
  tiers: core, pack, app
  priority: P0
---

# Migrate safely

Old code and new code both run against the database during a deploy. Every step must work for both, and every step must be undoable.

## Steps

1. Run `place-change` first. The migration ships with the change that needs it and belongs to the module that owns the table. An app never alters a Core or pack table: it uses the extension table or columns that module declares (`add-field`).
2. If the change alters what the module must do, write the requirement with `write-spec`. A schema change that keeps behavior the same declares `--impact none` in its change file.
3. Sort the change:
   - **Additive** (new table, new nullable or defaulted column, new index): one expand migration.
   - **Anything else** (rename, retype, drop, split, `NOT NULL` or a constraint on existing rows, a narrower policy): expand/contract, as separate migrations in separate deploys:
     1. **Expand:** add the new structure beside the old. Deploy code that writes both and still reads the old.
     2. **Backfill:** copy old rows into the new structure.
     3. **Switch:** deploy code that reads the new and stops writing the old.
     4. **Contract:** drop the old structure, in a later change, once nothing deployed reads it.
4. Create one file per step. Never name or number one by hand:

   ```bash
   node skills/safe-migration/scripts/new-migration.ts add_issues_due_on
   ```

   The script writes `migrations/<UTC timestamp>_<name>.sql` at the repository root (the app's own stream in an app's repository, the Core and pack stream in the platform; a module directory as a second argument writes into `<module>/migrations/` instead) with an empty `-- migrate:up` and `-- migrate:down` section, the format dbmate runs.
5. Write both sections in plain SQL.
   - `down` undoes exactly what `up` did, in reverse order.
   - A contract's `down` can restore structure but not data. Say so in a comment at the top of the file, and do not ship it until the backfill is verified.
   - Add a check or foreign key constraint to a table with rows in two steps: add it `NOT VALID`, then `VALIDATE CONSTRAINT` in a later statement. For `NOT NULL`, validate a `CHECK (<column> IS NOT NULL)` that way first, then set `NOT NULL`.
   - Build an index on a table with rows using `CREATE INDEX CONCURRENTLY`. It cannot run in a transaction, so mark that file's sections `-- migrate:up transaction:false` and `-- migrate:down transaction:false`.
6. Write the backfill so it can be stopped and rerun: batches by primary key range, each touching only rows not yet copied (`WHERE new_column IS NULL`). A large table is backfilled by a background job in the module's language (graphile-worker, Procrastinate, db-scheduler or River). `core/jobs` is not built, so until it is, write the backfill as its own migration file of batched `UPDATE` statements.
7. Dry-run against a scratch database loaded from a copy of the live schema, with data if you can get it. dbmate is not installed by this repository and the one CLI that will wrap it is not built, so install dbmate yourself and run it directly:

   ```bash
   pg_dump --schema-only "$SCRATCH_DATABASE_URL" > "$TMPDIR/before.sql"
   dbmate --url "$SCRATCH_DATABASE_URL" --migrations-dir <module>/migrations --no-dump-schema up
   dbmate --url "$SCRATCH_DATABASE_URL" --migrations-dir <module>/migrations --no-dump-schema rollback
   pg_dump --schema-only "$SCRATCH_DATABASE_URL" | diff "$TMPDIR/before.sql" -
   dbmate --url "$SCRATCH_DATABASE_URL" --migrations-dir <module>/migrations --no-dump-schema up
   ```

   `rollback` undoes one migration, so run it once per new file. The dry run passes when the diff shows nothing but dbmate's own `schema_migrations` table, the second `up` succeeds, and row counts match before and after. Never point it at a live database.
8. Regenerate the typed database code from the migrated schema with the module's tool: Drizzle (TypeScript), sqlacodegen for SQLAlchemy 2 (Python), jOOQ (Java), sqlc (Go). The templates are not built, so run the tool by its own documentation and write the exact command in the module's `AGENTS.md`. Never edit generated code by hand.
9. Prove it. Under the module's `tests/golden/`, add a test with `[ID]` in its title that writes rows in the old shape, applies the migration, and reads them back correctly. Use the language's runner (Vitest, pytest, JUnit 5, go test) and have it write JUnit XML into `.reports/junit/`. For an `--impact none` change, the existing golden tests must pass after every step instead.
10. Run `update-context`: the contract if the public surface changed, and a note in `AGENTS.md` naming any old structure still waiting for its contract step.
11. Finish with `run-checks`.

## Never

- Edit, rename or delete a migration that has been applied anywhere. Write a new one.
- Put expand and contract in the same migration or the same deploy.
- Drop, rename or retype in place something deployed code still reads or writes.
- Use a language's own migration tool in place of plain SQL without a decision record (`write-adr`).
- Ship a migration whose `down` section is empty or was never run.
