# Repository guide

The platform repository: Core, packs and the tooling around them. Each app lives in its own repository, pins a tag of this one and checks it out into `.platform/`; an organization gets an app as a fork (ADR-0005). The repositories are on GitHub under GordoLabs, and the first app is `GordoLabs/issue-tracker`. Code is placed by ownership tier, and the checks in `checks/` enforce that placement with no AI involved.

## Layout

| Path                   | What lives there                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `core/<module>`        | Core modules: `auth`, `data`, `jobs`, `ui-kit`, `connectors-sdk`, `agent`. One thin kit per backend language, except `agent`, which is one Rust crate (ADR-0010) |
| `packs/<pack>`         | Shared packs: industry, niche and cross-industry. Packs may depend on packs. First: `internal-ops`  |
| `templates/`           | One service template per backend language: TypeScript, Python, Java, Go                             |
| `migrations/`          | Plain SQL migrations for Core and packs. An app keeps its own in its `migrations/` directory        |
| `skills/`              | Agent Skills (`SKILL.md` folders), harness-agnostic                                                 |
| `checks/`              | The check CLI and CI gate                                                                           |
| `mcp/`                 | MCP server for builders: specs, decision records, personas and skills as data, and the checks as a tool |
| `builder/`             | Our optional builder agent, a thin layer over the above                                             |
| `catalog/`             | Every repository the stack is built from, ours and open source, and the sync for our open source forks (ADR-0008) |
| `.changes/`            | One change file per change: declared spec impact and ticket link                                    |
| `spec/retired-ids.txt` | Requirement IDs that must never be reused                                                           |
| `personas/`            | One file per Core persona. Packs and apps keep theirs in their own `personas/`                      |
| `docs/adr/`            | Decision records and their index                                                                    |

Every module has a `SPEC.md` (what it must achieve), an `AGENTS.md` (purpose, rules, extension points, do-not-touch), `contracts/` and `tests/golden/`.

## Rules

1. **Tiers point one way.** Core never imports packs. Nothing here imports an app, and apps never import each other: an app depends on a pinned tag of this repository and nothing else.
2. **Modules meet at their public surface.** Code other modules must not use goes under an `internal/` directory.
3. **Requirements are proven.** Every active requirement in a `SPEC.md` names a persona and has a passing test with `[ID]` in its title.
4. **The spec changes with the behavior.** Every change adds one file under `.changes/` declaring its spec impact, and the declaration must match the `SPEC.md` diff.
5. **Decisions are recorded.** A choice that departs from a default or from the design goes in `docs/adr/`.
6. **Every app is AI-native.** What a person can do on an app's screen, their own AI assistant can do through the app's MCP server and CLI, both generated from its contract and acting as the signed-in user. An app's users get skills in `user-skills/` (ADR-0009).
7. **The stack is catalogued.** A repository that joins the stack, changes pin or relationship, or leaves it, gets its `catalog/entries/` change in the same piece of work (`add-to-catalog`, ADR-0008). That covers a new app, an open source project a decision adopts, and our first change to an open source project.
8. **CLIs ship as Rust binaries.** A CLI for an app's users is built on `core/agent` and released for Linux, macOS and Windows (ADR-0010). The platform's own, `vias` (`vias check` and `vias mcp`), is one binary released the same way; an app runs the release it pins by checksum in `vias.lock` (ADR-0001).

The formats for requirements, test tags, change files and personas are in `checks/AGENTS.md`.

## Before asking for review

```bash
pnpm install    # once: TypeScript, Biome and the MCP SDK (and Rust 1.87+ for cargo)
pnpm lint       # format and lint
pnpm typecheck
pnpm db:up      # a throwaway Postgres for the Core tests (needs Docker)
pnpm test       # builds vias, writes JUnit reports to .reports/junit
pnpm check      # spec, boundaries, proof, changes, drift, catalog
```

`sh checks/bin/vias check spec boundaries` needs only cargo here: it builds `vias` the first time, and the built binary needs nothing else (ADR-0001). To run it on every commit: `git config core.hooksPath .githooks`.

## Not built yet

`checks/` is built, as the Rust binary `vias` (ADR-0001), and `skills/` holds the 27 P0 skills, two for forks, two for agent surfaces and `add-to-catalog` (`skills/README.md` lists them, and says which steps are by hand until the module they script exists). `core/auth` has its TypeScript kit and a basic built-in authenticator, email and password on Better Auth (ADR-0006); provider connectors, roles and the other languages' kits are not built. `mcp/` is a stdio MCP server for builders (`vias mcp [--root <dir>]`) with nine tools; the component catalog, contracts search and a remote transport are not built. `core/agent` is a Rust crate that gives every app its CLI and local MCP server from its contract, with a reusable release workflow for Linux, macOS and Windows and install scripts (ADR-0009, ADR-0010); the remote transport, the audit label's recording and the user-skill check are not built, and the issue tracker still runs its TypeScript stand-in until it moves onto the crate. Everything else is a placeholder with an empty spec: the other Core modules, the pack, the templates and the builder. `catalog/` has its entries, their check (`sh checks/bin/vias check catalog`) and the sync's planner and pin bumps (`node catalog/src/cli.ts plan`, ADR-0008). The sync's agent jobs are not built. Until the rest of Core exists, the issue tracker carries its own row-level security and telemetry as stand-ins, and its identity stand-in until it adopts `core/auth` (ADR-0004, in its repository).

The parts that keep a fork mergeable are built: customization records, the `drift` check, and the `record-customization` and `merge-upstream` skills. The skills are worded for both kinds of repository: this one, and an app's own, where `skills/` and `checks/` are links into `.platform/`. `create-app` scaffolds a new app's repository with its platform pin; the language tooling and CI still come by hand until the templates exist. Not done yet: the check CLI still accepts a `tenants/` tier that nothing uses. Releases are git tags (`v0.5.0` is the latest an app pins).

## Working with the skills

Start a task with `orient`, then `place-change`. Change what a module must do with `write-spec`, build with the skill for the job (`add-entity`, `add-workflow`, `compose-screen` and the rest), make it reachable by a person's assistant with `add-agent-surface` and `write-user-skill`, record decisions with `write-adr`, keep the catalog current with `add-to-catalog` whenever a repository joins or leaves the stack, and finish with `update-context` and `run-checks`.
