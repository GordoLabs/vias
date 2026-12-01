# ADR-0010: Every CLI we ship is Rust, one binary per app whatever its backend language, released for Linux, macOS and Windows

**Status:** accepted (2026-11-30)

## Context

ADR-0009 gives every app a CLI that also serves MCP over stdio, and plans one `core/agent` kit per backend language (TypeScript, Python, Java, Go) to produce it. The issue tracker's stand-in is TypeScript: to run `issues`, a person needs Node 24 and the app's source checked out. That is fine for a builder. It is not fine for the people the CLI is for: an app user, their assistant on a laptop, a script in CI. They need a program they can download and run, on Linux, macOS or Windows, with nothing else installed.

Four kits would also mean four copies of the same argument parsing, session file, sign-in, MCP protocol and exit codes, kept identical by a test (AGENT-R009) instead of by construction. None of that code depends on the backend's language: the CLI only reads the contract and calls the HTTP API.

Rust fits the job. It compiles to one static binary for every target we care about, starts in milliseconds (an assistant starts a local MCP server often), needs no runtime on the user's machine, and is the usual choice for CLIs that are installed rather than run from source.

## Decision

- **Every CLI that ships to an app's users is Rust.** `core/agent` is a Rust crate, `vias-agent`. An app's CLI is a small crate in the app's `cli/` directory: a build script that embeds the app's contract and user skills, and a `main` of a few lines naming the program. It depends on `core/agent` by path, from `.platform/core/agent`, so the app's platform pin also pins its CLI kit.
- **One binary per app, whatever its backend language.** The CLI and the local MCP server never touch the backend's code, only its contract and its HTTP API, so there is one kit, not four. AGENT-R009 is restated: the binary offers exactly the generator's list. Per-language kits remain only for what runs inside the service: the remote MCP transport over HTTP, when it is built.
- **The contract is read at build time.** The build script turns the contract into the list of operations, and a contract with an operation an agent may use but no `operationId` or `description` fails the build (AGENT-R002). The shipped binary parses no YAML. The same generator is a program, `vias-agent generate <contract>`, for builders and CI in any language.
- **Released for Linux, macOS and Windows.** A reusable workflow, `.github/workflows/agent-release.yml`, builds the app's CLI for Linux (x86-64 and ARM64, static musl), macOS (Apple silicon and Intel) and Windows (x86-64). It attaches the archives and a `SHA256SUMS` file to the app's GitHub release. `core/agent/install/` has an install script for each family that checks the checksum before installing. The app releases its binary, because the binary embeds the app's contract; the platform releases the kit and the workflow.
- **TLS is rustls, trusting the system's root certificates,** so the Linux build is static, the Windows build needs no OpenSSL, and an app served behind an organization's own certificate authority is reachable once that authority is in the system's store.
- **The session file stays the user's alone on every system.** On Linux and macOS it is created with mode 0600 in a 0700 directory. On Windows it is kept in the user's `%APPDATA%`, which Windows already restricts to that user, SYSTEM and administrators.
- **The golden tests run the binary as a program.** They are `node:test` files that build the example app's CLI, start a fake app API and drive the CLI and a real MCP client against it, so the proof rule reads them like every other test. CI runs them on Linux, macOS and Windows.
- **The platform's own CLIs move later.** The check CLI stays on Node for now (ADR-0001), and so does the builder's MCP server (`mcp/`): today the checks must run in a hook and in CI with nothing but Node installed, and a Rust check CLI needs cargo or a downloaded binary first. They are to become one Rust `vias` binary, released the same way, in a later change that replaces ADR-0001. Skill scripts (`skills/*/scripts/*.ts`) are not CLIs in this sense and stay TypeScript.

## Alternatives

- **One kit per backend language, as ADR-0009 planned.** Each app's CLI would be in its own language. Four copies of the same code, and an app user would need that language's runtime, or a packaging tool per language (pkg, PyInstaller, jlink, go build).
- **Go.** Also builds static binaries for every target, and is one of our backend languages. Rust gives smaller binaries, no garbage collector in a process an assistant starts and stops often, and is the more common choice for new CLIs. Either would work; this is a preference, and the kit is small enough to rewrite if it proves wrong.
- **Node single executable applications.** Keeps TypeScript. Binaries are 80 MB or more, are built per platform, and still carry the Node runtime.
- **Publish the binaries to package managers** (Homebrew, winget, crates.io). Each is its own account and review. GitHub releases with checksums come first; a package manager can be added per app.

## Consequences

- Building an app's CLI needs a Rust toolchain. The golden tests of `core/agent` build its example, so `pnpm test` in the platform needs `cargo` (CI installs it).
- `core/agent` takes Rust dependencies: `ureq` with rustls, `url`, `rpassword` and `serde_json`; and, only in the build script, `serde_norway` to read YAML. Those are MIT or Apache-2.0; what they pull in is permissive too (ISC, BSD-3-Clause, Zlib, Unicode-3.0, and CDLA-Permissive-2.0 for the Mozilla root certificates ureq links in). `Cargo.lock` is committed and the release builds with `--locked`.
- The `boundaries` check reads only JavaScript and TypeScript imports, so it does not see a Rust crate's dependencies. An app's `cli/` crate depends only on `core/agent`; nothing checks that yet.
- The install scripts download over HTTPS from GitHub and verify a checksum from the same release. That protects against a damaged download, not against a compromised release; signing the archives is not done.
- No Windows ARM64 build yet: one can be added to the matrix when it is tested.
- The kit keeps the stand-in's commands, exit codes and messages, and lists the same operations from the issue tracker's contract (checked against its `operations.gen.ts`). It differs on purpose in six places: a flag whose schema is a number, boolean, object or array is sent as that type, not as a string; `skills` reports each skill's folder name, not a path on the builder's machine; a tool's `structuredContent` is left out when the API answers with something other than an object; there is a `version` command; a DELETE operation is marked destructive and idempotent; and on Windows the session is kept under `%APPDATA%`.
- The issue tracker moves from its TypeScript stand-in onto `core/agent` in its own repository, at the platform tag that carries this.
