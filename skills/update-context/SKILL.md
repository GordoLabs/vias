---
name: update-context
description: Bring a module's SPEC.md, AGENTS.md and contracts back in line with its code after a change. Use after any change to a module's behavior, rules, extension points or public surface, before run-checks.
metadata:
  tiers: core, pack, tenant, tool
  priority: P0
---

# Update the context

The next agent trusts these files over the code. A stale one is worse than a missing one.

## Steps

1. List what the change touched: `git diff --stat <base>` plus untracked files. For each module in the list, answer the four questions below.
2. **Did what the module must do change?** Then `SPEC.md` changes in the same change (`write-spec`). Check both directions:
   - behavior was added or altered with no requirement edited: add or edit the requirement;
   - a requirement was edited but the code and its tagged test were not: finish the code, or revert the requirement.
3. **Did the module's purpose, rules, extension points or do-not-touch list change?** Then update its `AGENTS.md`:
   - **Purpose:** one or two sentences, still true.
   - **Status:** remove "placeholder" once anything is built.
   - **Rules:** what a contributor must and must not do here that the checks cannot enforce.
   - **Extension points:** every hook, slot and config option other tiers may use, each with the contract that defines it.
   - **Do not touch:** generated files, frozen contracts, anything with an owner elsewhere.
   - **Stand-ins:** anything under `internal/` that stands in for a Core or pack module not built yet, and which module replaces it.
   - **Decisions:** the records that apply, by ID.
   - How to run and test it, if that changed.
4. **Did the public surface change?** Then `contracts/` changes with it. Every route, event and exported interface the code serves is in a contract, and nothing is in a contract that the code does not serve. A contract change that breaks a consumer needs a decision record.
5. **Did the layout or the repository rules change?** Then update the root `AGENTS.md` table and, for a format change, `checks/AGENTS.md`.
6. Delete what is no longer true. Do not append corrections under stale text.
7. Make sure the change file's `spec-impact` still matches the `SPEC.md` diff after your edits.
8. Finish with `run-checks`.

## Never

- Record history in `SPEC.md` or `AGENTS.md`. They describe now.
- Copy a requirement's text into `AGENTS.md`. Link the ID.
- Document another module's `internal/` code as something to call.
