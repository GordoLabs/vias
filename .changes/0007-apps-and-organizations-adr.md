---
spec-impact: [adds, updates]
requirements: [CHECKS-R006, CHECKS-R019, CHECKS-R020, CHECKS-R021, CHECKS-R022]
---

Tool tier, `checks/`, plus skills and docs. Records ADR-0005: this repository becomes the platform, each app gets its own repository, and an organization gets an app as a fork it can build and run without us.

Adds what keeps such a fork mergeable. The `drift` command reports an upstream file a fork changed with no customization record (D1, CHECKS-R019), warns on an edit to the app's `internal/` code (D2, CHECKS-R020) and rejects a malformed or out-of-date record (D3, CHECKS-R021). Two new skills, `record-customization` and `merge-upstream`, write the records and merge upstream from them; `place-change` gains the order of layers to try before editing an upstream file. Adds the FORK-OWNER persona.

Also: the issue tracker's migration moves into the module so it no longer reaches outside its own directory, and superseded decision records are now replaced or deleted instead of kept. No issue tracker requirement changes.

The check CLI also runs with an app's own repository as its root (CHECKS-R022): a root `SPEC.md` makes the repository one module of tier `app`, and Core and pack personas and decision records are read from the pinned platform checkout in `.platform/`. CHECKS-R006 now says where an app's personas may be used.
