---
name: run-checks
description: Run lint, type-check, tests and the check CLI, explain each failure in plain terms, then fix it or escalate. Use at the end of every skill and every change, and any time a check fails.
metadata:
  tiers: core, pack, app, fork, tool
  priority: P0
---

# Run the checks

A change is not done until every command below passes.

## Steps

1. Run, from the repository root, in this order. Stop at the first failure, fix it, start again.

   ```bash
   pnpm lint
   pnpm typecheck
   pnpm test
   sh checks/bin/vias check all
   ```

   `pnpm test` writes the JUnit reports that `proof` reads, so it must run before the check CLI. `checks/bin/vias` runs the `vias` binary: in an app, the release `vias.lock` pins, checked against its SHA-256; in the platform, built here with cargo (ADR-0001). If it says the lock pins no build for this machine, or a download did not match, stop and tell the person: never point `VIAS_BIN` at a binary you have not checked. For findings as data: `sh checks/bin/vias check all --format json`.
2. If the output says `changes` was skipped, read the reason. "No base" on a branch means you must pass `--base <ref>` (normally `main`). In a fork, `drift` is skipped when the `upstream` remote is missing or not fetched: add it, `git fetch upstream`, and run again. A skipped check has not passed.
3. For each finding, fix the cause, not the symptom:

   | Rule       | What it means                                            | Fix                                                                              |
   | ---------- | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
   | S1         | A `SPEC.md` is missing or does not parse                 | Correct the format (`checks/AGENTS.md`); use `write-spec`                        |
   | S2         | A requirement ID is duplicated, mis-prefixed or retired  | Take a fresh ID from `skills/write-spec/scripts/next-id.ts`                      |
   | S3         | A `Why` link names a record that does not exist          | Write it with `write-adr`, or correct the ID                                     |
   | P5         | A performance budget is missing or does not parse        | `<metric> under <number> <unit>, <conditions>`                                   |
   | U1, U2     | A persona file is malformed, or a requirement names none | `write-persona`                                                                  |
   | P1         | An active requirement has no passing tagged test         | Write or repair the test. If the behavior is not built, the status is `proposed` |
   | P2         | A test tag names a requirement that does not exist       | Correct the tag, or add the requirement with `write-spec`                        |
   | P3         | A test under `tests/golden` has no tag                   | Tag it, or move it out of `tests/golden`                                         |
   | C1         | No change file, more than one, or an invalid one         | `skills/write-spec/scripts/new-change.ts`                                        |
   | C2         | The change file disagrees with the `SPEC.md` diff        | Make the declaration list exactly the IDs added, edited and deleted              |
   | B1, B2, B3 | An import crosses tiers, apps or into `internal/`        | Use the other module's public surface, or go back to `place-change`              |
   | D1         | A fork changed an upstream file and no record lists it   | `record-customization`, or undo the edit and use a lower layer (`place-change`)  |
   | D2         | Warning: a fork edits the app's `internal/` code         | Tell the person; ask upstream for an extension point. It stays while the edit does |
   | D3         | A customization record is malformed or out of date       | Add the missing line, or remove files that now match upstream                    |

4. Escalate to a person, with the finding quoted, instead of fixing when the only fix would be to:
   - weaken, skip or delete a check or a test;
   - set a requirement back to `proposed` that was `active` on the base branch;
   - edit a module outside the tier chosen in `place-change`.
5. Report the result plainly: which commands passed, which were skipped and why, and anything you escalated.

## Never

- Report a pass while a command fails or `changes` was skipped without a stated reason.
- Make a failing test pass by loosening its assertion.
- Add an entry to `spec/retired-ids.txt` to silence a proof failure.
