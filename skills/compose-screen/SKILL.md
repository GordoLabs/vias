---
name: compose-screen
description: Build a new page or view from existing components and data hooks, with a Playwright golden test for the main user journey and a performance requirement. Use when a pack or app needs a new screen, or a new view on an existing one.
metadata:
  tiers: pack, app
  priority: P0
---

# Compose a screen

A screen arranges components that exist and reads data through hooks that exist. It adds no new reusable component and no new API. It is one of three ways into an app: whatever the screen lets a person do must already be an operation in the contract, so their assistant can do it too through the MCP server and the CLI (ADR-0009). A screen never holds a capability of its own.

## Steps

1. Run `place-change`. A screen most businesses in the industry want belongs in the pack. A screen for one app's users belongs in the app. A screen only one organization wants belongs in its fork, as new files of its own (`place-change`, the fork layers).
2. Write down the main user journey in one sentence: the persona, where they start, what they do, what they see at the end. If no persona fits, run `write-persona`.
3. List the pieces the screen needs and find each one:
   - **Components:** the "Extension points" section of `core/ui-kit/AGENTS.md` and of the packs the module depends on. The component catalog (the MCP server, and Storybook) is not built yet, so read those files by hand.
   - **Data:** the operations in the owning module's `contracts/`.

   A missing reusable component is `add-component` first. A missing operation is its own data change first (`add-entity` or `add-field`). Do not build either inside the screen.
4. Write two requirements with `write-spec`, both starting `proposed`:

   ```bash
   node skills/write-spec/scripts/next-id.ts . 2
   ```

   - a `behavior` requirement for the journey;
   - a `performance` requirement for the screen, with `**Budget:** <metric> under <number> <unit>, <conditions>`. Every screen has one. Write this one with `add-performance-budget`.
5. Build the screen in React and TypeScript:
   - a TanStack Router route for the page;
   - TanStack Query hooks for the data, over the client generated from the contract. No generator exists yet, so write each hook by hand against the contract and call nothing that is not in a contract;
   - components imported from the public surface of ui-kit and the packs, laid out with Tailwind and design tokens only;
   - the loading, empty and error states, each using an existing component.

   `core/ui-kit` and the packs are placeholders. An app that needs a piece that does not exist yet may stand in for it only as `place-change` step 6 allows: under the app's `internal/`, listed in its `AGENTS.md`, recorded with `write-adr`.
6. Add a Playwright golden test for the main journey under the module's `tests/golden/`, with the behavior requirement's ID in its title: `test("[ISSUES-R019] a triager opens the board and sees unassigned issues first", ...)`. It walks the journey from step 2 through the page as the persona would, using roles and labels and not CSS selectors.
7. Make the test report. Playwright is not installed in this repository; adding it is part of the first screen's change. Configure its JUnit reporter to write into `.reports/junit/`. Add the Playwright run to the app's test command in this change (in the platform, `pnpm test` runs only the check CLI's tests, so add it there). When the test passes, set the behavior requirement to `active`.
8. Run `update-context`: add the route to the module's `AGENTS.md`, and remove "placeholder" from its status.
9. Finish with `run-checks`.

## Next

`add-performance-budget` to prove the screen's budget and make that requirement `active`.

## Never

- Build a reusable component, an API route or a database query inside a screen.
- Fetch data outside a TanStack Query hook, or call an operation that is in no contract.
- Leave a screen with no performance requirement, or mark that requirement `active` with no passing performance test.
- Import another app, a higher tier, or another module's `internal/`.
