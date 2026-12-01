# Core agent

**Purpose:** Makes an app reachable from a person's own AI assistant. From an app's OpenAPI contract it gives the app an MCP server and a CLI, one tool and one command per operation, each acting as the signed-in user (ADR-0009).

**Status:** specified, not built. Every requirement in `SPEC.md` is `proposed`. The issue tracker carries a working stand-in in TypeScript (`scripts/generate-operations.ts` and `src/agent/` in `GordoLabs/issue-tracker`, its requirements ISSUES-R021 to R025); this module should be extracted from it, not written fresh.

## What it will hold

| Part                 | What it does                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------- |
| The generator        | Reads the contract and writes the list of operations an agent may use, with arguments as JSON Schema       |
| The MCP server       | One tool per operation. Local over stdio first; remote over HTTP with OAuth from `core/auth` later         |
| The CLI              | One command per operation, JSON on stdout, fixed exit codes, plus sign-in, sign-out and `mcp`              |
| The session          | The `core/auth` session a person obtained, kept in a file only they can read. Never a password             |
| The user-skill check | Every persona of an app has a skill, and a skill names only tools that exist                               |

## Rules

- Requirements live in `SPEC.md`; every active one needs a passing test tagged `[AGENT-Rnnn]`.
- Code other modules must not import goes under an `internal/` directory.
- Tools and commands are generated from the contract. Nothing here, and nothing in an app, writes one by hand.
- The surfaces call the app's HTTP API and never its database. No business rule lives here.
- An agent acts with the person's own session. No service account, no agent role, and no code path that hands an agent a password.
- Nothing here calls a model. A tool is deterministic.
- See the root `AGENTS.md` for the tier rules and the checks.

## Extension points

None yet.

## Decisions

ADR-0009: every app is AI-native. ADR-0006: what `core/auth` does and does not do, which is why the remote transport waits.

## Do not touch

Nothing yet.
