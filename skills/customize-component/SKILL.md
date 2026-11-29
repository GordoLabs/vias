---
name: customize-component
description: Make a pack or Core component look or behave differently for one app, trying props, then slots, then a wrapper, in that order, with ejecting as a recorded last resort. Use when an app needs a shared component changed and the request is more than a theme change.
metadata:
  tiers: app
  priority: P0
---

# Customize a component

The app changes how it uses the component. The component itself stays as the pack or Core ships it.

In an organization's fork the same ladder applies to the app's own components. An edit to one of the app's files is the last rung there, and needs `record-customization` in the same change.

## Steps

1. Run `place-change`. It must come back as the app tier. If most apps on the pack would want the change, it is a pack change (`add-component`, or `promote-extension` later). If the request is only colors, type, logo or density, use `theme-app`.
2. Read what the component offers: the "Extension points" section of the owning module's `AGENTS.md`, its `contracts/`, and its Storybook stories. The component catalog (the MCP server, and Storybook) is not built yet, so until then read the component's exported props type and slots in its source, through its public surface only.
3. Write the requirement in the app's `SPEC.md` with `write-spec`, starting `proposed`:

   ```bash
   node skills/write-spec/scripts/next-id.ts .
   ```

4. Take the first rung of this ladder that does the job. Do not skip one because a later rung is quicker.
   1. **Props.** Pass a different value for a prop the component already has.
   2. **Slots.** Fill a named slot with the app's own content, for example a late fee row in the `InvoiceSummary` slot.
   3. **Wrapper.** Write an app component that renders the original and adds behavior around it: fixed props, extra content before or after, a changed callback. The wrapper imports the original from its public surface and reaches into nothing inside it.
5. If no rung fits, stop. The component needs a new prop or slot, which is a change in its own tier: hand off to `add-extension-point`, then come back to step 4. Say so in your reply and do not edit the pack or Core component from this change.
6. Eject only when `add-extension-point` cannot serve the need, for example the app must replace the component's whole structure. Ejecting copies the component into the app, where it stops receiving upgrades.
   - Record it first with `write-adr`: what was needed, which prop, slot and wrapper were tried, and why an extension point would not do.
   - The registry that copies a component is not built yet. Copy the source by hand into the app, keeping a comment that names the origin module and the record.
   - List it in the app's `AGENTS.md` as ejected, with the origin and the record ID. The check that flags ejected components is not built yet, so this list is the only trace `upgrade-core` will have.
7. Add a golden test under the app's `tests/golden/` with the ID in its title, `test("[ISSUES-R020] the issue card shows the severity in its footer", ...)`: Vitest for the component alone, Playwright when the journey on a screen is what changed. The runner must write JUnit XML into `.reports/junit/`. Make sure the app's test command runs it. When the test passes, set the requirement to `active`.
8. Run `update-context`: note the customization in the app's `AGENTS.md` (which component, which rung).
9. Finish with `run-checks`.

## Next

`promote-extension` when the same customization shows up in a second app.

## Never

- Edit a pack or Core component to satisfy one app.
- Eject or copy a component without a decision record, or while a prop, slot or wrapper would do.
- Import a component's `internal/` code from a wrapper, or restyle it by targeting its inner markup.
- Hard-code colors or spacing in a wrapper. Those are tokens (`theme-app`).
