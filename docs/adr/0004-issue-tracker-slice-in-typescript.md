# ADR-0004: The issue tracker slice in TypeScript

**Status:** proposed (2026-11-29). The departures from Core v0 Stack listed under Decision await Scott's call: conform, or accept this record.

## Context

The issue tracker is the first system built on the stack, and the first slice has to exist end to end in one language before any of it is generalized: migration, row-level security, contract, API, a screen, golden tests, a performance budget, telemetry and a deploy. The Core modules it would normally stand on (`auth`, `data`, `ui-kit`) and the service templates are still placeholders. The tenant spec also rules out roles, permissions and any grouping of issues.

## Decision

- **TypeScript is the one language** for this slice: it is the language of the check CLI, so the repository needs no second toolchain yet.
- **Node runs the `.ts` sources directly, with no build step**, as the check CLI does, so the code stays within erasable syntax.
- **Departures from Core v0 Stack.** The slice was built before the TypeScript template exists, with the fewest moving parts:
  - `node:http` with a small route table, where the stack prescribes Hono;
  - SQL through the `pg` driver, where it prescribes Drizzle;
  - hand-written request validation and response types, where it prescribes types generated from `contracts/openapi.yaml` (the tests validate every response against the contract instead);
  - a screen in plain HTML and ES modules, where it prescribes React and the UI kit;
  - development default passwords in `deploy/compose.yaml`, overridable from the environment, where it prescribes SOPS. The Compose file is a development deploy only.
- **The tenant carries what Core will own.** Row-level security conventions, identity and telemetry setup live under `tenants/issue-tracker/src/internal/` until a second consumer shows what is actually shared. Nothing was added to `core/`.
- **Identity is the `X-User-Id` header.** The spec leaves identity to the implementation and puts sign-in out of scope. The header names a seeded user and is not verified; it is a stand-in for `core/auth`, not a security boundary against a hostile caller.
- **Row-level security enforces "a known current user", not tenancy or ownership.** The spec says every user sees and may change every issue, so there is no row to hide from one user and show another, and adding an owner or organization column would model a grouping the spec excludes. The API connects as `issue_tracker_app`, a role that owns nothing, and sets `app.current_user_id` per transaction. Policies make issues invisible and unwritable without a known user, and pin the reporter of a new issue to the current user. Column grants, not policies, make title, description, impact, reporter and creation time immutable and deletion impossible. User names are readable without identity, so a client can offer the list of users to act as.
- **Issue numbers come from a counter row, not a sequence.** A sequence leaves a gap when an insert rolls back, and the spec wants numbers sequential with none consumed by a rejected request. The cost is that creations serialize on one row.
- **The contract is checked on every test call.** The golden tests' HTTP client validates each response against `contracts/openapi.yaml`, so the contract cannot drift from the API without a test failing.
- **The screen is plain HTML and ES modules served by the API.** Rendering is a pure function (`web/view.js`) that the golden tests import, which is how "shown as not set" requirements are proven without a browser. It moves to `core/ui-kit` components when those exist.
- **Telemetry is OpenTelemetry, instrumented by hand.** One server span per request, one span per database transaction, a request-duration histogram, and JSON logs carrying the trace id. Auto-instrumentation needs a loader hook that does not fit running TypeScript sources directly. Export is OTLP/HTTP, enabled by `OTEL_EXPORTER_OTLP_ENDPOINT`.
- **Users are a development fixture, not a migration.** `deploy/dev-seed/users.sql` is applied by Compose and the test harness. With header identity a known user id is a credential, so fixed ids must not ship in the shared migration stream.
- **Tests need a real Postgres.** `pnpm test` expects one on port 54329 (`pnpm db:up`, or the service in CI) and creates a throwaway database per test file from the migration files. Row-level security cannot be proven against a fake.

## Alternatives

- **Conform to Core v0 Stack now** (Hono, Drizzle, generated types, React, SOPS). It is where the slice must end up, but each piece would be chosen and wired here, in a tenant, before the template and Core modules that should own that wiring exist.
- **Build `core/auth`, `core/data` and the template first.** That generalizes from zero consumers; the slice exists to show what they need.
- **A sequence for issue numbers.** Simpler and concurrent, but it gaps on rollback.
- **Seeding users in a migration.** Simplest for the demo, and it hands every deployment four working identities.

## Consequences

- `pnpm test` no longer runs with nothing but Node; it needs Docker or a Postgres. `node checks/src/cli.ts spec boundaries` still needs nothing.
- When `core/auth` and `core/data` are built, the header and the tenant's own policies are the first things to replace, and R020 is the requirement that must keep passing.
- The TypeScript service template should be extracted from this tenant rather than written fresh.
