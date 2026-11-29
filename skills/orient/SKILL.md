---
name: orient
description: Read the repository map, the tier layout and the target module's personas, spec, rules and contracts, then write a short plan. Use at the start of any task in a module you have not read this session, before place-change or any edit.
metadata:
  tiers: core, pack, tenant, tool
  priority: P0
---

# Orient

Read before you write. This skill changes no files.

## Steps

1. Read the root `AGENTS.md`: the layout table and the five rules.
2. Name the module the request is about. A module is a directory under `core/`, `packs/` or `tenants/`, or one of `checks/`, `mcp/`, `builder/`. If you cannot tell which, list the candidates with `ls core packs tenants` and read each candidate's `AGENTS.md` purpose line.
3. In that module, read in this order:
   - `AGENTS.md`: purpose, rules, extension points, do-not-touch.
   - `SPEC.md`: what it must do. Note which requirements are `active` (proven by tests) and which are `proposed`.
   - `personas/` (packs and tenants), plus the root `personas/` for Core personas.
   - `contracts/`: the public surface other modules may use.
   - `tests/golden/`: the tests that prove the active requirements.
4. Read every decision record the module's `AGENTS.md` or `SPEC.md` links to, in `docs/adr/`.
5. If the module depends on a lower tier (a tenant on a pack, a pack on Core), read that module's `AGENTS.md` and `contracts/` too. Do not read its `internal/` code as something you may call.
6. Run `node checks/src/cli.ts spec boundaries` and note any failure that already exists, so you do not mistake it for your own.
7. Write the plan in your reply, five lines or fewer:
   - the request in one sentence: who needs what, and why;
   - the module and tier;
   - the requirements it touches, by ID, or "new";
   - the extension points or contracts involved;
   - what you still do not know.

## Next

`place-change`, before any code.

## Never

- Edit a file during orientation.
- Treat a `proposed` requirement as existing behavior.
- Plan against another module's `internal/` code.
