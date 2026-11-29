---
name: create-tenant
description: Scaffold a new tenant module under tenants/ with its SPEC.md, AGENTS.md, CLAUDE.md, personas, contracts and golden test folders, ready for its first requirement. Use when starting a new system or a new company's system, before any persona, requirement or code for it exists.
metadata:
  tiers: tenant
  priority: P0
---

# Create a tenant

Each system we build is one tenant. This skill makes the empty module; it builds no behavior.

## Steps

1. Check the system is new. Run `ls tenants` and read the purpose line of each tenant's `AGENTS.md`. If one already covers the request, stop and run `place-change` instead.
2. Choose three things:
   - **Name:** lower-case words joined by hyphens, naming the business or the system (`acme-wood`, `issue-tracker`). It becomes the folder and the import path, so it does not change later.
   - **Prefix:** upper-case letters, digits and hyphens, short, for requirement IDs (`ACME` gives `ACME-R001`). It must not be used by any other module or by an ID in `spec/retired-ids.txt`.
   - **Purpose:** one sentence saying whose system this is and what it is for.
3. Scaffold it. Never create the folder by hand:

   ```bash
   node skills/create-tenant/scripts/new-tenant.ts acme-wood ACME "Acme Wood's order desk: quotes, orders and deliveries."
   ```

   The script writes `tenants/<name>/` with `SPEC.md` (front matter `module` and `prefix`, no requirements), `AGENTS.md` (Purpose, Status, Rules, Extension points, Do not touch, Stand-ins, Decisions), `CLAUDE.md` pointing at it, and empty `personas/`, `contracts/` and `tests/golden/`. It refuses an existing tenant, an invalid name, and a prefix that is invalid or taken.
4. Confirm the module is seen and clean: `node checks/src/cli.ts spec boundaries` passes, and `node skills/write-spec/scripts/next-id.ts tenants/<name>` prints `<PREFIX>-R001`.
5. Leave out what is not built. The tenant's config, theme and deploy profile have no format yet, so the script writes none and you do not invent one. They arrive with their own skills:
   - service code, from a language template: `choose-language` (run it next);
   - theme tokens: `theme-tenant`;
   - deploy profile: `deploy`.
6. If the tenant builds on a pack, say which in the Purpose line of its `AGENTS.md`. There is no dependency manifest yet, so this line is the only record.
7. Write the change file. A tenant with no requirements has no spec impact:

   ```bash
   node skills/write-spec/scripts/new-change.ts create-acme-wood --impact none \
     --description "Tenant tier, new tenant acme-wood. Scaffolds the module; no behavior yet."
   ```

8. Finish with `run-checks`.

## Next

`choose-language` for the service, then `write-persona` for the tenant's users and `write-spec` for its first requirements. Each requirement starts `proposed` and gets a golden test tagged `[ID]` when built; `update-context` removes "placeholder" from the Status line once anything is.

## Never

- Copy another tenant's folder to start a new one, or import from another tenant.
- Reuse a prefix, or pick one a retired ID used.
- Hand-write config, theme or deploy files in a format no skill or template defines.
- Add a requirement as `active` in the scaffolding change. Nothing is built yet.
