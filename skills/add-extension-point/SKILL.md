---
name: add-extension-point
description: Design a hook, slot or config option in a Core or pack module so a higher tier can change its behavior without editing it, with a contract, a requirement, a golden test and an entry in the module's AGENTS.md. Use when place-change found no suitable extension point for an app or pack customization.
metadata:
  tiers: core, pack
  priority: P0
---

# Add an extension point

This is a change in the Core or pack module that owns the behavior. The app change that needs it comes after, in the app's repository, once the point is released as a tag and the app pins it (`upgrade-core`).

## Steps

1. Take the placement from `place-change`: the owning module, and what the higher tier needs to vary. Run `orient` in the owning module if you have not.
2. Check again that nothing fits. Read "Extension points" in the module's `AGENTS.md` and its `contracts/`. That section is the only list; the check CLI cannot list extension points yet. Widening an existing point with an optional field beats adding a new one.
3. Choose the least powerful kind that does the job:
   - **Config option:** a value varies (a threshold, a step order, a mapping). No app code runs.
   - **Hook:** behavior varies at a named moment in a process (`beforeReminderSend`, `computeFees`). The app supplies code.
   - **Slot:** part of a UI component varies. Try a prop first, then a slot. A look-only change is a design token, not an extension point.
4. Name it for the moment or the thing, never for the app or organization that asked: `invoiceLifecycle.computeFees`, not `acmeLateFee`. If you cannot name it without them, the behavior belongs in the app or the fork.
5. Fix the default. With no implementation and no value set, the module does exactly what it did before. That is the backward-compatibility rule, and the proof is that every existing golden test passes unedited.
6. Write the contract in the module's `contracts/`: JSON Schema for a hook's input and output or for a config option (name, type, default), an event schema if the point is an event, the component's typed props for a slot. Per-language types are meant to be generated from the contract; no generator exists yet, so write them by hand to match it exactly.
7. Write the requirement in the owning module's `SPEC.md` with `write-spec`. It names a persona from that module's tier or below, and its statement says when the point is used, what the default is, what an implementation may change, and what happens when an implementation fails or a value is invalid.
8. If the point lets a higher tier replace what an existing requirement states, add `**Overridable:** yes` to that requirement, which counts as `updates` in the change file. The app's replacing requirement then carries `**Overrides:** <ID>`. Today the spec check only verifies that `Overridable` is `yes` or `no`; it does not check `Overrides` against anything. `node skills/upgrade-core/scripts/overrides.ts apps/<name> HEAD` does: it reports a target that is missing or not marked `yes`.
9. Build it, with golden tests in the owning module's `tests/golden/`, each tagged `[ID]`:
   - nothing registered or set: the default behavior;
   - a fixture implementation or value: it is used, and its result takes effect;
   - a failing implementation or invalid value: what the requirement says happens.

   The fixture lives with the test. A Core or pack test never imports an app. Set the requirement `active` once the tests pass.
10. List the point under "Extension points" in the module's `AGENTS.md` (`update-context`): name, kind, contract file, requirement ID, and one line on when to use it.
11. Write the change file with `skills/write-spec/scripts/new-change.ts`, `--impact adds` (or `adds,updates`), with the placement in the description.
12. Finish with `run-checks`.

## Next

Back to the change that needed the point: `place-change` now finds it, and the app implements it in its own tier.

## Never

- Add a branch on an app's or an organization's name or ID inside Core or a pack.
- Rename, remove or add a required field to an existing extension point. Add a new one beside it; if the old one must go, that is a decision record (`write-adr`) and a person's call.
- Edit an existing golden test to make room for the new point.
- Expose `internal/` code as the extension point. The contract is the surface.
- Add a point nobody has asked for.
