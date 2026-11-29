# ADR-0005: One repository per app and per organization; this repository is the platform

**Status:** accepted (2026-11-29)

## Context

The repository will hold several applications (the issue tracker, then a shop floor tracker, an inventory manager and others). They may use different technologies, and each organization that rolls them out chooses which apps it runs and where: on a laptop, on separate servers, or on one server in isolated containers. Until now `tenants/<tenant>` meant both an app and an organization, and everything lived in this repository. Two facts rule that out:

- An organization must never be able to see another organization's code, and may own the repository that holds its own. A shared repository cannot give either.
- The repository would grow with every app and every organization, and each would pay for the others in clone size and CI time.

## Decision

- **This repository is the platform.** It holds Core, the shared packs, the check CLI, the skills, the templates, the MCP server and the builder. It holds no app and no organization's code. `tenants/issue-tracker` leaves it for its own repository.
- **Each app is its own repository.** It has what a tenant module has today (`SPEC.md`, `AGENTS.md`, `contracts/`, `tests/golden/`, code, `deploy/`) and owns its migration stream and its language, chosen with `choose-language`.
- **An organization gets an app as a fork**: its own repository, a full copy of the app's repository with ours as the upstream remote. It is visible to that organization and to us and to no other organization, and the organization may own it. It can be built, changed and run without us. What an organization pays for is the stream of upstream updates, not permission to run the code.
- **An organization has read access to the source it builds on**: the app's repository and the platform. Whether that is by making them public or by granting access to private repositories is settled per repository.
- **A fork is kept mergeable by construction, not by hope:**
  - *Changes go in the lowest layer that works*: configuration, then theme, then a hook or slot, then a wrapper, then new code in directories upstream never writes to, and only last an edit to the app's own files. `place-change` walks this order.
  - *Every edit to an upstream-owned file is recorded* in the fork, as a file under `.customizations/`: which files, why, which requirement it serves, and how to re-apply it (`record-customization`). The record is what a later merge reads.
  - *The checks warn before the conflict exists.* The `drift` check compares the fork with the upstream commit it last merged and reports every changed upstream-owned file that has no record, and every edit under an `internal/` directory.
  - *Upstream changes arrive by merge, done by a skill* (`merge-upstream`) that reads upstream's change files and spec diffs for what changed and why, the fork's records for what the organization changed and why, resolves conflicts from both, and proves the result with both sets of golden tests.
- **The repositories are on GitHub, in the GordoLabs organization.** An organization that owns its fork keeps it wherever it likes.
- **The platform reaches the other repositories as a pinned git tag, never as a copy and not through a package registry:**
  - Core kits and packs: a dependency on this repository at a release tag, by subdirectory, using the language's own support for git dependencies (pnpm, Go modules, pip or uv). Core and pack migrations come with the same tag. Anyone who can read the repository can build from source, with no service of ours in the path.
  - The check CLI: the same tag, run through one reusable CI workflow. It has no dependencies, so it runs from the checkout.
  - GitHub Packages is used only where a language cannot take a dependency from git (Java), or if prebuilt container images are ever shipped.
  - The skills: a versioned plugin, with the `SKILL.md` folders as the harness-neutral source.
  - The templates: a scaffolder that creates a new app or organization repository with the checks, CI and `AGENTS.md` in place.
- **The line of responsibility is the tooling.** We expect an organization to change its fork with our skills and to keep the checks passing, because that is what writes down the reasons a merge needs. Merges of changes made that way are ours to make work. Changes made outside the skills, or with the checks switched off, are the organization's own to merge, and a conflict they cause is not a defect in an upstream update.
- **Dependencies point one way: platform < app < organization's fork.** An app depends on the platform only, and a fork adds only the organization's own code. Apps never depend on each other's code; they meet at a published contract.
- **The issue tracker is the first app**, in `GordoLabs/issue-tracker`. It pins a tag of this repository in `platform.json` and checks it out into `.platform/`, and its decision record (ADR-0004) moved with it.

## Alternatives

- **Keep everything here, with an `apps/` tier for deployable systems and `tenants/` for organizations.** One commit can change Core and an app together, but it cannot hide one organization's code from another.
- **A monorepo for platform and apps, and separate repositories only for organizations.** Meets the visibility rule with fewer repositories, and still grows with every app; an organization that owns its repository would depend on app code it cannot build alone.
- **Split later, after Core has served a second app.** Cheaper while Core is still being extracted from the issue tracker. Rejected because every app built before the split would have to be extracted, and the release path is better proven by the first app than retrofitted on the third.
- **An organization pins the app as a package and an image** and customizes only through extension points. Updates are a version bump that never conflicts, and every organization runs the same code. Rejected because the organization could not build or run without our registry and releases, and could not change what no extension point reaches.
- **A private package registry for Core, packs and the check CLI.** Version ranges and prebuilt artifacts, at the cost of a service every build depends on, which an organization leaving us would lose. The code runs from source, so there is no artifact to host.
- **Git submodules or a copied `skills/` directory** instead of a pinned tag and a plugin. A copy has no version a check can read, and a submodule pins the whole platform into every working tree.

## Consequences

- Organizations are isolated by repository access, not by a lint. Rules B1 and B2 become "what a repository may depend on", enforced by its package manifest; B3 is enforced by each package's exports as well as the lint.
- Organizations can leave us and keep running. Forks drift, so merges are real work: the layering order, the records and the drift check exist to keep that work small and automatable, and an organization that ignores them will be told so by the checks before it is told by a conflict.
- A fix reaches an organization as a merge it can read line by line, not as a version number.
- A change that spans Core and an app is now a Core release, a version bump and a fix in the app. `upgrade-core` becomes routine work in every app repository.
- Core is still empty and is meant to be extracted from the issue tracker (ADR-0004, in that app's repository). That now happens across two repositories, so early Core releases will be frequent and may break.
- The check CLI must run with an app or organization repository as its root, and read the platform's personas and decision records from the pinned platform checkout. `create-tenant`, `deploy`, `place-change`, `orient` and `upgrade-core` must be rewritten for the new shape. The record format, the drift check and the two fork skills are built and run against this repository's check CLI by path until it is published.
- A git dependency pins one exact tag, with no version ranges, so every platform update is an explicit bump in each app; a bot can open it. Platform releases need tags from the first one an app depends on.
- Not decided here: where an organization that runs several apps keeps what spans them (its rollout, its shared theme); and where an organization-specific pack lives.
- Revisit if the release overhead stalls work on Core, in which case the platform and our own apps could share a repository while organizations stay separate.
