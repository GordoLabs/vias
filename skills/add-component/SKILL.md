---
name: add-component
description: Add a reusable React component to Core ui-kit or to a pack, with props, slots and design tokens, Storybook stories and accessibility checks. Use when a UI piece will be used by more than one screen or more than one tenant and no existing component covers it.
metadata:
  tiers: core, pack
  priority: P0
---

# Add a component

A component is built once and customized through props, slots and tokens. It is never forked.

## Steps

1. Run `place-change`. Core ui-kit holds base components with no business meaning (a button, a table). A pack holds compositions with business meaning (an `InvoiceTable`). If only one tenant wants it, this is the wrong skill: use `customize-component`, or build it inside that tenant's screen with `compose-screen`.
2. Check that it does not exist already. The component catalog (the MCP server, and Storybook) is not built yet, so read the "Extension points" section of `core/ui-kit/AGENTS.md` and of each pack's `AGENTS.md`, and list the module's source directory.
3. Write the requirement with `write-spec`, one per persona outcome, starting `proposed`:

   ```bash
   node skills/write-spec/scripts/next-id.ts core/ui-kit
   ```

4. Build it in React and TypeScript on shadcn/ui and Tailwind:
   - **Props** carry data, variants and callbacks. Give every optional prop a default.
   - **Slots** are named places where another tier may put its own content. Add one for each region a pack or tenant could reasonably want to replace, and render a default when it is empty.
   - **Design tokens** supply every color, spacing and typography value. Write no literal color, size or font in the component.
   - A pack component composes ui-kit components through ui-kit's public surface. It does not copy them.

   `core/ui-kit` is a placeholder with no token file and no components. A ui-kit change may create them. A pack or tenant that needs a ui-kit piece that does not exist does not build it locally: that piece is its own Core change first. The one exception is the tenant stand-in rule in `place-change` step 6.
5. Export the component from the module's public surface. Helpers other modules must not import go under `internal/`.
6. Write Storybook stories next to the component: one per variant and per state (empty, loading, error, disabled), and one that fills each slot. Storybook is not set up in this repository; setting it up for the module is part of the first component's change.
7. Run the accessibility checks on every story. The stack does not name the tool, so until one is chosen (record the choice with `write-adr`) check by hand and in the golden test: every control is reachable and operable by keyboard, focus is visible, every control has an accessible name and the right role, and text contrast comes from tokens that meet it.
8. Add a golden test under the module's `tests/golden/` with the ID in its title, `test("[UIKIT-R004] the table shows an empty state when it has no rows", ...)`, in Vitest. The runner must write JUnit XML into `.reports/junit/`. Root `pnpm test` runs only the check CLI's tests today, so add the module's runner to it in this change. When the test passes, set the requirement to `active`.
9. Run `update-context`: list every prop group and slot other tiers may use under "Extension points" in the module's `AGENTS.md`, and remove "placeholder" from its status.
10. Finish with `run-checks`.

## Next

`compose-screen` to put the component on a page.

## Never

- Put business meaning in a Core ui-kit component, or tenant-specific behavior in a pack component.
- Hard-code a color, spacing or font value in place of a token.
- Ship a component with no story, or with a slot that has no default.
- Import a pack from Core, a tenant from a pack, or another module's `internal/`.
