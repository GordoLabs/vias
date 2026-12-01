---
name: merge-upstream
description: Bring upstream's updates into an organization's fork of an app, resolving each conflict from upstream's change files and the fork's customization records, and proving the result with both sides' golden tests. Use in a fork when upstream has new commits, on a schedule, or when the organization asks for a specific upstream fix.
metadata:
  tiers: fork
  priority: P0
---

# Merge upstream into a fork

A fork is a full copy of an app with our repository as its `upstream` remote (ADR-0005). Upstream says what it changed and why in its change files and `SPEC.md` diffs. The fork says what it changed and why in `.customizations/`. A conflict where both sides are written down can be resolved here. One where the fork's side is not written down cannot, and goes to a person.

That is the line of responsibility. An organization that makes its changes with these skills, and keeps the drift check passing, gets merges this skill can do. Changes made outside them are the organization's own to merge.

## Steps

1. Start clean: no uncommitted changes, on a new branch off the fork's main branch. Run `run-checks` and note every failure that already exists, so the merge is not blamed for it.
2. The drift check must pass before anything is merged:

   ```bash
   git fetch upstream
   sh checks/bin/vias check drift
   ```

   For each D1, write the record with `record-customization`, asking the person for the reason. Do not go on while D1 or D3 remains. D2 warnings may remain.
3. Read what is coming and where it meets the fork:

   ```bash
   node skills/merge-upstream/scripts/merge-context.ts
   ```

   It prints upstream's new change files (what changed, which requirement IDs, why), then every file both sides changed with the record that covers it. `NO RECORD` on a file means stop and ask a person about that file. For each file both sides changed, read the upstream requirement named in the change file and the fork's record before touching anything.
4. Merge without committing:

   ```bash
   git merge --no-commit --no-ff upstream/main
   ```

5. Resolve each conflict by what it is:

   | Conflict                                                    | Resolution                                                                                                         |
   | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
   | Upstream changed code the fork customized                   | Take upstream's version, then redo the customization on top as its `Reapply` line says                             |
   | Upstream now has an extension point for the customization   | Take upstream's version, move the organization's code to the extension point, remove the entry from the record     |
   | Upstream took the customization's behavior in itself        | Take upstream's version, delete the fork's copy and the record                                                     |
   | Upstream deleted or moved a file the fork edited            | Follow upstream, redo the customization where the code now lives, update the record's `files`                      |
   | A lockfile or generated file                                | Take upstream's version and regenerate with the project's own command. Never merge by hand                         |
   | `SPEC.md`                                                   | Keep both sides' requirements. A requirement both sides edited goes to a person                                    |
   | A migration                                                 | Never edit either side's file. If the fork's migration now fails after upstream's, write a new one (`safe-migration`) |
   | A golden test                                               | Keep upstream's test and the fork's. If they cannot both pass, the requirements disagree: that goes to a person    |

6. Stop and ask a person, quoting the conflict and both reasons, when:
   - a conflicting file has no record;
   - both sides changed the statement of the same requirement;
   - honoring a `Reapply` line would undo the upstream fix being merged;
   - a test from either side would have to be loosened, skipped or deleted;
   - an upstream migration would change or drop data a customization depends on.
7. Run the tests. Every upstream golden test and every one of the fork's must pass, except an upstream test for a requirement the fork has deliberately changed, which the fork's own `SPEC.md` and a record already cover.
8. Bring the records up to date: `files` for anything that moved, `Reapply` where the code it describes changed, and no entry for a file that now matches upstream. `sh checks/bin/vias check drift` must report no D1 and no D3.
9. Write the fork's change file with `skills/write-spec/scripts/new-change.ts`, naming the upstream change files taken in and any of the fork's requirements that changed. Commit the merge as a merge commit.
10. Finish with `run-checks`, then report: the upstream range merged, each conflict and how it was resolved, customizations dropped because upstream covers them, new migrations a deploy must run, D2 warnings that remain, and everything sent to a person.

## Never

- Resolve a conflict by taking one whole side (`-X ours`, `-X theirs`, `checkout --ours`) without reading both reasons.
- Rebase the fork onto upstream, or squash the merge. The merge commit is how the drift check knows what the fork last took.
- Guess the reason for an unrecorded edit, or write its record without asking.
- Delete, skip or loosen a golden test from either side to finish the merge.
- Push to upstream, or open a pull request there, unless the person asks for it.
- Report the merge as done while a conflict is waiting on a person.
