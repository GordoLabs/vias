---
name: record-customization
description: Record an edit that an organization's fork makes to one of the app's own files, saying which files, why, and what must survive a later merge from upstream. Use in a fork whenever a change touches a file that came from upstream, and whenever the drift check reports D1, D2 or D3.
metadata:
  tiers: fork
  priority: P0
---

# Record a customization

An organization's fork of an app can change anything (ADR-0005). What keeps it able to take upstream's updates is that every edit to an upstream file is written down when it is made. `merge-upstream` reads these records to resolve conflicts; an edit with no record is one it cannot resolve.

## Steps

1. Run `place-change` first. It walks the layers in order, and an edit to an upstream file is the last one. If a lower layer works (configuration, theme, a hook or slot, a wrapper, a new file of the organization's own), use it and stop: new files need no record.
2. Make the edit as small as it can be. Put the organization's logic in a new file of its own and leave only the call to it in the upstream file. One changed line conflicts far less often than a rewritten function.
3. If the file is under an `internal/` directory, say so to the person before editing: upstream may change that code at any time, the drift check will warn on every run (D2), and the lasting fix is an extension point upstream. Offer to draft that request. Go on only if they still want the edit.
4. Write the record, one per customization, not one per file:

   ```bash
   node skills/record-customization/scripts/new-customization.ts hourly-rate-column \
     --files src/app.ts,web/src/IssueList.tsx \
     --requirements ACME-R004 \
     --why "Acme bills by the hour, so every issue shows its hourly rate." \
     --reapply "Keep the rate column in the list query and the Rate cell in the row. If upstream adds a column slot, move the cell there and delete this record."
   ```

   - `--files`: every upstream file the customization changed or deleted. A directory ending in `/` covers all of it; use that only when the organization has taken the whole directory over.
   - `--why`: the organization's reason, in its own terms. Not a description of the diff.
   - `--reapply`: what must still be true after a merge, written for someone who has never seen the change, and the condition under which the customization can be dropped.
   - `--requirements`: the requirement the customization serves, when it has one (`write-spec`).
5. When a later change touches more upstream files for the same customization, add them to the existing record's `files`. When a customization is undone, or upstream takes it in, remove the entry, and delete the record when no entry is left.
6. Check it:

   ```bash
   sh checks/bin/vias check drift
   ```

   D1 is an upstream file changed with no record. D3 is a malformed record, or one listing a file that no longer differs from upstream. D2 is the warning from step 3 and stays for as long as the edit does.
7. Finish with `run-checks`.

## Never

- Edit an upstream file without a record in the same change.
- Write a `Why` or `Reapply` you do not know. Ask the person who wants the change.
- Cover unrelated edits with one broad directory entry to quiet D1.
- Delete or weaken one of upstream's golden tests to make room for a customization. Change the requirement it proves, with `write-spec`, and record that file too.
