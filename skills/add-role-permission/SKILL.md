---
name: add-role-permission
description: Add a role or an access rule as a role definition, a Postgres row-level security policy, UI gating and permission tests, plus the identity-provider group-to-role mapping when the role should be assigned automatically. Use when a request says who may or may not see or do something.
metadata:
  tiers: core, pack, app
  priority: P0
---

# Add a role or permission

The database enforces access. Routes and screens only reflect it.

## Steps

1. Run `place-change`. A role every system needs is Core (`core/auth`). A role an industry shares is a pack's. A role one app's users need is the app's. A role only one organization uses belongs in its fork of the app. The policy belongs to the module that owns the table it guards.
2. Run `write-spec`. A role usually matches a persona, so run `write-persona` if none fits. Write one requirement per access rule, and state both sides so both can be tested: who can, and who cannot. Take IDs from `skills/write-spec/scripts/next-id.ts`.
3. Define the role. Roles and role assignments are rows in Postgres, in tables `core/auth` owns. `core/auth` is not built, so until it is, an app keeps a stand-in: its role tables come from its own migrations, its code sits under the app's `internal/`, its `AGENTS.md` lists it as a stand-in for `core/auth`, and `write-adr` records it. Add the role with a migration:

   ```bash
   node skills/safe-migration/scripts/new-migration.ts add_role_product_manager
   ```

   `-- migrate:up` inserts the role. `-- migrate:down` deletes it.
4. Write the policy in a migration, in plain SQL: `CREATE POLICY` in `-- migrate:up`, the matching `DROP POLICY` in `-- migrate:down`.
   - The table must already have row-level security enabled (`add-entity` step 4). If it does not, enable it in this migration and add a policy for every existing rule first, or every row disappears.
   - Write one policy per rule and per command (`SELECT`, `INSERT`, `UPDATE`, `DELETE`), not one policy that does everything.
   - A policy reads the current user's roles from the role tables. It never names a user and never calls outside the database.
   - Adding a policy to a table that has others widens access. Narrowing an existing policy on a table with rows changes what running code can see, so it goes through `safe-migration`.
5. Dry-run the migrations against a scratch database: up, rollback, up, as in `safe-migration` step 7.
6. Gate the UI, in React and TypeScript. Hide or disable the control for a user who lacks the role, and show the API's refusal plainly when one comes back anyway. The UI learns the user's roles from the API, not from the identity provider's token. The kit that serves them (`core/auth`) is not built, so until it is, the app's stand-in exposes the current user's roles through one operation in its contract.
7. Only if the role should be assigned automatically: add the identity-provider group-to-role mapping. It is app configuration, read by the identity connector in `core/auth`. The connector is not built and `sync-identity` is not written, so nothing can read a mapping yet. Leave that requirement `proposed`, and say in the app's `AGENTS.md` that the role is assigned by hand until the connector exists.
8. Write the permission tests under the module's `tests/golden/`, each with a requirement's `[ID]` in its title, in the language's runner (Vitest, pytest, JUnit 5, go test):
   - for every rule, one test that a user with the role can, and one that a user without it cannot;
   - run them against Postgres as a role that is neither superuser nor table owner, because both bypass row-level security;
   - where a control is gated, a Playwright test that the control is absent or disabled for a user without the role.

   In the platform, `pnpm test` runs only the check CLI's tests today, so run these runners yourself with JUnit XML written into `.reports/junit/`. Set each requirement to `active` when both of its tests pass.
9. Run `update-context`: the role and what it may do in the module's `AGENTS.md`, any new operation in `contracts/`, and any stand-in.
10. Finish with `run-checks`.

## Never

- Enforce a rule only in a route or in the UI. If the policy is missing, the rule does not exist.
- Ask the identity provider whether a request is allowed. Access checks must work when the provider is unreachable.
- Test a policy as a superuser or as the table's owner.
- Give the application's database role `BYPASSRLS`, or disable row-level security to make a test pass.
- Add a role for one app or one organization to Core or a pack.
