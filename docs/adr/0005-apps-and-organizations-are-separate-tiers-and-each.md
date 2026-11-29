# ADR-0005: Apps and organizations are separate tiers, and each app owns its migrations

**Status:** accepted (2026-11-29)

## Context

The repository will hold several applications (the issue tracker, then a shop floor tracker, an inventory manager and others). They may use different technologies, and each organization that rolls them out chooses which apps it runs and where: on a laptop, on separate servers, or on one server in isolated containers.

Today `tenants/<tenant>` means both things. `AGENTS.md` says "each system we build is one tenant", and `create-tenant` also covers "a new company's system". Three things follow:

- There is nowhere to say that one organization runs two apps and another runs one of them with its own theme and overrides.
- `migrations/` is a single stream. The issue tracker's Compose file mounts all of it, so a second app's database would receive the issue tracker's tables, or the two would have to share a database.
- Each app's `deploy/` starts its own Postgres and telemetry. Nothing describes which apps share a host or what they share on it.

## Decision

- **`apps/<app>` is a new tier for deployable systems.** An app has what a tenant has today: `SPEC.md`, `AGENTS.md`, `contracts/`, `tests/golden/`, its code and a `deploy/` directory with its image and Compose file. `tenants/issue-tracker` moves to `apps/issue-tracker`.
- **`tenants/<org>` is one organization.** It holds that organization's configuration of the apps it runs: theme, extension-point implementations, personas and its rollout. It holds no app of its own.
- **Tiers point one way: core < pack < app < tenant.** Apps never import each other, and tenants never import each other (rules B1 and B2 extended to the new tier).
- **Each app owns its migration stream** in `apps/<app>/migrations/`, still plain SQL run by dbmate, and its own Postgres schema. Core and pack migrations stay in the root `migrations/`, and an app's deploy runs those it depends on before its own.
- **A rollout is a file, `tenants/<org>/rollout.yaml`.** It lists the organization's apps and, for each, the target and the Compose profile. Apps listed on the same host may share the platform services (Postgres server, telemetry, reverse proxy) from one shared Compose file under `core/`; each app keeps its own database, database role and container. An app deployed alone starts its own.
- **The language is chosen per app** with `choose-language`, as it is per system today.

## Alternatives

- **Keep one tier and treat each organization's copy of an app as its own tenant.** No move, and the app's code is duplicated or pushed into a pack per app, which makes packs deployable systems rather than shared building blocks.
- **Make each app a pack and each organization a tenant.** Reuses existing tiers, but packs may depend on packs, so apps could import each other and would stop being separately deployable.
- **One shared migration stream with a filter by module name.** The file names already carry the module, but ownership would rest on a naming convention that no check enforces.
- **One repository per app.** The strongest isolation, and it loses the shared checks, skills and Core in one place, which is why the repository is a monorepo.

## Consequences

- A second app can be built, tested and deployed without touching the first, and an organization's choices live in one directory.
- The boundary lint, the check CLI's tier list, `create-tenant`, `deploy`, `place-change` and `orient` must learn the app tier, and a `create-app` skill is needed. The root scripts that name `issue-tracker` become per-app.
- Moving the issue tracker is a rename of its directory, its package and its migration file; no behavior changes.
- Not decided here: how one app consumes another app's contract, and app types outside a web UI with a backend service (native, offline-first, edge). Each gets a record when the first such app needs it.
- Revisit if every organization turns out to run the same apps on the same target, in which case the tenant tier carries nothing but a theme.
