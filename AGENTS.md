# Repository guide

One monorepo for Core, packs, tenants and the tooling around them. Code is placed by ownership tier, and the checks in `checks/` enforce that placement with no AI involved.

## Layout

| Path                   | What lives there                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `core/<module>`        | Core modules: `auth`, `data`, `jobs`, `ui-kit`, `connectors-sdk`. One thin kit per backend language |
| `packs/<pack>`         | Shared packs: industry, niche and cross-industry. Packs may depend on packs. First: `internal-ops`  |
| `tenants/<tenant>`     | Each system we build is one tenant. First: `issue-tracker` (dogfood)                                |
| `templates/`           | One service template per backend language: TypeScript, Python, Java, Go                             |
| `migrations/`          | Plain SQL migrations for Core and packs. An app keeps its own in its `migrations/` directory        |
| `skills/`              | Agent Skills (`SKILL.md` folders), harness-agnostic                                                 |
| `checks/`              | The check CLI and CI gate                                                                           |
| `mcp/`                 | MCP server: contracts, component catalog, check results                                             |
| `builder/`             | Our optional builder agent, a thin layer over the above                                             |
| `.changes/`            | One change file per change: declared spec impact and ticket link                                    |
| `spec/retired-ids.txt` | Requirement IDs that must never be reused                                                           |
| `personas/`            | One file per Core persona. Packs and tenants keep theirs in their own `personas/`                   |
| `docs/adr/`            | Decision records and their index                                                                    |

Every module has a `SPEC.md` (what it must achieve), an `AGENTS.md` (purpose, rules, extension points, do-not-touch), `contracts/` and `tests/golden/`.

## Rules

1. **Tiers point one way.** Core never imports packs or tenants. Packs never import tenants. Tenants never import each other.
2. **Modules meet at their public surface.** Code other modules must not use goes under an `internal/` directory.
3. **Requirements are proven.** Every active requirement in a `SPEC.md` names a persona and has a passing test with `[ID]` in its title.
4. **The spec changes with the behavior.** Every change adds one file under `.changes/` declaring its spec impact, and the declaration must match the `SPEC.md` diff.
5. **Decisions are recorded.** A choice that departs from a default or from the design goes in `docs/adr/`.

The formats for requirements, test tags, change files and personas are in `checks/AGENTS.md`.

## Before asking for review

```bash
pnpm install    # once: TypeScript and Biome
pnpm lint       # format and lint
pnpm typecheck
pnpm db:up      # once per session: a throwaway Postgres for the issue tracker's tests (needs Docker)
pnpm test       # writes JUnit reports to .reports/junit
pnpm check      # spec, boundaries, proof, changes, drift
```

`node checks/src/cli.ts spec boundaries` needs nothing installed. To run it on every commit: `git config core.hooksPath .githooks`.

## Not built yet

`checks/` is built, `skills/` holds the 27 P0 skills and two for forks (`skills/README.md` lists them, and says which steps are by hand until the module they script exists), and the `issue-tracker` tenant is one slice end to end in TypeScript (ADR-0004). The tenant carries, for now, what Core will own: its row-level security, identity and telemetry (listed as stand-ins in its `AGENTS.md`). Everything else is a placeholder with an empty spec: the Core modules, the pack, the templates, the MCP server and the builder.

ADR-0005 is accepted and not applied yet: this repository becomes the platform (Core, packs, checks, skills, templates), each app gets its own repository, an organization gets an app as a fork it can build and run without us, and the platform reaches them as a pinned git tag and a skills plugin. The repositories live on GitHub under GordoLabs. The parts that keep a fork mergeable are built: customization records, the `drift` check, and the `record-customization` and `merge-upstream` skills. `tenants/issue-tracker` stays here until it is extracted and must not import from this repository by relative path. Until then, the layout and rules above describe the repository as it is.

## Working with the skills

Start a task with `orient`, then `place-change`. Change what a module must do with `write-spec`, build with the skill for the job (`add-entity`, `add-workflow`, `compose-screen` and the rest), record decisions with `write-adr`, and finish with `update-context` and `run-checks`.
