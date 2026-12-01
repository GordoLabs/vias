---
name: add-field
description: Add a new attribute to an existing record end to end, through the database, the contract, the API, the UI form and table, the app's CLI and MCP tools, and the tests. Uses the owning module's extension table or columns when an app adds a field to a Core or pack entity. Use when a record that already exists needs to hold or show something new.
metadata:
  tiers: core, pack, app
  priority: P0
---

# Add a field

A field is done when a user can enter it, save it and see it again, and a test proves each of those.

## Steps

1. Run `place-change` and answer two questions: which module owns the entity, and which tier wants the field.
   - **Same module:** the field is a column on the entity's own table.
   - **A higher tier wants it** (an app field on a Core or pack entity, a pack field on a Core entity): the field goes in the extension table or columns the owning module declares under "Extension points" in its `AGENTS.md`. If it declares none, stop. The owner needs one first, which is its own change in that tier (`add-extension-point`).
2. Run `write-spec` in the module that wants the field. One requirement per outcome: what the persona can now record or see, the allowed values, and what happens to records that have no value. Take IDs from `skills/write-spec/scripts/next-id.ts`.
3. Change the database with `safe-migration`. The table has rows, so:
   - an optional field is one expand migration adding a nullable or defaulted column;
   - a required field is expand, backfill, then the `NOT NULL` constraint, in that order;
   - an extension table created for this field is new, so it also gets `ENABLE ROW LEVEL SECURITY` and its policies in the same migration, as in `add-entity` step 4.
4. Check access. A new column is covered by the table's existing policies. If only some roles may read or set the field, that rule is `add-role-permission`.
5. Add the field to the contract. Edit the entity's schema in the OpenAPI document under the `contracts/` of the module that owns the field. An optional property is backward-compatible. A property that becomes required in a request breaks consumers and needs a decision record (`write-adr`).
6. Regenerate, do not hand-edit, with the tool for the module's language:
   - contract types and validators: openapi-typescript + Zod (TypeScript), datamodel-code-generator into Pydantic (Python), OpenAPI Generator (Java), oapi-codegen (Go);
   - database code from the migrated schema: Drizzle, sqlacodegen into SQLAlchemy 2, jOOQ, sqlc;
   - the UI's client: openapi-typescript.

   `templates/` is empty, so run each tool by its own documentation, using the commands recorded in the module's `AGENTS.md`, or record them there if you are the first.
7. Carry the field through the API. The routes that create, update and return the entity read and write it, validated by the regenerated types. Allowed values are rejected by the contract, not by hand-written checks beside it.
8. Add it to the UI, in React and TypeScript: an input on the form, a column or line where the record is shown, and an explicit "not set" state. Build from `core/ui-kit` and pack components. `core/ui-kit` is not built, so until it is, an app keeps its components in its own repository, built on shadcn/ui and Tailwind. To show an app field inside a pack component, use its props or slots (`customize-component`). Never copy the component.
9. Prove it under the module's `tests/golden/`, each test with a requirement's `[ID]` in its title:
   - a contract test in the language's runner (Vitest, pytest, JUnit 5, go test): the field is saved and returned, a bad value is rejected, and a record created before the field existed still reads correctly;
   - a Playwright test that enters the field on the form and sees it in the table.

   In the platform, `pnpm test` runs only the check CLI's tests today, so run these runners yourself with JUnit XML written into `.reports/junit/`. Set each requirement to `active` when its test passes.
10. Make it reachable by an assistant. Describe the property in the contract for an agent (what it means, its allowed values, what `null` means), rebuild the app's CLI (`cargo build --manifest-path cli/Cargo.toml`) so its commands and MCP tools carry it, and update any skill in `user-skills/` whose persona sets or reads it (`write-user-skill`). If the app has no CLI yet, run `add-agent-surface`.
11. Run `update-context`. If the field uses an extension point, note it in the module's `AGENTS.md`.
12. Finish with `run-checks`.

## Never

- Alter a Core or pack table, contract or component from an app change.
- Store a field in an untyped JSON column to avoid a migration, unless that column is the owner's declared extension point.
- Add the field to the form without the contract, or to the contract without the column.
- Add a property an agent may set without a description.
- Hand-edit generated types, database code or the client.
- Add a required column to a table with rows in a single migration.
