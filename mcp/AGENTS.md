# MCP server

**Purpose:** Lets agents query contracts, decision records and the component catalog, and run checks.

**Status:** a stdio server with nine tools is built, and every requirement in `SPEC.md` is active. It answers for specs and requirements, decision records, personas and skills, and runs the checks. It is `vias mcp` (ADR-0001). Not built: the component catalog, contracts search, and a remote (HTTP) transport.

It serves a person or an agent building on the platform (`APP-BUILDER`, `CONTRIBUTOR`, `REVIEWER`), in any harness that speaks the Model Context Protocol. It is not for the users of an app.

## Run it

```bash
sh checks/bin/vias mcp                    # answers for the current directory
sh checks/bin/vias mcp --root <repo>      # answers for another repository
```

The server is `vias mcp`, part of the one `vias` binary with the check CLI (ADR-0001). It speaks MCP on standard input and output and logs nothing to stdout. It works in this repository and in an app's repository (`sh .platform/checks/bin/vias mcp`, which runs the release the app pins in `vias.lock`). It reads the files on every call, so an answer is never older than the working tree.

## Register it in an MCP client

Clients that take a JSON server list (Claude Desktop, Claude Code's `.mcp.json`, Gemini CLI's `settings.json` and others) use this entry; use absolute paths.

```json
{
	"mcpServers": {
		"vias-platform": {
			"command": "<vias>",
			"args": ["mcp", "--root", "<repo>"]
		}
	}
}
```

`<vias>` is the binary itself: `checks/target/debug/vias` in this repository after a build, a release downloaded with `core/agent/install/install.sh GordoLabs/vias vias <tag>`, or the cached build `checks/bin/vias` runs. Codex takes the same command and arguments in `~/.codex/config.toml` under `[mcp_servers.vias-platform]`.

## Tools

| Tool              | Input                | Returns                                                                                   |
| ----------------- | -------------------- | ----------------------------------------------------------------------------------------- |
| `list_modules`    | none                 | Every module: name, tier, directory, requirement counts by status                         |
| `get_spec`        | `module`             | One module's requirements: id, title, personas, outcome, kind, status, budget, why, statement |
| `get_requirement` | `id`                 | One requirement by ID, with its module, file and line                                     |
| `list_decisions`  | none                 | Decision records: id, title, status, file                                                 |
| `get_decision`    | `id`                 | One decision record's text, by ID such as `ADR-0005`                                      |
| `list_personas`   | none                 | Personas: id, name, tier, confidence, who, wants                                          |
| `list_skills`     | none                 | Skills: name, description, tiers                                                          |
| `get_skill`       | `name`               | One skill's `SKILL.md` text                                                               |
| `run_checks`      | `commands` (optional) | The check CLI's report: passed, error and warning counts, findings. Default `spec boundaries` |

Every result is JSON, as text content and as `structuredContent`. A refusal is a tool error (`isError: true`) whose message says what was wrong and which tool lists valid values. In an app's repository `list_modules`, `get_spec` and `get_requirement` cover the app and the pinned platform's modules (directories under `.platform/`), and decisions and personas come from both.

## Rules

- Requirements live in `SPEC.md`; every active one needs a passing test tagged `[MCP-Rnnn]`.
- Reuse the check CLI's loaders and parsers (`vias_checks::load`, `repo`, `spec`, `frontmatter`). Do not parse a spec, persona or front matter a second way here: the server and the checks must agree on what a file says.
- Every tool except `run_checks` only reads, and is marked `readOnlyHint`. `run_checks` runs the checks in this process with `vias check`'s code, and takes only commands from the CLI's own list (`COMMANDS` in `checks/src/cli.rs`), so the two cannot drift apart.
- A caller's string is matched against names the repository has; it never becomes part of a path. Files a tool returns are read through `read_inside`, which refuses anything that resolves outside the root.
- A tool refuses arguments it does not declare. A new tool gets a description written for an agent (what it returns, when to use it), a plain JSON Schema input, and a requirement with a golden test that calls it through an MCP client.
- Nothing is written to stdout except the protocol. Nothing calls a model or the network.
- Rust, built into the `vias` binary from `checks/Cargo.toml`, with no dependency of its own. The MCP SDK is a test dependency: the golden tests use its client.
- See the root `AGENTS.md` for the tier rules and the checks.

## Layout

| Path                         | What lives there                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `src/lib.rs`                 | The module the `vias` binary compiles in; `serve_stdio(root)` is its public surface |
| `src/server.rs`              | The stdio transport: JSON-RPC, one message per line, as in `core/agent`          |
| `src/internal/tools.rs`      | The tool definitions: names, descriptions, input schemas, argument checks, `run_checks` |
| `src/internal/repository.rs` | What the read tools return, built on the check CLI's loaders                     |
| `tests/golden/`              | Tagged tests, each through the SDK's client, which starts `vias mcp` over stdio  |
| `tests/helpers.ts`           | Fixture repositories (platform and app layouts) and the client helpers           |

Run the tests with `pnpm test:mcp`; they build the binary with cargo, or run the one `VIAS_BIN` names.

## Extension points

- **Another transport**: a new file beside `src/server.rs` that answers with the same `tools()` and `call_tool`.
- **Another tool**: add an entry to `tools()` in `src/internal/tools.rs`.

## Do not touch

- The tool names and the fields of their results: agents and client configurations depend on them. Add fields; do not rename or remove them without a requirement change.
