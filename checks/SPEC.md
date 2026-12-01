---

module: checks
prefix: CHECKS
---

# Checks spec

What the check CLI must do. Rule IDs in brackets refer to the rule tables in `AGENTS.md`.

## Spec format

### CHECKS-R001: A malformed spec is rejected

**Persona:** CONTRIBUTOR, REVIEWER
**Outcome:** A contributor finds out that a spec is missing or unreadable before anyone relies on it.
**Kind:** behavior
**Status:** active
**Why:** ADR-0003

Every module has a `SPEC.md` that starts with front matter setting `prefix`. Every `###` heading is a requirement with an ID, a persona, an outcome, a kind, a status and, for a behavior requirement, a statement. Anything else is an error [S1].

### CHECKS-R002: Requirement IDs are unique and never reused

**Persona:** REVIEWER
**Outcome:** A reviewer can trust that a requirement ID means one thing, now and in old tickets.
**Kind:** behavior
**Status:** active

An ID that appears twice, does not use its module's prefix, shares a prefix with another module, or is listed in `spec/retired-ids.txt` is an error [S2].

### CHECKS-R003: Decision links resolve

**Persona:** CONTRIBUTOR
**Outcome:** A contributor who follows a requirement's `Why` link always lands on a decision record.
**Kind:** behavior
**Status:** active

A `Why` entry that is not a decision record ID, or names a record that is not in `docs/adr`, is an error [S3].

### CHECKS-R004: A performance requirement states a budget that parses

**Persona:** REVIEWER
**Outcome:** A reviewer can read exactly what "fast enough" means for a performance requirement.
**Kind:** behavior
**Status:** active
**Why:** ADR-0003

A performance requirement without a budget, or with one that does not split into a metric, a threshold and conditions, is an error [P5].

### CHECKS-R005: A malformed persona is rejected

**Persona:** CONTRIBUTOR
**Outcome:** A contributor finds out that a persona file is incomplete or duplicated when they add it.
**Kind:** behavior
**Status:** active

A persona file needs an `id` matching its file name, a `name`, a `confidence` of `assumed` or `observed`, and `Who` and `Wants` lines. Persona IDs are unique across the repository. Anything else is an error [U1].

### CHECKS-R006: Every active requirement serves a known persona

**Persona:** REVIEWER
**Outcome:** A reviewer can see who each active requirement is for, and that the persona is one this tier may use.
**Kind:** behavior
**Status:** active

An active requirement must name personas that exist at its own tier or a tier below: core personas anywhere, a pack's personas in packs, apps and tenants, an app's personas only in that app, a tenant's personas only in that tenant. Proposed requirements are exempt [U2].

## Proof

### CHECKS-R007: Every active requirement is proven

**Persona:** REVIEWER
**Outcome:** A reviewer knows that every active requirement has a test that ran and passed.
**Kind:** behavior
**Status:** active

A test claims a requirement by putting `[ID]` in its title. The check reads JUnit XML reports, so only tests that ran count. An active requirement with no passing tagged test is an error; skipped and failed tests do not count, and proposed requirements are exempt [P1].

### CHECKS-R008: Every requirement tag points at a requirement

**Persona:** CONTRIBUTOR
**Outcome:** A contributor who mistypes or outlives a requirement ID in a test title is told.
**Kind:** behavior
**Status:** active

A tag on a test that names a requirement that does not exist is an error [P2].

### CHECKS-R009: Every golden test explains itself

**Persona:** REVIEWER
**Outcome:** A reviewer can trace every golden test back to the requirement it protects.
**Kind:** behavior
**Status:** active

A test under a `tests/golden` directory with no requirement tag is an error [P3].

## Staying current

### CHECKS-R010: Every change declares its spec impact

**Persona:** REVIEWER
**Outcome:** A reviewer sees, in one small file, what a change claims to do to the spec.
**Kind:** behavior
**Status:** active
**Why:** ADR-0003

Compared with its base branch, a change must add exactly one file under `.changes/` with a valid `spec-impact` and a description. When the comparison cannot run, the check says why instead of passing silently [C1].

### CHECKS-R011: The declaration matches the spec diff

**Persona:** REVIEWER
**Outcome:** A reviewer can trust the change file, because a declaration that disagrees with the spec diff fails.
**Kind:** behavior
**Status:** active
**Why:** ADR-0003

The requirements added, edited and deleted across every `SPEC.md` must be exactly the ones the change file lists, under the matching `spec-impact` values [C2].

## Tier boundaries

### CHECKS-R012: A lower tier never imports a higher tier

**Persona:** CONTRIBUTOR, REVIEWER
**Outcome:** A contributor who puts a dependency in the wrong direction is stopped, whichever language they wrote it in.
**Kind:** behavior
**Status:** active
**Why:** ADR-0002

Core must not import packs or tenants, and packs must not import tenants, in TypeScript, JavaScript, Python, Go or Java [B1].

### CHECKS-R013: Tenants never import each other

**Persona:** REVIEWER
**Outcome:** A reviewer knows one customer's code can never depend on another's.
**Kind:** behavior
**Status:** active
**Why:** ADR-0002

An import from one tenant into another is an error [B2].

### CHECKS-R014: Modules meet only at their public surface

**Persona:** CONTRIBUTOR
**Outcome:** A contributor can change a module's internal code without breaking another module.
**Kind:** behavior
**Status:** active
**Why:** ADR-0002

An import that reaches into another module's `internal/` directory is an error [B3].

## Forks

### CHECKS-R019: An edit to an upstream file is recorded

**Persona:** FORK-OWNER
**Outcome:** A fork owner learns, when the edit is made, that a later merge will not know why an upstream file was changed.
**Kind:** behavior
**Status:** active
**Why:** ADR-0005

In a repository with a `.customizations/` directory, every file that exists upstream and that the fork changed or deleted must be listed in a customization record. New files and lockfiles need none. The comparison is with the upstream commit the fork last merged. A repository without the directory is not a fork and is not checked; a fork whose upstream cannot be found is reported as skipped [D1].

### CHECKS-R020: An edit to the app's internal code is called out

**Persona:** FORK-OWNER
**Outcome:** A fork owner knows which edits are the likeliest to conflict before upstream changes the same code.
**Kind:** behavior
**Status:** active
**Why:** ADR-0005

An edit to an upstream file under an `internal/` directory is a warning, recorded or not [D2].

### CHECKS-R021: A customization record is well formed and still true

**Persona:** FORK-OWNER
**Outcome:** A fork owner can trust that every record names real differences from upstream and says why and how to redo them.
**Kind:** behavior
**Status:** active
**Why:** ADR-0005

A record needs front matter listing `files`, a `Why` line and a `Reapply` line. Listing a file that no longer differs from upstream is an error [D3].

## App repositories

### CHECKS-R022: The checks run with an app's own repository as the root

**Persona:** CONTRIBUTOR
**Outcome:** A contributor to an app that lives in its own repository gets the same checks as in the platform repository.
**Kind:** behavior
**Status:** active
**Why:** ADR-0005

A repository with a `SPEC.md` at its root is one module, an app. Its own `personas/` are the app's. Core and pack personas, and the platform's decision records, are read from the pinned platform checkout in `.platform/`, which is otherwise not checked.

## Running the checks

### CHECKS-R015: Results are machine-readable

**Persona:** CONTRIBUTOR
**Outcome:** An agent can read which rule failed, where, and for which requirement, without parsing prose.
**Kind:** behavior
**Status:** active

`--format json` prints every finding with its rule, level, file, line and requirement, plus any rules that were skipped and why. The exit code is 0 for a pass, 1 for at least one error and 2 for a usage mistake. With no `--root`, the checks run on the current directory when it has a `SPEC.md`, and otherwise on the top of the git repository it is in.

### CHECKS-R023: A fresh clone gets the checks it pins

**Persona:** CONTRIBUTOR
**Outcome:** A contributor runs the same checks as CI, in the git hook and on a fresh clone, on Linux, macOS or Windows, without trusting an unchecked download.
**Kind:** behavior
**Status:** active
**Why:** ADR-0001

`checks/bin/vias` runs the `vias` binary: the one `VIAS_BIN` names; else, when the repository has a `vias.lock`, the released build it pins for this operating system and processor, downloaded once and run only if its SHA-256 matches the lock; else one built from the checkout's source with cargo. `checks/bin/pin-vias <tag>` writes the lock from a release's checksums. A download that does not match, or a lock with no build for the machine, runs nothing and exits 2.

### CHECKS-R016: The static checks are fast

**Persona:** CONTRIBUTOR
**Outcome:** A contributor can run the spec and boundary checks on every commit without waiting.
**Kind:** performance
**Budget:** wall time under 5 s, this repository, one run on a CI runner
**Status:** active

### CHECKS-R017: Every performance requirement is measured against its budget

**Persona:** REVIEWER
**Outcome:** A reviewer sees the measured value next to the budget for every performance requirement.
**Kind:** behavior
**Status:** proposed

A performance requirement must be tagged by a performance test that ran, reported a measurement, and came in under budget [P6].

### CHECKS-R018: Every API operation and screen has a performance budget

**Persona:** REVIEWER
**Outcome:** A reviewer knows nothing ships without a performance budget.
**Kind:** behavior
**Status:** proposed

Every operation in a module's contract and every screen it serves must be covered by a performance requirement, its own or a Core default [P7].
