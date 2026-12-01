# Catalog

**Purpose:** The list of every repository the stack is built from, ours and open source, and the sync that keeps the open source projects we change in step with upstream.

**Status:** built: the entries, their check (`sh checks/bin/vias check catalog`, rules E1 to E5), and the sync's planner and pin bumps. Not built: the sync's agent jobs, which merge upstream into forks and package candidates (CATALOG-R008, R011, R012, and record deletion in R014), and the check that every repository in the stack has an entry (R001).

## Entry format

One file per entry, `catalog/entries/<id>.md`, checked by `sh checks/bin/vias check catalog` (E1 to E5):

```markdown
---
id: better-auth
kind: library
origin: open-source
repository: https://github.com/better-auth/better-auth
pin: v1.7.29
license: MIT
access: public
relationship: use
contributing: https://github.com/better-auth/better-auth/blob/main/CONTRIBUTING.md
agreement: none
automated: unknown
why: ADR-0006
---

Used by `core/auth` as the built-in authenticator.
```

| Field          | Value                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------- |
| `id`           | The file name without `.md`                                                                 |
| `kind`         | `platform`, `app`, `library`, `tool` or `service`                                           |
| `origin`       | `ours` or `open-source`                                                                     |
| `repository`   | The canonical git URL; for open source, the upstream project                                |
| `pin`          | A full commit hash or a version tag, never a branch                                         |
| `license`      | SPDX identifier. Outside the allow-list it needs a decision record in `why`                  |
| `access`       | `public` or `granted`. Never name an organization                                           |
| `relationship` | Open source only: `use`, `contribute` or `fork`                                             |
| `fork`         | `contribute` and `fork` only: the `GordoLabs/<name>` repository                             |
| `package`      | Where the stack installs it from, such as `npm:better-auth`. A pin bump also moves it        |
| `contributing` | Open source only: the project's contribution guide                                          |
| `agreement`    | `none`, `cla` or `dco`                                                                      |
| `cla-signed`   | `yes` or `no`: GordoLabs LLC has signed the project's corporate CLA                         |
| `bot-sign-off` | `yes` or `no`: the project accepts a DCO sign-off from our bot account                      |
| `automated`    | The project's stance on automated or AI-assisted contributions: `allowed`, `disclosed`, `forbidden` or `unknown` |
| `why`          | A decision record ID, or a list such as `[ADR-0005, ADR-0007]`. A `fork` entry needs one    |

## Keeping it current

Every change that brings a repository into the stack, moves its pin, changes our relationship to it, or removes it also changes its entry. The `add-to-catalog` skill says how, and `create-app`, `write-adr` and `place-change` say when.

## How to change an open source project

Work down `place-change`'s ladder and stop at the first step that works. First configure the project. Then use its own extension points. Then wrap it in our code. Then contribute the change upstream. Keep a lasting fork only when we plan to diverge substantially, or when upstream declined something we need (ADR-0008).

To contribute, or to keep a fork: create `GordoLabs/<name>` as a fork with the project as `upstream`, set the entry's relationship, and make each change with `record-customization`. In an open source fork, a record also carries an upstream status: `candidate`, `submitted`, `declined` or `kept`.

## The sync

`catalog/src/` is the sync. It uses the Node standard library and the `gh` CLI, and is the only part of the catalog that goes online.

```bash
node catalog/src/cli.ts plan               # what it would do, changing nothing
node catalog/src/cli.ts plan --format json
node catalog/src/cli.ts apply --base main  # also opens the pull requests it can
```

`plan` reads each open source entry and its fork on GitHub and lists actions:

| Action           | When                                                                  | Who carries it out                    |
| ---------------- | --------------------------------------------------------------------- | ------------------------------------- |
| `problem`        | A fork fails CATALOG-R007, or a record has no upstream status (R009)  | A person; an `error` fails the run     |
| `bump`           | A `use` entry is behind upstream's latest release (R010)              | `apply`: a pull request here           |
| `return-to-use`  | A `contribute` fork has no records left (R014)                        | A person, until the fork's drift check (R008) can tell no changes from unrecorded ones |
| `merge-upstream` | A fork lacks upstream's latest release (R011)                         | An agent, not built                    |
| `package`        | A record is an upstream `candidate`, gated by the policy (R012, R013) | An agent, not built                    |
| `retire`         | Upstream released a `submitted` change (R014)                         | The fork's next merge, not built       |

`.github/workflows/catalog-sync.yml` runs it every Monday and on demand. It plans on every run. It applies only when the repository variable `CATALOG_SYNC_MODE` is `apply` (or a manual run asks for it) and the sync's GitHub App is set up (ADR-0008). Pull requests opened with the default `GITHUB_TOKEN` would not trigger the checks, so `apply` never uses it. Every pull request the sync opens says it was opened by an automated job. It skips a bump while one for the same release is open; a bump someone closed without merging is opened again on the next run.

### Setting up the GitHub App

A person with owner rights on the GordoLabs organization does this once:

1. Create a GitHub App owned by the organization (Settings → Developer settings → GitHub Apps). Turn off its webhook. Give it these repository permissions: Contents read and write, Pull requests read and write, and Metadata read.
2. Install it on the organization, for `vias` and for every `GordoLabs/<name>` fork the catalog names.
3. In `vias`, add the App's client ID as the repository variable `CATALOG_SYNC_APP_CLIENT_ID`, and a private key generated for it as the secret `CATALOG_SYNC_APP_PRIVATE_KEY`.
4. Run the workflow by hand in `plan` mode, then in `apply` mode. When both work, set the variable `CATALOG_SYNC_MODE` to `apply` for the weekly runs.

The workflow asks for a token with only Contents and Pull requests write, whatever else the App is granted. Commits are made as `<app-slug>[bot]`.

Who may submit upstream is decided by `src/policy.ts` from the entry's contribution fields (ADR-0008, CATALOG-R013). The sync submits only when the policy is recorded and allows it.

## Rules

- Requirements live in `SPEC.md`. Every active one needs a passing test tagged `[CATALOG-Rnnn]`.
- No entry names an organization. Grants to `granted` entries live in GitHub team membership.
- The entry check is deterministic and makes no network call. Only the sync goes online.
- Code other modules must not import goes under an `internal/` directory.

## Extension points

None yet.

## Do not touch

Nothing yet.

## Decisions

ADR-0005 (forks, and no registry in the build path), ADR-0007 (licensing), ADR-0008 (this module).
