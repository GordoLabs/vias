# Core agent

**Purpose:** Makes an app reachable from a person's own AI assistant. From an app's OpenAPI contract it gives the app a CLI that is also a local MCP server: one command and one tool per operation, each acting as the signed-in user (ADR-0009). It is a Rust crate, `vias-agent`, so every app gets one binary, whatever its backend language, released for Linux, macOS and Windows (ADR-0010).

**Status:** the CLI, the local MCP server, the generator and the release workflow are built, extracted from the issue tracker's TypeScript stand-in with the same commands, exit codes and messages, except where ADR-0010 lists a deliberate difference. Not built: the remote MCP transport with OAuth (AGENT-R006), recording which surface a request came through (AGENT-R007, the API's part), and the user-skill check (AGENT-R008). Released binaries (AGENT-R011) are proposed until an app's release proves them.

## Layout

| Path                     | What it is                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `src/lib.rs`             | The public surface: `App`, `run`, the `operations!()` and `skills!()` macros                        |
| `src/build.rs`           | `build::embed`, for an app's build script: checks the contract and embeds it and the user skills    |
| `src/main.rs`            | `vias-agent generate <contract>`: the generator as a program, for any language's CI                 |
| `src/internal/`          | The CLI, the MCP server (JSON-RPC over stdio), the session and the generator. Not for other modules |
| `example/`               | `notes`, a small app's CLI: the golden tests' fixture and the crate an app copies                   |
| `install/`               | `install.sh` (Linux, macOS) and `install.ps1` (Windows): download a release and check its checksum  |
| `tests/golden/`          | `node:test` files that run the binaries as programs against a fake app API                          |

The release workflow is `.github/workflows/agent-release.yml`, called from an app's own release workflow. `.github/workflows/agent.yml` runs the golden tests on Linux, macOS and Windows and packages the example with it.

## Give an app its CLI

1. Copy `example/` into the app as `cli/`. In `cli/Cargo.toml`, name the package after the program and point both `vias-agent` paths at `../.platform/core/agent`.
2. In `cli/build.rs`, point `embed` at the app's contract and `user-skills/`.
3. In `cli/src/main.rs`, set the `App` fields: the program's name, the app's name (its MCP server name and session folder), how a sentence names it, the environment prefix, the default address. Write `cli/instructions.md`: what an assistant must know before its first call, and which decisions are the person's.
4. `cargo build --manifest-path cli/Cargo.toml`, commit `cli/Cargo.lock`, and add the release job (the snippet at the top of `agent-release.yml`).

A person then installs it, signs in and connects their assistant:

```bash
curl -fsSL https://raw.githubusercontent.com/GordoLabs/vias/<tag>/core/agent/install/install.sh | sh -s -- GordoLabs/<app> <program>
<program> login --url https://<app address> --email <email>
<program> skills --install ~/.claude/skills
```

The MCP settings entry is `{"command": "<program>", "args": ["mcp"]}`.

## Commands every app's CLI has

`login`, `logout`, `whoami`, one command per operation, `commands` (every command as JSON), `mcp`, `skills [--install <dir>]`, `help [command]`, `version`. Results are JSON on stdout; a refusal is `{"error": ...}` on stderr. Exit codes: 0 done, 1 the API refused, 2 the command was wrong, 3 nobody is signed in, 4 the app could not be reached. The environment variables are `<PREFIX>_URL`, `<PREFIX>_PASSWORD` (for a script) and `<PREFIX>_SESSION_FILE`.

## Run it

```bash
cargo build --manifest-path core/agent/Cargo.toml --workspace --features build
cargo clippy --manifest-path core/agent/Cargo.toml --workspace --features build -- -D warnings
cargo fmt --manifest-path core/agent/Cargo.toml --all
pnpm test:agent     # builds the binaries, then the golden tests; writes .reports/junit/agent.xml
```

## Rules

- Requirements live in `SPEC.md`; every active one needs a passing test tagged `[AGENT-Rnnn]`. The tests run the binary as a program, so they stay in `node:test`, which writes the JUnit report the proof rule reads.
- Code other modules must not use goes under `src/internal/`.
- Tools and commands are generated from the contract. Nothing here, and nothing in an app, writes one by hand.
- The surfaces call the app's HTTP API and never its database. No business rule lives here.
- An agent acts with the person's own session. No service account, no agent role, and no code path that hands an agent a password.
- Nothing here calls a model. A tool is deterministic.
- The shipped binary runs with nothing installed on Linux, macOS and Windows: rustls for TLS, no system library beyond the C runtime, no YAML parser.
- The commands, exit codes and messages are public: assistants and skills rely on them. Change them only with a requirement.
- See the root `AGENTS.md` for the tier rules and the checks.

## Extension points

| Point                 | What an app sets                                                                    |
| --------------------- | ----------------------------------------------------------------------------------- |
| `App`                 | The program's name, the app's name, its title, environment prefix and default address |
| `instructions`        | What an assistant is told once, when it connects over MCP                           |
| `x-agent: false`      | In the contract: leaves an operation out of the CLI and the MCP server               |

## Decisions

ADR-0009: every app is AI-native. ADR-0010: every CLI is Rust, one binary per app, released for Linux, macOS and Windows. ADR-0006: what `core/auth` does and does not do, which is why the remote transport waits.

## Do not touch

`Cargo.lock`, except through cargo. The golden tests' fake API (`tests/helpers.ts`) mirrors `core/auth`'s sign-in routes: change it only when they change.
