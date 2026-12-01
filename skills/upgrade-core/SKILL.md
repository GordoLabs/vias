---
name: upgrade-core
description: Bring an app up to date with a newer platform release (Core, packs, checks and skills), fix what breaks in the app through extension points, and list the overrides and ejected components a person must review. Use when the platform has a release tag newer than the one the app pins.
metadata:
  tiers: app
  priority: P0
---

# Upgrade Core and packs

An app pins the platform at one release tag in `platform.json`, and `.platform/` is a checkout of that tag (ADR-0005). An upgrade moves the pin to a newer tag and makes the app pass again. This skill runs in the app's repository. It never edits the platform.

For an organization's fork, taking the app's own updates is a different job: `merge-upstream`.

## Steps

1. Run `run-checks` on the app as it is. Note every failure that already exists, so you do not blame the upgrade for it.
2. Read what is coming, before taking it. With `<old>` the tag in `platform.json` and `<new>` the tag to move to:

   ```bash
   git -C .platform fetch --depth 1 origin "refs/tags/<new>:refs/tags/<new>"
   git -C .platform diff --stat <old> <new> -- core packs migrations checks skills
   git -C .platform diff --name-only <old> <new> -- .changes
   ```

   The new change files are the release notes: each states its tier, module and the requirement IDs it added, updated or removed. Read them with `git -C .platform show <new>:<path>`, along with those requirements and any changed `contracts/` and "Extension points" sections.
3. List the app's overrides and which targets the upgrade changes:

   ```bash
   node skills/upgrade-core/scripts/overrides.ts <new>
   ```

   It prints one line per `**Overrides:**` in the app's `SPEC.md`: unchanged, changed, removed, missing, or not marked `Overridable: yes`. The check CLI does not do this yet. Every line that is not "unchanged" goes in the report for a person to review.
4. Take the changes in: set `tag` in `platform.json` to `<new>`, then run `sh scripts/sync-platform.sh` (or the app's own command for it, such as `pnpm platform`), then `sh .platform/checks/bin/pin-vias <new>` so `vias.lock` pins the checks released with that tag (ADR-0001). Take one release at a time when several are waiting and any of them breaks something.
5. Run `run-checks`. For each new failure, fix the app, not Core or the pack:
   - a contract the app uses changed: update the app's use of it;
   - a hook, slot or config option changed: re-implement it against the new contract;
   - a boundary finding: the app was reaching past the public surface. Use the contract;
   - a check rule is new or stricter: make the app meet it;
   - no extension point serves the app any more: stop. That is a platform change (`place-change` and `add-extension-point` in the platform repository), released as a new tag before the app can use it;
   - the platform fails its own checks at that tag: escalate. That is not the app's to fix.
6. Rebuild the app's CLI if it has one (`cargo build --manifest-path cli/Cargo.toml`): it depends on `.platform/core/agent`, so the new tag can change it. Commit the updated `cli/Cargo.lock`, and run the app's agent-surface tests.
7. Replace stand-ins. For each entry under "Stand-ins" in the app's `AGENTS.md` whose Core or pack module is now built, move the app onto the real module, delete the stand-in, and write a record with `write-adr` that replaces the one that allowed it.
8. List ejected components. There is no registry and no ejected-component report yet, so find them by hand: decision records and the app's `AGENTS.md` that mention a component ejected or copied from a pack. Do not rewrite them. Name each in the report next to the pack component it came from, for manual review.
9. If the app now behaves differently, change its requirement with `write-spec` and its golden test tagged `[ID]` in the same change. Then `update-context` for the app: Stand-ins, Decisions, Extension points used.
10. Write the change file with `skills/write-spec/scripts/new-change.ts`: `--impact none` if no app requirement changed, with the description naming the old and new tags.
11. Finish with `run-checks`, then report: the tags, each breakage and its fix, overrides to review, ejected components to review, new files under `.platform/migrations/` that a deploy must run, and anything escalated.

## Never

- Edit anything under `.platform/` to make an app pass. It is overwritten by the next sync.
- Loosen, skip or delete an app golden test to get through the upgrade.
- Eject or copy a pack component to dodge a breakage.
- Report an upgrade as done while an override is listed as changed and nobody has reviewed it.
- Pin a branch or a commit instead of a release tag, or invent a tag, lockfile entry or changelog.
