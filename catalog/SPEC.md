---

module: catalog
prefix: CATALOG
---

# Catalog spec

What the catalog of repositories the stack is built from must do, and how it keeps the open source projects we change in step with upstream. The entry format and the sync's design are in `AGENTS.md`.

## Entries

### CATALOG-R001: Every repository the stack is built from has one entry

**Persona:** APP-BUILDER
**Outcome:** An app builder can see every repository, ours and open source, that the stack is built from without reading lockfiles.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0008

The catalog holds one file per entry under `catalog/entries/`. Each of our repositories that an organization builds or runs has an entry, as does each open source project that a decision record adopts as a building block, and each open source project we change.

### CATALOG-R002: A malformed entry is rejected

**Persona:** CONTRIBUTOR
**Outcome:** A contributor finds out that an entry is incomplete when they add it, not when the sync trips over it.
**Kind:** behavior
**Status:** active
**Why:** ADR-0008

An entry missing its `id`, `kind`, `origin`, `repository`, `pin`, `license` or `access` is an error [E1]. So is:

- an `id` that differs from the file name, or that a second entry uses;
- an unknown value in a closed field (`kind`, `origin`, `relationship`, `agreement`, `cla-signed`, `bot-sign-off`, `automated`);
- an open source entry without a `relationship`, or one of ours with a `relationship`;
- a `contribute` or `fork` entry without a `fork` repository;
- a `why` that names a decision record that is not in `docs/adr`.

The check reads only the files and makes no network call.

### CATALOG-R003: Every entry is pinned to a tag or a commit

**Persona:** FORK-OWNER
**Outcome:** A fork owner builds the same thing every time from what the catalog names.
**Kind:** behavior
**Status:** active
**Why:** ADR-0005, ADR-0008

A pin that is neither a full 40-character commit hash nor a version tag is an error [E2]. A version tag is a name that contains a version number, such as `v1.7.29`, `better-auth@1.7.29` or `REL_16_4`. A branch name such as `main` is not a version tag.

### CATALOG-R004: Every entry states who may read it

**Persona:** FORK-OWNER
**Outcome:** A fork owner can tell which repositories their organization may read, and which need a grant.
**Kind:** behavior
**Status:** active
**Why:** ADR-0008

An entry whose `access` is anything but `public` or `granted` is an error [E3].

### CATALOG-R005: A license outside the allow-list needs a decision record

**Persona:** REVIEWER
**Outcome:** A reviewer never finds a copyleft or unknown license in the stack that nobody decided to accept.
**Kind:** behavior
**Status:** active
**Why:** ADR-0007, ADR-0008

An entry whose `license` is not on the allow-list is an error unless its `why` names a decision record [E4]. The allow-list is MIT, BSD-2-Clause, BSD-3-Clause, Apache-2.0, ISC, PostgreSQL and our own FSL-1.1-ALv2.

## Changing open source projects

### CATALOG-R006: A lasting fork states why contributing was not enough

**Persona:** REVIEWER
**Outcome:** A reviewer can see why we keep a fork of a project instead of sending our changes upstream.
**Kind:** behavior
**Status:** active
**Why:** ADR-0008

An entry with relationship `fork` whose `why` names no decision record is an error [E5].

### CATALOG-R007: Every open source project we change has one public fork

**Persona:** FORK-OWNER
**Outcome:** A fork owner can build every changed open source project from a repository they can read without us.
**Kind:** behavior
**Status:** active
**Why:** ADR-0005, ADR-0008

An entry with relationship `contribute` or `fork` names exactly one fork repository. The sync reports an error when that fork cannot be read, is not public, is not a GitHub fork of the upstream project, is licensed differently from the entry, or does not hold the entry's pin.

### CATALOG-R008: Every change in an open source fork has a customization record

**Persona:** REVIEWER
**Outcome:** A reviewer can read why each of our changes to an open source project exists.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0008

In an open source fork, the drift check passes against the upstream project, with the same rules as an organization's fork of an app.

### CATALOG-R009: Each customization record states its upstream status

**Persona:** CONTRIBUTOR
**Outcome:** A contributor can tell which of our changes to a project are waiting to go upstream, which are already there, and which were declined.
**Kind:** behavior
**Status:** active
**Why:** ADR-0008

A record in an open source fork has a `**Upstream:**` line: `candidate`, `submitted` with the pull request link, `declined` with the link, or `kept` with the reason. The sync reports a record without a valid one as an error and plans nothing for it. A fork is an open source fork when a catalog entry names it in `fork`.

## The sync

### CATALOG-R010: A new upstream release is proposed as a pin bump

**Persona:** REVIEWER
**Outcome:** A reviewer gets each new release of a project we use as-is as a pull request to review, without anyone having to notice the release.
**Kind:** behavior
**Status:** active
**Why:** ADR-0008

On its schedule, the sync opens a pull request against this repository that moves a `use` entry's pin to the upstream project's latest GitHub release. For an entry with a `package`, the same pull request moves that dependency to the release's version in every manifest and the lockfile, so the checks on the pull request run the tests of every module that depends on it. It opens no second pull request while one for the same release is open.

### CATALOG-R011: Upstream releases are merged into each fork

**Persona:** REVIEWER
**Outcome:** A reviewer gets each open source fork brought up to date with upstream as a pull request, without anyone starting it.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0008

On its schedule, the sync merges the upstream project's latest release into each fork with `merge-upstream`. It opens a pull request on the fork with the results of both upstream's tests and ours. A conflict in a file that no record covers stops that fork's merge and is assigned to a person.

### CATALOG-R012: Each upstream candidate is prepared as its own pull request

**Persona:** UPSTREAM-MAINTAINER
**Outcome:** An upstream maintainer receives each of our changes as one small pull request that follows their contribution rules and passes their tests.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0008

For each `candidate` record, the sync prepares a branch from upstream's default branch holding only that change. It runs upstream's own tests and linters on the branch and drafts the pull request description from the record. A branch whose upstream checks fail is not offered for submission. Every pull request it submits says it was prepared by an agent and links its customization record.

### CATALOG-R013: A contribution is offered only within the project's contribution policy

**Persona:** UPSTREAM-MAINTAINER
**Outcome:** An upstream maintainer never receives a pull request from us that their project's rules forbid.
**Kind:** behavior
**Status:** active
**Why:** ADR-0008

The sync plans every candidate with who may submit it. Nobody may, when the entry does not record the project's contribution policy, when the project's stance on automated or AI-assisted contributions is unknown or forbids them, or when the project requires a CLA the entry does not record GordoLabs LLC as having signed. A person must, when the project requires a DCO sign-off the bot account cannot give. Otherwise the sync may submit it.

### CATALOG-R014: A change upstream released retires its record

**Persona:** CONTRIBUTOR
**Outcome:** A contributor sees our forks shrink as upstream accepts our changes, and the fork disappear when nothing is left.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0008

When an upstream release contains a `submitted` change, the sync's merge into the fork deletes that change's record. When a `contribute` entry's fork has no records left, the sync opens a pull request that changes the entry back to `use`, pinned to that upstream release.
