---
name: write-adr
description: Write a short decision record (context, decision, alternatives, consequences), add it to the index and link it from the affected module. Use for any non-obvious decision, and always when a choice departs from a default, from the design documents or from an earlier record.
metadata:
  tiers: core, pack, app, tool
  priority: P0
---

# Write a decision record

## When a record is required

- The change uses a different tool, library or pattern from the one the design or the language template prescribes.
- An app stands in for a Core or pack module that does not exist yet.
- A component is ejected or copied instead of extended.
- A rule in an `AGENTS.md` is added, relaxed or removed.
- A reviewer would reasonably ask "why not the obvious way?".

A choice with no real alternative needs no record.

## Steps

1. Read the index, `docs/adr/README.md`. If a record already covers the decision, link to it and stop. If you are reversing one, replace it (step 4).
2. Create the record and its index row:

   ```bash
   node skills/write-adr/scripts/new-adr.ts "The issue tracker serves its UI without a build step"
   ```

   The title states the decision as a short sentence, not a topic. The script prints the file path and the ID.
3. Fill in the four sections. Keep the whole record under a page.
   - **Context:** what forced the choice, and what default or document it departs from.
   - **Decision:** what we do, in the present tense.
   - **Alternatives:** each option considered and why not.
   - **Consequences:** what gets easier, what gets harder, and what would make us revisit it.
4. If the decision replaces an earlier one, do not keep the old record: either rewrite it in place under its ID, or delete its file and its index row and write the new one. Every record in `docs/adr/` is in force; Git history keeps the old text. First find every `**Why:** ADR-NNNN` and every `AGENTS.md` link to the old ID (`git grep ADR-NNNN`) and point them at the record that now holds the decision.
5. If the decision adopts a repository as part of the stack (an open source library, tool or service, or a new app of ours), or drops one, update the catalog in the same change with `add-to-catalog`. The entry's `why` field names this record.
6. Link it from where people will look: the "Decisions" section of the affected module's `AGENTS.md`, and `**Why:** ADR-NNNN` on any requirement that exists because of it.
7. Finish with `run-checks`.

## Never

- Leave a superseded record in `docs/adr/`, or a link to a record that no longer exists.
- Change an accepted record's decision without a person's go-ahead.
- Record a decision that has not been made. Open questions go to a person.
- Use a record to excuse a failing check.
