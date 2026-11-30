---
name: place-change
description: Decide where a change belongs (core, industry pack, niche pack, app or an organization's fork) and which extension point it uses, before writing any code. Use at the start of every feature, fix or customization request.
metadata:
  tiers: core, pack, app, fork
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
   - the users of one app, whichever organization runs it: **app**
   - one organization only: **the organization's fork** of the app (see below)

   When unsure, choose the more specific tier. Promoting later is cheap; demoting is expensive.
4. Pick the module inside that tier. Core and packs are in the platform repository; an app is its own repository and its own module. When an app sits on several packs, pick the pack whose `SPEC.md` already owns the nearest requirement.
5. Find the extension point. Read the "Extension points" section of the owning module's `AGENTS.md` and its `contracts/`.
   - Found: record which one and why it fits.
   - Not found, and the change is in an app on top of pack or Core behavior: stop. The pack or Core module needs a new extension point first, which is its own change in the platform repository (`add-extension-point`), released as a tag the app then pins (`upgrade-core`).
   - Not needed: the change is new behavior wholly inside the chosen module.
6. If a Core or pack module the change needs is still a placeholder, an app-local stand-in is allowed only when it sits under the app's `internal/`, is listed in the app's `AGENTS.md` as a stand-in for that module, and is recorded with `write-adr`.
7. Record the placement decision in the change file's description (`write-spec` writes the file): tier, module, extension point, and the reason in one sentence.
8. Do not edit files outside the chosen tier. From an app, that means nothing under `.platform/`: a Core or pack change is made in the platform repository. `run-checks` enforces the direction of imports, not placement, so this step is on you.

## A change to an open source project

When the change needs an open source project to behave differently, do not patch it inside our module. Work down the ladder in ADR-0008: configure it, use its own extension points, or wrap it in our code. Next, contribute the change upstream. Keep a lasting fork only when we plan to diverge substantially. Contributing and forking both happen in a `GordoLabs/<name>` fork, so update the project's catalog entry first with `add-to-catalog`. Then make the change there with `record-customization`.

## In an organization's fork of an app

A fork may change anything, and every upstream file it changes is a place a later merge can conflict (ADR-0005). After steps 1 and 2, pick the first layer in this order that does the job, and say in the change file which one and why the ones above it did not:

1. **Configuration**: a setting the app already reads.
2. **Theme**: design tokens (`theme-app`).
3. **A hook or slot** the app declares under "Extension points" (`extend-workflow`, `customize-component`).
4. **A wrapper**: the organization's own component or function around the app's public one.
5. **New files of the organization's own**, in a directory upstream does not write to. New files never conflict.
6. **An edit to one of the app's own files.** Last resort. Keep it to the few lines that call the organization's code, and record it with `record-customization` in the same change. If the file is under `internal/`, tell the person first that upstream may change it at any time.

When layer 6 is the answer because no extension point exists, say so in the report and offer to draft the request for one upstream: that is what lets the customization move up a layer later.

## Next

`write-spec` if the change alters what the module must do; otherwise the build, then `run-checks`.

## Never

- Edit core or pack files to satisfy a single app, or an app's upstream files to satisfy a single organization.
- Import a higher tier from a lower one, another app, or another module's `internal/`.
- Eject or copy a pack component into an app without a decision record.
- In a fork, edit an upstream file when a lower layer works, or without a customization record.
