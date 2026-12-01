# MCP server

**Purpose:** Lets agents query contracts, decision records and the component catalog, and run checks.

**Status:** a stdio server with nine tools is built, and every requirement in `SPEC.md` is active. It answers for specs and requirements, decision records, personas and skills, and runs the check CLI. Not built: the component catalog, contracts search, and a remote (HTTP) transport.

It serves a person or an agent building on the platform (`APP-BUILDER`, `CONTRIBUTOR`, `REVIEWER`), in any harness that speaks the Model Context Protocol. It is not for the users of an app.

## Run it

```bash
pnpm install                              # once: the MCP SDK is the one dependency
node mcp/src/server.ts                    # answers for the current directory
node mcp/src/server.ts --root <repo>      # answers for another repository
```

The server speaks MCP on standard input and output and logs nothing to stdout. It works in this repository and in an app's repository, where it runs from the pinned checkout (`node .platform/mcp/src/server.ts`, after `pnpm install` inside `.platform/`). It reads the files on every call, so an answer is never older than the working tree.

## Register it in an MCP client

Clients that take a JSON server list (Claude Desktop, Claude Code's `.mcp.json`, Gemini CLI's `settings.json` and others) use this entry; use absolute paths.

```json
{
	"mcpServers": {
		"vias-platform": {
			"command": "node",
			"args": ["<path>/mcp/src/server.ts", "--root", "<repo>"]
		}
	}
}
```

In an app's repository `<path>` is `<repo>/.platform`. Codex takes the same command and arguments in `~/.codex/config.toml` under `[mcp_servers.vias-platform]`. Node must be 24.2 or later.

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
- Reuse the check CLI's loaders and parsers (`checks/src/load.ts`, `repo.ts`, `spec.ts`, `frontmatter.ts`). Do not parse a spec, persona or front matter a second way here: the server and the checks must agree on what a file says.
- Every tool except `run_checks` only reads, and is marked `readOnlyHint`. `run_checks` is the only tool that starts a process; it passes the check CLI a command from a fixed list and nothing else from the caller. Keep that list (`CHECK_COMMANDS` in `src/internal/checks.ts`) equal to the CLI's.
- A caller's string is matched against names the repository has; it never becomes part of a path. Files a tool returns are read through `readInside`, which refuses anything that resolves outside the root.
- A tool refuses arguments it does not declare. A new tool gets a description written for an agent (what it returns, when to use it), a plain JSON Schema input, and a requirement with a golden test that calls it through an MCP client.
- Nothing is written to stdout except the protocol. Nothing calls a model or the network.
- Stay within erasable TypeScript syntax. The one runtime dependency is `@modelcontextprotocol/sdk`, pinned to an exact version.
- See the root `AGENTS.md` for the tier rules and the checks.

## Layout

| Path                         | What lives there                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `src/server.ts`              | The entry point and `createServer(root)`, the public surface                     |
| `src/internal/tools.ts`      | The tool definitions: names, descriptions, input schemas, argument checks        |
| `src/internal/repository.ts` | What the read tools return, built on the check CLI's loaders                     |
| `src/internal/checks.ts`     | Runs the check CLI as a child process                                            |
| `tests/golden/`              | Tagged tests, each through the SDK's client: in memory, and spawned over stdio   |
| `tests/helpers.ts`           | Fixture repositories (platform and app layouts) and the client helpers           |

Run the tests with `pnpm test:mcp`.

## Extension points

- **Another transport**: `createServer(root)` returns an SDK `Server` that connects to any MCP transport.
- **Another tool**: add an entry to `TOOLS` in `src/internal/tools.ts`.

## Do not touch

- The tool names and the fields of their results: agents and client configurations depend on them. Add fields; do not rename or remove them without a requirement change.
