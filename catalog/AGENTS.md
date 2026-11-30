# Catalog

**Purpose:** The list of every repository the stack is built from, ours and open source, and the sync that keeps the open source projects we change in step with upstream.

**Status:** the entries and their check (`node checks/src/cli.ts catalog`, rules E1 to E5) are built, so CATALOG-R002 to R006 are active. Not built: the sync, and the checks that need the network (CATALOG-R007 and up).

## Entry format

One file per entry, `catalog/entries/<id>.md`, checked by `node checks/src/cli.ts catalog` (E1 to E5):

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

The sync is a scheduled workflow in this repository. Its four jobs are in `SPEC.md`: pin bumps, upstream merges into forks, packaging candidates, and retiring records. It changes our repositories only through pull requests. It submits contributions upstream itself, from a GordoLabs bot account, and discloses that each one was prepared by an agent. It does this only within the project's recorded contribution policy. A project that needs a DCO sign-off the bot cannot give gets a prepared pull request, which a person submits (ADR-0008).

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
