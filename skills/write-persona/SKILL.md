---
name: write-persona
description: Create or update a persona file, the description of one kind of user that requirements are written for. Use when a requirement serves a kind of user not yet described, or when something new is learned about an existing one.
metadata:
  tiers: core, pack, tenant
  priority: P0
---

# Write a persona

## Steps

1. Look for an existing persona first: the root `personas/` (Core), then `personas/` inside the pack or tenant. Reuse one if its "Wants" already covers the need; a second persona with the same goal is a duplicate.
2. Choose where a new one lives. Put it at the lowest tier that every module needing it can see:
   - used by Core modules, or by everything: root `personas/`;
   - specific to an industry or capability: the pack's `personas/`;
   - specific to one business: the tenant's `personas/`.

   A requirement may only name personas from its own tier or below (rule U2), and a tenant's personas are invisible to every other tenant.
3. Choose the ID: uppercase letters, digits and hyphens, a role and not a person (`TEAM-LEAD`, not `ALICE`). It must be unique across the repository.
4. Write `<ID>.md`:

   ```markdown
   ---
   id: TEAM-LEAD
   name: Team lead
   confidence: assumed
   ---

   **Who:** Runs a team of 3 to 15 people.
   **Wants:** To know who is doing what.
   **Works in:** A weekly planning meeting, on a laptop.
   ```

   `Who` and `Wants` are required. `Wants` is an outcome in the user's terms, not a feature.
5. Set `confidence` honestly. `assumed` means we believe it. `observed` means real users showed it, and the file links the evidence (interview notes, tickets, usage data) under an `**Evidence:**` line. Never write `observed` without a link.
6. When updating a persona, check every requirement that names it (`grep -rn "<ID>" --include=SPEC.md .`). If the change to `Wants` makes an outcome untrue, fix that requirement with `write-spec` in the same change.
7. Finish with `run-checks`.

## Never

- Invent evidence, or mark a persona `observed` from a guess.
- Rename a persona ID that requirements already use without updating them in the same change.
- Describe the system in a persona file. It describes a person.
