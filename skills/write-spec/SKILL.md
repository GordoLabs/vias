---
name: write-spec
description: Write or update a module's SPEC.md so it states what the module must do now, one requirement per persona outcome, each with a stable ID, a tagged test and a change file declaring the spec impact. Use for a new module and for any change to what a module must do, before building it.
metadata:
  tiers: core, pack, app, tool
  priority: P0
---

# Write the spec

`SPEC.md` describes the system as it should be now. It is not a changelog and not a plan.

## Steps

1. Run `place-change` first, so you know which module's `SPEC.md` owns the behavior.
2. Start from the personas. For each outcome the change serves, name the persona. If none fits, run `write-persona`.
3. For each new requirement take an ID. Never choose one by hand:

   ```bash
   node skills/write-spec/scripts/next-id.ts . 2
   ```

   `.` is an app's repository root. In the platform, name the module's directory instead, such as `packs/internal-ops`.

4. Write each requirement under a `##` section of the module's `SPEC.md`. Every `###` heading is a requirement:

   ```markdown
   ### ISSUES-R012: An issue has at most one assignee

   **Persona:** TEAM-LEAD, TEAM-MEMBER
   **Outcome:** A team lead can see who is responsible for each issue.
   **Kind:** behavior
   **Status:** proposed
   **Why:** ADR-0007

   Assigning an issue to a second person replaces the first.
   ```

   - One requirement per persona outcome. If the statement needs "and" to join two behaviors, split it.
   - `Outcome` says what the persona can now do. The statement says what the system does, precisely enough to test.
   - `Kind` is `behavior` or `performance`. A performance requirement has `**Budget:** <metric> under <number> <unit>, <conditions>` and needs no statement.
   - `Why` is optional and links a decision record. Write the record with `write-adr` first; a dangling link fails.
   - The field names are a closed list: Persona, Outcome, Kind, Budget, Status, Why, Overridable, Overrides.
5. Set the status truthfully. A new requirement starts `proposed`. Change it to `active` in the same change that adds a passing test with `[ID]` in its title, and not before: an `active` requirement with no passing tagged test fails the proof check.
6. To change a requirement, edit it in place and keep its ID. To retire one, delete it and add its ID to `spec/retired-ids.txt`. Never renumber and never reuse.
7. Tag the tests. The test title carries the ID: `test("[ISSUES-R012] assigning a second person replaces the first", ...)`. Tests that prove a requirement live under the module's `tests/golden/`, and every test there must carry a tag.
8. Write the change file. One per change, declaring exactly the IDs added, edited and deleted:

   ```bash
   node skills/write-spec/scripts/new-change.ts reassign-notifies \
     --impact adds,updates --requirements ISSUES-R019,ISSUES-R012 \
     --description "App tier, issue-tracker. Reassigning now notifies the previous assignee."
   ```

   `--impact` is `none` (no `SPEC.md` touched), `editorial` (wording only, no requirement changed), or any of `adds`, `updates`, `removes`. If the change already has a change file, edit that one instead of adding a second.
9. Finish with `run-checks`.

## Never

- Mark a requirement `active` to describe behavior that is not built and tested.
- Write a requirement with no persona, or for a persona from a higher tier.
- Describe how the code works. The spec says what must be true; `AGENTS.md` and the code say how.
- Leave history in the spec ("previously", "will", "in phase 2"). The past lives in git and the change files.
