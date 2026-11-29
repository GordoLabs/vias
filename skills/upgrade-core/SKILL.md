---
name: upgrade-core
description: Bring a tenant up to date with newer Core and pack code, fix what breaks in the tenant through extension points, and list the overrides and ejected components a person must review. Use when Core or a pack has changed on the base branch since the tenant was last brought up to date, or when a new Core or pack version is released.
metadata:
  tiers: tenant
  priority: P0
---

# Upgrade Core and packs

There are no versioned releases of Core or packs yet. Everything lives in this repository, so today an upgrade means taking the base branch's `core/`, `packs/` and `migrations/` into the tenant's branch and making the tenant pass again. Steps marked "when versions exist" do not apply until Core and packs ship as versioned packages.

## Steps

1. Run `run-checks` on the tenant's branch as it is. Note every failure that already exists, so you do not blame the upgrade for it.
2. Read what is coming, before taking it:

   ```bash
   git fetch origin
   git diff --stat HEAD...origin/main -- core packs migrations
   git diff --name-only HEAD...origin/main -- .changes
   ```

   The new change files are the release notes: each states its tier, module and the requirement IDs it added, updated or removed. Read those requirements, and any changed `contracts/` and "Extension points" sections.
3. List the tenant's overrides and which targets the upgrade changes:

   ```bash
   node skills/upgrade-core/scripts/overrides.ts tenants/acme-wood origin/main
   ```

   It prints one line per `**Overrides:**` in the tenant's `SPEC.md`: unchanged, changed, removed, missing, or not marked `Overridable: yes`. The check CLI does not do this yet. Every line that is not "unchanged" goes in the report for a person to review.
4. Take the changes in: merge the base branch into the tenant's branch, the way the team normally does. When versions exist: bump the Core and pack versions the tenant declares instead. No such declaration exists today.
5. Run `run-checks`. For each new failure, fix the tenant, not Core or the pack:
   - a contract the tenant uses changed: update the tenant's use of it;
   - a hook, slot or config option changed: re-implement it against the new contract;
   - a boundary finding: the tenant was reaching past the public surface. Use the contract;
   - no extension point serves the tenant any more: stop, and go to `place-change` and `add-extension-point` as a separate Core or pack change;
   - Core or the pack fails its own checks: escalate. That is not the tenant's to fix.
6. Replace stand-ins. For each entry under "Stand-ins" in the tenant's `AGENTS.md` whose Core or pack module is now built, move the tenant onto the real module, delete the stand-in, and write a record with `write-adr` that replaces the one that allowed it.
7. List ejected components. There is no registry and no ejected-component report yet, so find them by hand: decision records and the tenant's `AGENTS.md` that mention a component ejected or copied from a pack. Do not rewrite them. Name each in the report next to the pack component it came from, for manual review.
8. If the tenant now behaves differently, change its requirement with `write-spec` and its golden test tagged `[ID]` in the same change. Then `update-context` for the tenant: Stand-ins, Decisions, Extension points used.
9. Write the change file with `skills/write-spec/scripts/new-change.ts`: `--impact none` if no tenant requirement changed, with the description saying which change files were taken in.
10. Finish with `run-checks`, then report: what was taken in, each breakage and its fix, overrides to review, ejected components to review, new files under `migrations/` that a deploy must run, and anything escalated.

## Never

- Edit `core/` or `packs/` in an upgrade change to make a tenant pass.
- Loosen, skip or delete a tenant golden test to get through the upgrade.
- Eject or copy a pack component to dodge a breakage.
- Report an upgrade as done while an override is listed as changed and nobody has reviewed it.
- Invent a version number, lockfile entry or changelog. None exists yet.
