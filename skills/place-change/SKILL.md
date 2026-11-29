---
name: place-change
description: Decide where a change belongs (core, industry pack, niche pack or tenant) and which extension point it uses, before writing any code. Use at the start of every feature, fix or customization request.
metadata:
  tiers: core, pack, tenant
  priority: P0
---

# Place a change

This skill decides and records. It changes no code.

## Steps

1. Restate the request as one sentence: who needs what, and why.
2. Run `orient` if you have not read the relevant module's `AGENTS.md` this session.
3. Classify the change by who would want it:
   - most businesses in any industry: **core**
   - most businesses in this industry: **industry pack**
   - businesses sharing a narrower capability (for example, anyone who works with wood): **niche pack**
   - this business only: **tenant**

   When unsure, choose the more specific tier. Promoting later is cheap; demoting is expensive.
4. Pick the module inside that tier. When a tenant sits on several packs, pick the pack whose `SPEC.md` already owns the nearest requirement.
5. Find the extension point. Read the "Extension points" section of the owning module's `AGENTS.md` and its `contracts/`.
   - Found: record which one and why it fits.
   - Not found, and the change is in a tenant on top of pack or Core behavior: stop. The pack or Core module needs a new extension point first, which is its own change in that tier (`add-extension-point`, not written yet: design the hook, slot or config option, add its contract, a requirement and a golden test).
   - Not needed: the change is new behavior wholly inside the chosen module.
6. If a Core or pack module the change needs is still a placeholder, a tenant-local stand-in is allowed only when it sits under the tenant's `internal/`, is listed in the tenant's `AGENTS.md` as a stand-in for that module, and is recorded with `write-adr`.
7. Record the placement decision in the change file's description (`write-spec` writes the file): tier, module, extension point, and the reason in one sentence.
8. Do not edit files outside the chosen tier. `run-checks` enforces the direction of imports, not placement, so this step is on you.

## Next

`write-spec` if the change alters what the module must do; otherwise the build, then `run-checks`.

## Never

- Edit core or pack files to satisfy a single tenant.
- Import a higher tier from a lower one, another tenant, or another module's `internal/`.
- Eject or copy a pack component into a tenant without a decision record.
