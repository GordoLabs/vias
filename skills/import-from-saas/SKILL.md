---
name: import-from-saas
description: Move a tenant's data out of a SaaS tool we are replacing. Export from the source by API or CSV, map its fields to our entities, dry run, import, and produce a reconciliation report. Use when a tenant is moving off an outside tool and its existing records must arrive in our system.
metadata:
  tiers: tenant
  priority: P0
---

# Import from a SaaS tool

The steps are the same for any source tool. There is no importer library yet, so the first import from a tool builds its importer by hand inside the tenant.

## Steps

1. Name the source tool, the tenant, and the records to move (for example issues, users, comments). Run `place-change`: the importer is tenant code under `tenants/<name>/internal/`, listed under "Stand-ins" in the tenant's `AGENTS.md` as standing in for the shared importer library, and recorded with `write-adr`.
2. Write the requirements with `write-spec`, before any code: which records and fields arrive, that running the import twice creates nothing twice, and what happens to a record that cannot be mapped.
3. Get access from the user. Ask them for the export file, or for API credentials with read-only scope. They put credentials in their own shell environment or in a `.env` file, which git ignores; the importer reads them from the environment. You do not type them, echo them, or copy them anywhere.
4. Export. Pull every record through the tool's API or its CSV export into a directory outside the repository. The export is the customer's data: it is never committed. Read only; never write to or delete from the source tool.
5. Map fields to our entities. Write the mapping as a file in the tenant, next to the importer: each source field, the entity and field it lands in, any conversion, and each field dropped with the reason.
   - The targets are the entities in the tenant's and its packs' `contracts/` and `SPEC.md`.
   - A source field with no home is dropped with a reason, or the entity gains a field first as its own requirement (`add-field`). Do not overload an existing field.
   - Keep the source record's ID on the imported record. Re-runs and the reconciliation both match on it.
6. Prove the mapping. Add a small made-up sample of the source format under the tenant's `tests/golden/`, and golden tests tagged `[ID]` that run the importer on it: fields land where the mapping says, a second run changes nothing, an unmappable record is rejected with a reason.
7. Dry run against the real export. The importer validates and maps every record and writes nothing, then prints per entity: read, would create, would update, rejected with reasons. Fix the mapping until every rejection is explained.
8. Show the user the dry-run counts and get their go-ahead. Then import, into a database that has a backup, in batches that each commit or roll back whole, keyed on the source ID. The importer is plain deterministic code: it calls no model while it runs.
9. Write the reconciliation report, outside the repository, and give it to the user:
   - per entity: records in the export, created, updated, skipped, rejected (each with source ID and reason);
   - export count equals created plus updated plus skipped plus rejected, or the difference is explained;
   - sums of numeric fields that matter (amounts, quantities) match between export and database;
   - a sample of records compared field by field.
10. Run `update-context`: the tenant's `AGENTS.md` says how to run the importer and lists it under "Stand-ins". Set each requirement `active` once its tagged test passes.
11. Write the change file with `skills/write-spec/scripts/new-change.ts` (`--impact adds`), then finish with `run-checks`.

## Never

- Put a credential, token, export file or reconciliation report in the repository, a change file, a decision record or a log line.
- Use real customer records as test fixtures.
- Import without a dry run and the user's go-ahead.
- Drop a record silently. Every record in the export is created, updated, skipped or rejected with a reason.
- Change or delete anything in the source tool.
- Put the importer in `core/` or a pack to serve one tenant. Sharing it is a later change of its own.
