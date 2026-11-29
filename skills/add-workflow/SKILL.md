---
name: add-workflow
description: Build a multi-step process as a status column plus background jobs, with named hooks, timeouts, compensation and a golden test. Use for any process that has several steps, waits for a person, a date or another system, or must finish once started. There is no workflow engine in v0.
metadata:
  tiers: core, pack, tenant
  priority: P0
---

# Add a workflow

Every workflow has the same shape: the record's status column says where it is, and one background job per step moves it on. Packs define the standard workflows; tenants customize them through hooks (`extend-workflow`).

The shared workflow template comes with `core/jobs`, which is not built yet, and so are the language templates. Until then, build the shape in step 5 by hand.

## Steps

1. Run `choose-integration-pattern` to confirm this is a workflow. One step that only needs to retry is a single background job, not a workflow. Run `place-change` for the tier and module that own it.
2. Find the module's language: its `AGENTS.md` and the decision record that chose it. If none is chosen, run `choose-language` first.
3. Write the workflow down before any code, as a table in your reply:
   - every status, including the end states (done, failed, cancelled);
   - for each step: the status it starts from, the status it ends in, and what it does;
   - for each wait: what ends it, the timeout, and the status a timeout leads to;
   - for each step with an effect outside the database: the compensation that undoes it;
   - the named hooks other tiers may implement (`beforeReminderSend`), and any step configuration.
4. Write the requirements with `write-spec`, taking IDs from `node skills/write-spec/scripts/next-id.ts <module-dir> <count>`: one per persona outcome. At least the path to done, each timeout, and each compensation.
5. Build it:
   - **Status column.** A new plain SQL migration in `migrations/` adds the column to the record's table, limited to the statuses from step 3 (see `migrations/README.md`; nothing in the repo runs dbmate yet, so apply it to a development database by hand). On live data, use `safe-migration`.
   - **One job per step**, in the language's job library: graphile-worker (TypeScript), Procrastinate (Python), db-scheduler (Java), River (Go). A job loads the record, exits if the status is not the one it starts from, does its work, then sets the next status and enqueues the next job in one transaction. That check is what makes a retry or a duplicate harmless.
   - **Waits and timeouts.** Enqueue a job to run at the deadline. When it runs, it moves the record to the timeout status only if the status has not moved. Never sleep in a job.
   - **Compensation.** When a step fails for good (the job library's retries are used up), a job runs the compensations of the completed steps in reverse order and sets the failed status.
   - **Hooks.** Each is a named call with a default that does nothing, and a contract in the module's `contracts/`. The workflow calls the hook; it never checks which tenant it is running for.
6. If the workflow is in a tenant and uses job code that Core should own, that code is a stand-in: under the tenant's `internal/`, listed in the tenant's `AGENTS.md`, recorded with `write-adr` (`place-change`, step 6). A pack or Core module that builds a workflow before the template exists records that with `write-adr` too, so it can be moved onto the template later.
7. Write the golden test under `tests/golden/` in the language's runner (Vitest, pytest, JUnit 5, go test), with `[ID]` in each title. It drives the workflow through the job code, not around it, and covers: the path to done, each timeout, a failure that compensates, and one step run twice with one effect. The runner must write JUnit XML into `.reports/junit/`; `pnpm test` runs only the check CLI's own tests today, so run the module's runner yourself. Set each requirement to `active` once its test passes.
8. Run `update-context`: every hook and step option is under "Extension points" in the module's `AGENTS.md` with its contract, and the statuses are in `contracts/` if other modules can read them.
9. Finish with `run-checks`.

## Never

- Add a workflow engine, a cron script outside the job library, or an in-memory timer.
- Keep workflow state anywhere but the status column and the job queue.
- Change the status and enqueue the next job in separate transactions.
- Call a model from a running step. Business logic must run without one.
- Branch on a tenant's name inside a pack or Core workflow. Add a hook.
