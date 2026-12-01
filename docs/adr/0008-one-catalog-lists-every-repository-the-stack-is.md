# ADR-0008: One catalog lists every repository the stack is built from; open source changes go upstream first and forks are kept by the fork machinery

**Status:** accepted (2026-11-30)

## Context

Nothing records which repositories the stack is made of. An app pins the platform in its `platform.json` (ADR-0005), but the platform has no list of its apps, of the open source projects Core and the apps are built on (Postgres, Better Auth in ADR-0006, the Grafana stack), or of which of them an organization may read. Lockfiles list every package, but they do not say which ones are part of the stack and which are incidental.

Vertical integration also means we will need to change open source projects. Without a rule for this, each change becomes a one-off: a patch file in one app, or a fork nobody merges into. Then every upstream release costs work, and the change never reaches the project's other users. This has to work for dozens of projects, so it has to be automated. It also has to keep two promises: anyone can build without us (ADR-0005), and the platform's license is FSL (ADR-0007).

## Decision

- **A new tool module, `catalog/`, holds one file per entry** under `catalog/entries/`. Each entry has an ID, a kind (platform, app, library, tool, service), an origin (ours or open source), a git repository, a pinned tag or commit, an SPDX license and an access level (public or granted). An entry for an open source project also has a relationship: `use`, `contribute` or `fork`. The catalog is files in git, not a service. Entries are pinned the way the platform is.
- **What is listed:** every repository of ours that an organization builds or runs (the platform and each app). Also every open source project that a decision record adopts as a building block, or that we change. Ordinary transitive dependencies stay in lockfiles.
- **The catalog names no organization.** This repository is public, and one organization must not learn about another (ADR-0005). An organization's grants to `granted` entries live in GitHub team membership.
- **Changing an open source project follows `place-change`'s ladder.** First try configuration, then the project's own extension points, then a wrapper in our code. Then contribute the change upstream. Keep a lasting fork only when we plan to diverge substantially, or when upstream turns down a change we need.
- **Every open source project we change has one fork, `GordoLabs/<name>`, kept exactly like an organization's fork of an app.** Upstream is the `upstream` remote, every change is a `.customizations/` record, `drift` guards the fork, and `merge-upstream` keeps it current. `contribute` and `fork` use the same mechanism and differ in intent. For `contribute`, the records are expected to reach zero, and then the entry returns to `use` at an upstream release. For `fork`, some records stay for good. Forks we depend on are public and keep upstream's license.
- **Each customization record says whether it is an upstream candidate.** Packaging a candidate is the contribution: one change per branch, rebased on upstream's default branch, with upstream's tests passing and a pull request description drafted from the record. When upstream releases the change, the record is deleted. When upstream declines it, the record stays and is marked declined with a link.
- **A scheduled sync automates the routine work:** pin bumps for `use` entries, merges of upstream into each fork, packaging of candidates, submitting them upstream, and tracking of the pull requests we have opened. Changes to our own repositories arrive as pull requests that a person reviews as usual. A merge conflict that no record covers goes to a person.
- **The sync acts as a GitHub App** installed on the GordoLabs organization, not as a machine user. Its tokens last an hour, carry only the permissions each run asks for, and are not tied to a person. It opens every pull request against our own repositories: this one and our forks. An App can open pull requests only on repositories it is installed on, so submitting to an upstream project needs a second identity, chosen when that job is built.
- **The sync submits contributions upstream itself,** from a GordoLabs bot account. Every pull request it opens says it was prepared by an agent on GordoLabs' behalf, and links the record it came from. It answers review comments by updating the branch. When a maintainer asks for a person, or the pull request gets no response, it goes to a person.
- **Contributions respect the project's rules.** Each entry records the project's contribution policy: a CLA, a DCO sign-off, and its stance on automated or AI-assisted contributions. The sync submits nothing to a project whose policy is unrecorded or forbids automated contributions. Where a CLA is required, a person signs GordoLabs LLC's corporate CLA once, covering the bot account, before the first submission. A DCO sign-off attests where the code came from. The sync signs off as the bot only where the project accepts that. Otherwise the sync prepares the pull request and a person signs off and submits it.
- **Copyleft needs a decision.** An entry whose license is not on the permissive allow-list (MIT, BSD, Apache-2.0, ISC, PostgreSQL) needs a decision record before any module depends on it.

## Alternatives

- **No catalog, only lockfiles and the README.** We could not tell what an organization can use, what each part's license is, or which of our changes are still waiting on upstream.
- **A catalog service** (Backstage or a package registry). Would put a service in every build, which ADR-0005 rules out.
- **Patch files applied at install time** (`pnpm patch`, `patch-package`). Different for each language, invisible to upstream, and they leave no record a merge can read.
- **Always fork on the first change.** Faster at first, but we would own every merge forever, and the project's other users would never get the change.
- **Renovate or Dependabot alone.** Covers pin bumps for `use` entries and nothing else. The sync may still use one of them for that part.

## Consequences

- An organization, an agent or the MCP server can answer "what is this stack built from, and what may I read?" from one directory.
- Open source forks reuse records, `drift` and `merge-upstream`, so improving those tools improves both kinds of fork.
- A new check rule validates entries without network access. The customization record gains an upstream status field, which changes the `drift` record parser (D3).
- The sync runs agents on a schedule, which costs money for each fork and makes merge quality depend on the records being good.
- Revisit this if upstream maintainers push back on our contributions, if the number of forks outgrows the sync's budget, or if an entry's access needs to vary by organization in a way team membership cannot express.
