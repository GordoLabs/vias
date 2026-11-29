---
spec-impact: [adds, updates, removes]
requirements: [CHECKS-R006, CHECKS-R019, CHECKS-R020, CHECKS-R021, CHECKS-R022, ISSUES-R001, ISSUES-R002, ISSUES-R003, ISSUES-R004, ISSUES-R005, ISSUES-R006, ISSUES-R007, ISSUES-R008, ISSUES-R009, ISSUES-R010, ISSUES-R011, ISSUES-R012, ISSUES-R013, ISSUES-R014, ISSUES-R015, ISSUES-R016, ISSUES-R017, ISSUES-R018, ISSUES-R019, ISSUES-R020]
---

Tool tier, `checks/`, plus skills and docs. Records ADR-0005: this repository becomes the platform, each app gets its own repository, and an organization gets an app as a fork it can build and run without us.

Adds what keeps such a fork mergeable. The `drift` command reports an upstream file a fork changed with no customization record (D1, CHECKS-R019), warns on an edit to the app's `internal/` code (D2, CHECKS-R020) and rejects a malformed or out-of-date record (D3, CHECKS-R021). Two new skills, `record-customization` and `merge-upstream`, write the records and merge upstream from them; `place-change` gains the order of layers to try before editing an upstream file. Adds the FORK-OWNER persona.

Also: the issue tracker's migration moves into the module so it no longer reaches outside its own directory, and superseded decision records are now replaced or deleted instead of kept. No issue tracker requirement changes.

The check CLI also runs with an app's own repository as its root (CHECKS-R022): a root `SPEC.md` makes the repository one module of tier `app`, and Core and pack personas and decision records are read from the pinned platform checkout in `.platform/`. CHECKS-R006 now says where an app's personas may be used.

The issue tracker leaves this repository for its own, `GordoLabs/issue-tracker`, with its spec, tests, migration and ADR-0004. ISSUES-R001 to ISSUES-R020 are removed here because they moved, not because they were retired: they stay active in the app's repository, so they are not added to `spec/retired-ids.txt`. The root scripts, workspace entry, secrets rule and the Postgres service in CI that served the app go with it.
