---
spec-impact: none
---

Tool tier, `catalog/`. Adds two catalog entries: the platform itself, pinned to its latest release tag, v0.4.0, and Better Auth, the open source library `core/auth` uses unchanged, pinned to v1.7.29. Adds the `add-to-catalog` skill, which says when a repository needs an entry and how to fill it from the source. Wires it into `create-app` (a new app gets an entry), `write-adr` (a decision that adopts or drops a repository updates the catalog), `place-change` (changing an open source project goes through its entry and a GordoLabs fork) and the root guide, as rule 6. No requirement changes.
