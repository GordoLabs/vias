---
name: create-app
description: Scaffold a new app as its own repository with its SPEC.md, AGENTS.md, CLAUDE.md, personas, contracts and golden test folders, pinned to a platform release tag and ready for its first requirement. Use when starting a new system, before any persona, requirement or code for it exists.
metadata:
  tiers: app
  priority: P0
---

# Create an app

Each system we build is one app, and each app is its own repository (ADR-0005). It depends on a pinned tag of the platform and on nothing else. This skill makes the empty repository; it builds no behavior.

An organization that wants an existing app does not get a new app. It gets a fork of that app's repository.

## Steps

1. Check the system is new. List the `app` entries in the platform's catalog (`grep -l "kind: app" .platform/catalog/entries/*.md`, or `catalog/entries/` in the platform) and the app repositories in the GitHub organization (`gh repo list GordoLabs`). Read the purpose line of each one's `AGENTS.md`. If one already covers the request, stop: the work is a change in that repository (`place-change` there), or a fork of it for an organization.
2. Choose three things:
   - **Name:** lower-case words joined by hyphens, naming the system (`shop-floor`, `issue-tracker`). It becomes the repository and the module name, so it does not change later.
   - **Prefix:** upper-case letters, digits and hyphens, short, for requirement IDs (`SHOP` gives `SHOP-R001`). It must not be used by a platform module, by another app, or by an ID in `spec/retired-ids.txt`. The script checks the platform only: check the other apps' `SPEC.md` front matter yourself.
   - **Purpose:** one sentence saying what the system is for and who uses it.
3. Scaffold it into a new directory outside any existing repository. Never create the files by hand:

   ```bash
   node skills/create-app/scripts/new-app.ts ../shop-floor SHOP "Shop floor tracker: job status at each station."
   ```

   The script writes:
   - the module files: `SPEC.md` (front matter `module` and `prefix`, no requirements), `AGENTS.md` (Purpose, Status, The platform, Rules, Extension points, Do not touch, Stand-ins, Decisions), `CLAUDE.md` pointing at it, and empty `personas/`, `contracts/`, `user-skills/`, `tests/golden/` and `.changes/`;
   - the platform pin: `platform.json` naming the platform repository and the latest release tag of the checkout the script ran from, `scripts/sync-platform.sh`, and a `.gitignore` that keeps `.platform/` out;
   - three links into `.platform/`: `checks`, `skills` and `.claude/skills`;
   - `docs/adr/README.md`, the index for the app's own decision records.

   It refuses a directory that is not empty, a directory inside the platform, an invalid name, and a prefix that is invalid or taken.
4. Make it a repository and bring the platform in:

   ```bash
   cd ../shop-floor && git init && sh scripts/sync-platform.sh
   ```

   Then pin the checks to the same tag, so the app's hook and CI run the released `vias` and nothing else (ADR-0001): `sh .platform/checks/bin/pin-vias <tag>`, with the tag from `platform.json`. It writes `vias.lock` at the root with the release's checksums; commit it. If that release has no `vias` builds yet, skip this: `checks/bin/vias` falls back to building with cargo.

5. Confirm the app is seen and clean, from its root: `sh checks/bin/vias check spec boundaries` passes, and `node skills/write-spec/scripts/next-id.ts .` prints `<PREFIX>-R001`.
6. Leave out what is not built. There is no template for the language tooling, the CI workflow, the theme or the deploy profile yet, so the script writes none and you do not invent a format. They arrive with their own skills:
   - service code, package manifest and CI, from a language template: `choose-language` (run it next). Until the templates exist, `GordoLabs/issue-tracker` is the worked example to read, not to copy wholesale;
   - theme tokens: `theme-app`;
   - deploy profile: `deploy`;
   - the app's CLI and MCP server, a Rust crate in `cli/` on `core/agent` released for Linux, macOS and Windows: `add-agent-surface`, once the contract has its first operation.
7. If the app builds on a pack, say which in the Purpose line of its `AGENTS.md`. There is no dependency manifest beyond the platform tag yet, so this line is the only record.
8. Write the change file, in the new repository. An app with no requirements has no spec impact:

   ```bash
   node skills/write-spec/scripts/new-change.ts create-shop-floor --impact none \
     --description "App tier, new app shop-floor. Scaffolds the repository; no behavior yet."
   ```

9. Finish with `run-checks`, then commit. Creating the repository on GitHub and pushing is the person's call: ask before doing either.
10. Once the repository exists on GitHub, add the app to the platform's catalog with `add-to-catalog`. It is a separate change in the platform repository, not an edit under `.platform/`. An app missing from the catalog is one organizations and agents cannot find.

## Next

`choose-language` for the service, then `write-persona` for the app's users and `write-spec` for its first requirements. Each requirement starts `proposed` and gets a golden test tagged `[ID]` when built; `update-context` removes "placeholder" from the Status line once anything is.

## Never

- Create an app inside the platform repository or inside another app's repository.
- Copy another app's repository to start a new one, or import from another app.
- Reuse a prefix, or pick one a retired ID used.
- Hand-write config, theme or deploy files in a format no skill or template defines.
- Add a requirement as `active` in the scaffolding change. Nothing is built yet.
- Commit `.platform/`. It is a checkout of the pinned tag, not part of the app.
- Leave a published app out of the catalog.
