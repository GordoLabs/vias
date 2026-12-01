---
name: orient
description: Read the repository map, the tier layout and the target module's personas, spec, rules and contracts, then write a short plan. Use at the start of any task in a module you have not read this session, before place-change or any edit.
metadata:
  tiers: core, pack, app, tool
  priority: P0
---

# Orient

Read before you write. This skill changes no files.

## Steps

1. Read the root `AGENTS.md`, and say which kind of repository you are in:
   - **the platform**: `core/`, `packs/`, `checks/` and `skills/` are real directories. Read the layout table and the five rules;
   - **an app**: a `SPEC.md` at the root and a `platform.json`. The repository is one module of tier `app`, and the platform is the pinned checkout in `.platform/` (run `sh scripts/sync-platform.sh` if it is missing). Read `.platform/AGENTS.md` for the rules;
   - **an organization's fork of an app**: an app with a `.customizations/` directory. Read the records there too: each says what the organization changed in an upstream file and why.
2. Name the module the request is about. In an app's repository it is the app itself, or a platform module the app only reads. In the platform, a module is a directory under `core/` or `packs/`, or one of `checks/`, `mcp/`, `builder/`; if you cannot tell which, list the candidates with `ls core packs` and read each candidate's `AGENTS.md` purpose line. If the request needs a change in a repository other than the one you are in, say so in the plan and stop there.
3. In that module, read in this order:
   - `AGENTS.md`: purpose, rules, extension points, do-not-touch.
   - `SPEC.md`: what it must do. Note which requirements are `active` (proven by tests) and which are `proposed`.
   - `personas/` (packs and apps), plus the platform's root `personas/` for Core personas (`.platform/personas/` from an app).
   - `contracts/`: the public surface other modules may use.
   - `tests/golden/`: the tests that prove the active requirements.
4. Read every decision record the module's `AGENTS.md` or `SPEC.md` links to, in `docs/adr/` (in an app, its own records) or `.platform/docs/adr/` (the platform's, read from an app).
5. If the module depends on a lower tier (an app on a pack, a pack on Core), read that module's `AGENTS.md` and `contracts/` too, under `.platform/` when you are in an app. Do not read its `internal/` code as something you may call.
6. Run `sh checks/bin/vias check spec boundaries` and note any failure that already exists, so you do not mistake it for your own.
7. Write the plan in your reply, five lines or fewer:
   - the request in one sentence: who needs what, and why;
   - the repository, the module and the tier;
   - the requirements it touches, by ID, or "new";
   - the extension points or contracts involved;
   - what you still do not know.

## Next

`place-change`, before any code.

## Never

- Edit a file during orientation.
- Treat a `proposed` requirement as existing behavior.
- Plan against another module's `internal/` code.
- Plan an edit under `.platform/`. A platform change is made in the platform repository and reaches an app as a new tag.
