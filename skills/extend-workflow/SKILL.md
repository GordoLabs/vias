---
name: extend-workflow
description: Give an app different behavior in a pack workflow by implementing one of the workflow's named hooks or setting its step configuration, without editing the pack. Use when an app needs a pack or Core workflow to do something extra, different or in another order.
metadata:
  tiers: app
  priority: P0
---

# Extend a workflow

The pack owns the workflow. The app owns what happens inside a hook. This skill writes only the app's own files, never anything under `.platform/`.

No pack workflow or hook exists yet, so today step 2 will usually end in a stop. That is the correct result, not a failure of the skill.

## Steps

1. Run `place-change`. It must come back with the app tier, the pack module that owns the workflow, and the hook or step option to use. If it placed the change in the pack (most businesses in the industry would want it), this is the wrong skill: that is a pack change.
2. Find the extension point by hand: the "Extension points" section of the pack's `AGENTS.md`, then the hook's contract in the pack's `contracts/`. Read what the hook receives, what it may return, and when the workflow calls it.
   - A hook or step option fits: go on.
   - None fits: stop. Do not edit the pack workflow and do not copy it into the app. The pack needs a new hook first, which is `add-extension-point`, a separate change in the platform repository. Come back here when it is released as a tag and the app pins it (`upgrade-core`).
   - One nearly fits: it does not fit. Stop the same way and say what is missing.
3. Prefer configuration to code. If a step option does the job (order, skip, a timeout length), set it in the app and write no hook.
4. Write the requirement in the app's `SPEC.md` with `write-spec`, taking the ID from `node skills/write-spec/scripts/next-id.ts .`. It states what this app's users get, and names the pack hook only in the statement.
5. Implement the hook in the app, in the pack workflow's language, because a hook runs inside the workflow's process. Import only the pack's public surface: the hook's contract and the types generated from it. Never anything under the pack's `internal/`.
6. Keep the hook inside these limits:
   - it is safe to run twice with the same input, because the step that calls it can be retried;
   - it does not write the workflow's status column or enqueue the workflow's jobs. It returns a value and the workflow acts on it;
   - slow work, or a call to an external system, is not done in the hook. Run `choose-integration-pattern`; it will be a background job in the language's job library (graphile-worker, Procrastinate, db-scheduler, River);
   - it fails loudly. A hook that swallows an error hides it from the workflow's retry and compensation.
7. Register the hook the way its contract says. Hook registration comes from the shared workflow template in `core/jobs`, which is not built yet; if the pack's `AGENTS.md` does not say how an app registers a hook, stop and treat it as a missing extension point (step 2).
8. Write the golden test under the app's `tests/golden/`, in the language's runner (Vitest, pytest, JUnit 5, go test), with `[ID]` in the title. It runs the pack workflow with the app's hook in place and asserts the app's outcome, and it runs the hooked step twice and asserts one effect. The runner must write JUnit XML into `.reports/junit/`; in the platform, `pnpm test` runs only the check CLI's own tests today, so run a Core or pack module's runner yourself; an app's test command runs its own. Run the pack's own golden tests too, unmodified. Set the requirement to `active` once the test passes.
9. Run `update-context`: the app's `AGENTS.md` names the pack workflow, the hook or option used, and the requirement ID.
10. Finish with `run-checks`.

## Never

- Edit, copy or wrap the pack workflow, its jobs or its migrations to serve one app.
- Add an app check to pack code ("if app is X").
- Edit a pack golden test to make the extension pass.
- Reach into the pack's `internal/` code or its tables from a hook.
- Use a hook for something it was not named for because it happens to run at the right moment.
