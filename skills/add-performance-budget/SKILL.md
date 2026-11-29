---
name: add-performance-budget
description: Write a performance requirement (metric, threshold, conditions) in a module's SPEC.md, add the performance test that proves it, and wire the same budget as a production alert. Use for a new API operation or screen, and for any module that has no budget yet.
metadata:
  tiers: core, pack, app, tool
  priority: P0
---

# Add a performance budget

One budget, stated once in `SPEC.md`, proven by a test in the pipeline and watched by an alert in production.

## Steps

1. Run `place-change`. The budget goes in the `SPEC.md` of the module that serves the operation or screen.
2. List what needs a budget: every operation in the module's `contracts/` and every screen it serves. Each must be covered by a performance requirement. No Core default budgets exist yet, so each module writes its own.
3. Name the persona who waits on it; if none fits, run `write-persona`. Take an ID: `node skills/write-spec/scripts/next-id.ts <module-dir>`.
4. Write the budget as `<metric> <comparator> <number> <unit>, <conditions>` and check it with the parser the check CLI uses:

   ```bash
   node skills/add-performance-budget/scripts/check-budget.ts "p95 response under 300 ms, 50 concurrent users, reference dataset"
   ```

   Exit code 1 means rule P5 will fail. These parse:
   - `p95 response under 300 ms, 50 concurrent users, reference dataset`
   - `wall time under 5 s, this repository, one run on a CI runner`
   - `p75 largest contentful paint under 2.5 s, reference dataset, one run on a CI runner`

   The comparator is `under`, `below`, `at most`, `within`, `over`, `above` or `at least`, never a symbol. The unit is one word with no spaces. The conditions (load and data size) are required and follow the first comma. Write `1000`, not `1,000`: a thousands separator does not parse. Read the printed parts and confirm they are what you meant.
5. Add the requirement with `write-spec`: `**Kind:** performance`, the `**Budget:**` line, `**Status:** proposed`, no statement.

   ```markdown
   ### ISSUES-R030: The issue list opens fast

   **Persona:** ASSIGNEE
   **Outcome:** An assignee can open their issue list without waiting.
   **Kind:** performance
   **Budget:** p95 response under 300 ms, 50 concurrent users, reference dataset
   **Status:** proposed
   ```

6. Write the performance test under the module's `tests/golden/`, with `[ID]` in its title. No load-test tool is chosen and no shared harness exists, so write it in the language's own runner (Vitest, pytest, JUnit 5, go test), or Playwright for a screen. A different tool is a decision for a person, recorded with `write-adr`. The test must:
   - set up the conditions the budget states. There is no shared reference dataset yet, so the test seeds its own data at the stated size;
   - measure the stated metric and fail when it misses the threshold, with the measured value and the budget in the failure message (see `[CHECKS-R016]` in `checks/tests/golden/cli.test.ts`);
   - write JUnit XML into `.reports/junit/`. In the platform, `pnpm test` runs only `checks/tests` today, so run any other module's runner yourself before `proof` and put the command in that module's `AGENTS.md`.
7. Set the requirement to `active` in the same change as the passing test.
8. Wire the alert: one rule in Grafana on the same metric and threshold as the budget, over production traffic, with the requirement ID in the rule's name. The metric comes from OpenTelemetry, so run `add-observability` first if the module does not emit it. A breach opens a ticket; it never blocks a merge. Until a deployed Grafana exists the rule file cannot be loaded or tested: write it, and say so in your report.
9. A budget looser than one the module already has, or than a Core default once those exist, needs a record: `write-adr`, then `**Why:** ADR-NNNN` on the requirement.
10. Write the change file with `skills/write-spec/scripts/new-change.ts` (`--impact adds`), then `update-context`, then `run-checks`.

## Enforced today, and not yet

- **P5, enforced:** the budget must parse.
- **P1, enforced:** an `active` performance requirement needs a tagged test that ran and passed. The check does not read the measurement, so the assertion inside the test is the only thing comparing it with the budget.
- **P6, proposed (CHECKS-R017):** the check itself compares the reported measurement with the budget.
- **P7, proposed (CHECKS-R018):** the check finds operations and screens with no budget. Until then, step 2 is on you.

## Never

- Loosen a budget, or retry a test until it passes, to get a green run. A noisy measurement goes to a person.
- Mark the requirement `active` with a test that does not measure, or that measures under lighter conditions than the budget states.
- State one number in `SPEC.md` and a different one in the test or the alert.
