---
name: add-to-catalog
description: Add, update or remove a catalog entry whenever a repository joins, changes in or leaves the stack, such as a new app of ours, an open source project a decision adopts, a new pin, or our first change to an open source project. Use in the same change that adds or drops the repository, and whenever another skill says the catalog needs an entry.
metadata:
  tiers: tool, core, pack, app
  priority: P0
---

# Add to the catalog

`catalog/entries/` in the platform repository lists every repository the stack is built from, ours and open source (ADR-0008). An organization, an agent and the sync all read it to find out what the stack is made of and what may be read. A repository that is in the stack but not in the catalog is one nobody can find, whose license nobody has checked, and which the sync never updates.

## When an entry is needed

| Event                                                                       | What to do in the catalog                                     |
| --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| A new app repository (`create-app`)                                         | Add an `app` entry                                            |
| A decision record adopts an open source project as a building block         | Add an entry with relationship `use`                          |
| Core, a pack or an app starts depending on an open source project in its own right, not as a transitive dependency | Add an entry with relationship `use` |
| A new tool or service that organizations run as part of the stack           | Add a `tool` or `service` entry                               |
| A release tag of ours that apps should move to                               | Update the `platform` entry's pin, or the app's pin           |
| Our first change to an open source project                                   | Change the relationship to `contribute` and add the fork      |
| A lasting divergence from an open source project                             | Change the relationship to `fork`, with a decision record     |
| A repository leaves the stack                                               | Delete the entry                                              |

Transitive dependencies, and dev tooling nobody runs in production (linters, test runners), stay in lockfiles. When unsure, ask: "Would an organization running this stack need to know this repository exists, what its license is, or where to read it?" If yes, it gets an entry.

## Steps

1. Work in the platform repository. From an app, that is a separate change and pull request in `GordoLabs/vias`, not an edit under `.platform/`.
2. Check that no entry exists: `grep -rl "repository: <url>" catalog/entries/`. If one does, update it instead of adding a second.
3. Gather the facts from the source, never from memory:
   - **Repository:** the canonical git URL. For open source, the upstream project, not a mirror.
   - **Package:** if the stack installs it from a package manager, `npm:<name>`. With it, the sync's pin bumps move the dependency too.
   - **Pin:** the tag that the stack uses (`gh api repos/<owner>/<repo>/tags`). For an open source library, it matches the version in the lockfile that uses it. Use a commit only when no tag exists, and say so in the body. Never use a branch.
   - **License:** the SPDX identifier from the repository's license file or package manifest. Do not use GitHub's guess when it says "Other". If the license is not MIT, BSD-2-Clause, BSD-3-Clause, Apache-2.0, ISC, PostgreSQL or FSL-1.1-ALv2, stop. It needs a decision record (`write-adr`) that accepts it before the entry goes in.
   - **Access:** `public` if anyone can read the repository, `granted` if not. Never name an organization.
   - **Contribution policy**, for open source: read the project's `CONTRIBUTING` file and pull request template. Record whether it asks for a CLA or a DCO sign-off, and its stance on automated or AI-assisted contributions. If it says nothing, record `unknown`. Do not infer `allowed`.
4. Write `catalog/entries/<id>.md` in the format in `catalog/AGENTS.md`. The `id` is the repository's name in lower case with hyphens. The `why` field names the decision record that brought the repository in, when there is one. In the body, write one or two sentences: which modules use it, for what, and anything unusual about the pin.
5. For a relationship change to `contribute` or `fork`: create `GordoLabs/<name>` as a fork with the project as `upstream`. Set the entry's `fork` field, and pin the entry to a tag or commit of the fork. For `fork`, also link a decision record that says why contributing upstream was not enough. Every change in the fork is made with `record-customization`.
6. Write the change file with `new-change.ts --impact none`. If the change already has one, add a sentence to it instead.
7. Check the entry with `sh checks/bin/vias check catalog` (E1 to E5), then finish with `run-checks`.

## Never

- Add a repository to the stack and leave its entry for later.
- Guess a pin, a license or a contribution policy.
- Pin to a branch.
- Name an organization in an entry, or mention which organizations have access.
- Add an entry for a project whose license is outside the allow-list without the decision record.
- Change an open source project without its entry saying `contribute` or `fork`.
