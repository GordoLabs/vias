# ADR-0001: The platform's own CLI is one Rust binary, `vias`, which a fresh clone, the git hook and CI build from source or download pinned by checksum

**Status:** accepted (2026-11-30). Replaces "The check CLI runs on Node with no installed dependencies" (2026-11-28).

## Context

The checks are the safety net for every other piece of work, in four languages, so they have to run on a fresh clone, in a pre-commit hook and in CI before anything else is installed. The first version of this record met that by writing the check CLI in TypeScript that Node runs directly, with no dependencies. The builder's MCP server (`mcp/`) followed it onto Node, with the MCP SDK as its one dependency.

ADR-0010 then made every CLI we ship a Rust binary, released for Linux, macOS and Windows, and planned for the check CLI and `mcp/` to follow as one binary once this question was answered: how do the hook and CI get a Rust binary when the promise was "nothing but Node"? Neither a person nor CI should have to trust a download they cannot check, and an app's repository should not need a Rust toolchain just to run its checks.

Two facts shape the answer. A release's checksums cannot be committed inside that release's own source tree, because they exist only after it is built. And in this repository the checks must test the code under review, so a released binary is the wrong one here anyway.

## Decision

- **One binary, `vias`.** `vias check <command...>` is the check CLI, with the same commands, options, output, exit codes and messages as before. `vias mcp [--root <dir>]` is the builder's MCP server over stdio, with the same nine tools. `run_checks` runs the checks in the same process with the same code, and offers exactly the commands `vias check` lists, from one list. The crate is `checks/Cargo.toml`; the server's code stays in `mcp/src`, the module that owns it, and is compiled into the same binary. Its dependencies are `regex` and `serde_json`; `Cargo.lock` is committed and every build is `--locked`. It needs Rust 1.87 or later.
- **How a repository gets the binary: `checks/bin/vias`,** a POSIX shell script that runs on Linux, macOS and Windows (Git Bash, which Git for Windows installs and runs hooks with). It takes the first of:
  1. `VIAS_BIN`, a binary the caller names.
  2. **A pinned release,** when the repository has `vias.lock` at its root. The lock names a platform tag and the SHA-256 of every build of `vias` in that tag's release. The script downloads the build for this machine from the release once, runs it only if its checksum matches the lock, and keeps it in a cache (`~/.cache/vias/<sha256>/`). A mismatch runs nothing.
  3. **Built from source** with cargo, from the checkout the script is in.
- **This repository builds from source.** It has no `vias.lock`. The pre-commit hook runs `sh checks/bin/vias check spec boundaries`, which builds the debug binary the first time and reuses it after. CI installs Rust (it already does, for `core/agent`) and runs the same script. Building the platform's code from the platform's own checkout is what the checks must test.
- **An app pins a release.** The app commits `vias.lock` next to its `.platform/` pin, written by `sh .platform/checks/bin/pin-vias <tag>` with the same tag. That script reads the release's `SHA256SUMS` once, when a person pins; the lock is reviewed in the pull request like any other pin; and from then on every run checks the download against the committed hash, not against the release. `create-app` writes the lock and `upgrade-core` rewrites it with the new tag. The app's hook and CI run `sh .platform/checks/bin/vias check …` and need curl and tar, not Node and not Rust. An app with no lock falls back to cargo.
- **Released like every other CLI.** On a `v*` tag, `.github/workflows/vias-release.yml` calls `agent-release.yml` (ADR-0010) for `checks/Cargo.toml`, attaching `vias-<tag>-<target>` archives for Linux (static musl, x86-64 and ARM64), macOS (Apple silicon and Intel) and Windows (x86-64) and their `SHA256SUMS` to the release.
- **The tests still run the program.** The golden tests stay `node:test` files, so the proof rule reads their JUnit reports like every other test. They build the binary (or take `VIAS_BIN`) and run it as a program: `vias check … --format json` for the check rules, and a real MCP client that starts `vias mcp` over stdio for the server. CI runs them on Linux, macOS and Windows. The parsers' own unit tests are Rust tests, run by `cargo test`.
- **Skill scripts keep a TypeScript library.** `skills/*/scripts` and `catalog/src` stay TypeScript (ADR-0010) and read specs, personas, front matter and customization records through `checks/lib`, the small TypeScript library that used to be the check CLI's parsers. It is no longer the checks; `vias` is.

## Alternatives

- **Keep the check CLI on Node.** No toolchain question, but two languages for the platform's own CLIs, and `mcp/` keeps its own copy of what the CLI can run, which already drifted (`catalog` was missing from `run_checks`).
- **Verify against the release's own `SHA256SUMS`, as `core/agent`'s `install.sh` does.** Protects against a damaged download but not a replaced release. Committing the hash in the app moves the trust to the pull request that pinned it.
- **Commit the binaries.** Five builds per release in every app's history, and the same trust question.
- **Always build from source.** Every app's hook and CI would need Rust.
- **npm or a package manager.** Brings back a runtime or an account per channel; a release with pinned checksums comes first.

## Consequences

- A contributor to this repository needs cargo (Rust 1.87 or later) to run the checks and the tests; Node is still needed for `pnpm test` and the skill scripts. `vias check` itself needs neither Node nor anything installed once built.
- A platform tag's checks are only downloadable after its release workflow has run, so an app pins a tag whose release has finished. Until the first release with `vias` exists, an app falls back to cargo.
- The pinned binary is the released one: an app that pins tag `vX` runs exactly the checks released as `vX`.
- The lock pins checksums, not signatures. A compromised release before the pin is made would be pinned; signing the archives is not done (as for every app's CLI, ADR-0010).
- `checks/lib` and the Rust parsers read the same formats in two languages. The skill scripts use the TypeScript one only to find IDs and records, never to pass or fail a change; the checks are the authority.
- `vias --version` prints the crate's version; the platform tag is what an app pins.
