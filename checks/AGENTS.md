# Checks

**Purpose:** The safety net. A CLI, `vias check`, that enforces placement and keeps every `SPEC.md` true, with no AI, so it gives the same answer whichever agent or person made the change. CI runs the same commands.

## Run it

```bash
pnpm test                                 # run the tests, write .reports/junit/*.xml
sh checks/bin/vias check all              # every check
sh checks/bin/vias check spec boundaries  # static checks only, no reports needed
sh checks/bin/vias check catalog          # catalog entries only
sh checks/bin/vias check all --format json
```

`vias` is one Rust binary: `vias check` is this CLI and `vias mcp` is the builder's MCP server (`mcp/`). `checks/bin/vias` runs it (ADR-0001): `VIAS_BIN` if set; else, in a repository with a `vias.lock` (an app), the released build the lock pins, downloaded once and run only if its SHA-256 matches; else built here with cargo (Rust 1.87 or later). Once built, `checks/target/debug/vias check …` runs with nothing else installed. In an app, pin a release with `sh .platform/checks/bin/pin-vias <tag>`, the same tag as `.platform/`. With no `--root`, the checks run on the current directory when it has a `SPEC.md`, else on the top of its git repository.

`changes` compares the working tree with where it branched from `origin/main` (or `--base <ref>`). `proof` reads JUnit XML under `.reports/junit` (or `--reports <dir>`), so run the tests first. Exit code 0 is a pass, 1 is at least one error, 2 is a usage mistake.

## Rules enforced today

| Rule | Command      | What it checks                                                                           |
| ---- | ------------ | ---------------------------------------------------------------------------------------- |
| S1   | `spec`       | Every module has a `SPEC.md` that parses                                                 |
| S2   | `spec`       | Requirement IDs are unique, use the module prefix, and are not in `spec/retired-ids.txt` |
| S3   | `spec`       | `Why` links point at records in `docs/adr`                                               |
| P5   | `spec`       | A performance requirement has a budget that parses                                       |
| U1   | `spec`       | Persona files parse and their IDs are unique                                             |
| U2   | `spec`       | An active requirement names personas from its own tier or below                          |
| P1   | `proof`      | Every active requirement has a tagged test that ran and passed                           |
| P2   | `proof`      | Every requirement tag on a test points at a requirement                                  |
| P3   | `proof`      | Every test under `tests/golden` carries a requirement tag                                |
| C1   | `changes`    | The change adds exactly one valid change file                                            |
| C2   | `changes`    | The change file's declaration matches the `SPEC.md` diff                                 |
| B1   | `boundaries` | A lower tier never imports a higher one (core < pack < tenant)                           |
| B2   | `boundaries` | Tenants never import each other                                                          |
| B3   | `boundaries` | No module imports another module's `internal/` code                                      |
| D1   | `drift`      | In a fork, every changed or deleted upstream file is listed in a customization record    |
| D2   | `drift`      | In a fork, an edit to upstream's `internal/` code is a warning                           |
| D3   | `drift`      | Customization records are well formed and list only files that still differ              |
| E1   | `catalog`    | Catalog entries are well formed: required fields, closed values, unique IDs (CATALOG-R002) |
| E2   | `catalog`    | Every catalog entry is pinned to a full commit or a version tag (CATALOG-R003)           |
| E3   | `catalog`    | Every catalog entry's access is `public` or `granted` (CATALOG-R004)                     |
| E4   | `catalog`    | A license outside the allow-list names a decision record (CATALOG-R005)                  |
| E5   | `catalog`    | A `fork` entry names the decision that explains it (CATALOG-R006)                        |

Not built yet: P6 and P7 (proposed in `SPEC.md`), the warnings (S4, P4, U4, U5, C7), C3 to C6, C8, U3, the tier rules T1 to T3, waivers and the traceability table.

## Formats

A module is a directory under `core/`, `packs/` or `tenants/`, or one of `checks/`, `mcp/`, `builder/`, `catalog/`. In an app's own repository (one with a `SPEC.md` at its root) the repository is the one module, tier `app`, and the platform is a pinned checkout in `.platform/`, from which Core and pack personas and decision records are read (ADR-0005).

**Requirement**, in a module's `SPEC.md`. The file starts with front matter setting `prefix`; sections use `##`; every `###` is a requirement.

```markdown
### ISSUES-R012: An issue has at most one assignee

**Persona:** TEAM-LEAD, TEAM-MEMBER
**Outcome:** A team lead can see who is responsible for each issue.
**Kind:** behavior
**Status:** active
**Why:** ADR-0007

Assigning an issue to a second person replaces the first.
```

`Kind` is `behavior` or `performance`; a performance requirement adds `**Budget:** p95 response under 300 ms, 50 concurrent users` and needs no statement. `Status` is `active` (must be proven) or `proposed`. To retire a requirement, delete it and add its ID to `spec/retired-ids.txt`.

**Test tag.** Put the ID in the test title: `test("[ISSUES-R012] assigning a second person replaces the first", ...)`. Every runner must write JUnit XML into `.reports/junit/`.

**Change file**, one per change, any name, under `.changes/`:

```markdown
---

spec-impact: updates
requirements: [ISSUES-R012]
ticket: TRACK-482
---

Reassigning now notifies the previous assignee.
```

`spec-impact` is `none`, `editorial`, `adds`, `updates` or `removes`, or a list such as `[adds, updates]`. `requirements` lists exactly the IDs added, edited or deleted.

**Persona**, in `personas/<ID>.md` (core), or `personas/` inside a pack or tenant:

```markdown
---

id: TEAM-LEAD
name: Team lead
confidence: assumed
---

**Who:** Runs a team of 3 to 15 people.
**Wants:** To know who is doing what.
```

**Customization record**, one per customization, any name, under `.customizations/` in an organization's fork of an app (ADR-0005). The directory marks the repository as a fork; `drift` compares it with `upstream/main`, or with `--upstream <ref>`.

```markdown
---

files: [src/app.ts, web/src/IssueList.tsx]
requirements: [ACME-R004]
---

**Why:** Acme bills by the hour, so every issue shows its hourly rate.
**Reapply:** Keep the `rate` column in the list query and the Rate cell in the row. If upstream adds a column slot, move the cell there and delete this record.
```

`files` lists every upstream file the customization changed or deleted; an entry ending in `/` covers a directory. `Why` is the organization's reason. `Reapply` tells a later merge what must survive and when the record can go.

## Rules for changing this module

- Rust, one binary with `mcp/` (ADR-0001). Dependencies: `regex` and `serde_json`, nothing else without a decision record; `Cargo.lock` is committed and builds are `--locked`. Keep `rust-version = "1.87"`. `cargo fmt`, `cargo clippy -- -D warnings` and `cargo test` pass.
- Messages are the interface: tests and agents match them. Change one only with its test.
- `lib/` is the TypeScript library the skill scripts and `catalog/src` read specs and records with. It is not the checks; keep it within erasable TypeScript syntax and in step with the Rust parsers.
- Every rule is deterministic. Nothing here may call a model or the network.
- A new rule gets a requirement in `SPEC.md`, a golden test tagged with it, and a row in the table above. The catalog rules (E1 to E5) prove requirements in `catalog/SPEC.md`, which owns what an entry must be.
- Findings name the rule, the file and, where there is one, the requirement.

## Layout

- `Cargo.toml`: the `vias` crate. `src/main.rs` is the binary (`check`, `mcp`, `version`); it compiles `mcp/src` in.
- `src/cli.rs`: argument parsing and output, and `COMMANDS`, the one list of check commands (`run_checks` offers the same).
- `src/rules/`: one file per command. `catalog.rs` checks `catalog/entries/`.
- `src/spec.rs`, `src/load.rs`, `src/junit.rs`, `src/frontmatter.rs`, `src/repo.rs`, `src/posix.rs`: parsers and paths, with their unit tests.
- `bin/vias`, `bin/pin-vias`: how a repository gets the binary, and how an app pins a release.
- `lib/`: the TypeScript library for skill scripts (`records.ts` is the customization record parser `merge-upstream` uses).
- `tests/golden/`: one tagged test per requirement, each running the binary as a program (`tests/vias.ts`). `tests/`: untagged tests of `lib/`.

## Decisions

ADR-0001 (one Rust binary, and how a repository gets it), ADR-0002 (language-neutral boundary lint), ADR-0003 (format details), ADR-0005 (forks and the drift rules), ADR-0008 (the catalog rules).
