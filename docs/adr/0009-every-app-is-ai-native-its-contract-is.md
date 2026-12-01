# ADR-0009: Every app is AI-native: its contract is also an MCP server and a CLI, its users get skills, and an agent acts as the signed-in user

**Status:** accepted (2026-11-30)

## Context

The design so far treated agents as builders: "bring your own agent" is about the coding agent that changes an app, and the skills, the check CLI and the planned MCP server all serve that agent. The people who use an app were given one way in, a screen.

That is no longer how people work. A person with Claude, ChatGPT, Codex or Gemini open expects to say "log this customer problem" or "what should I work on next?" and have it done, in the system of record, as themselves. An app that can only be reached through its screen is rented SaaS's shape again: the person's assistant has to drive a browser, or cannot reach the data at all. A screen still matters for some work (a backlog to scan, a form with many fields, a dashboard), and it is one surface among several.

## Decision

- **Every app is reachable from an agent harness, and that is a requirement of the app, not an add-on.** Three things ship with every app, for its users: an **MCP server**, a **CLI**, and **skills**. They are first-class beside the screen: a capability is not done until an assistant can use it.
- **The contract is the one source.** An app's OpenAPI contract already feeds its validators, types and client. It now also feeds its MCP tools and CLI commands: one tool and one command per operation, named after the `operationId`, with the operation's arguments as JSON Schema. They are generated, never written by hand, so a new operation reaches every surface at once and none can drift from the API. An operation is left out only when the contract marks it `x-agent: false`.
- **An operation's `description` is written for an agent**: when to call it, what comes back, what is refused. It is required for every operation an agent may use. This is the same text a person reads in the API documentation.
- **The surfaces hold no business logic and never touch the database.** A tool or a command is one request to the app's HTTP API. Validation, permissions and row-level security stay where they are, and there is one path to keep correct.
- **An agent acts as the signed-in user, and as nobody else.** A tool call carries that user's session, so the database applies their permissions and every change is theirs. There is no service account for agents and no elevated agent role. The credential is obtained by the person, not the agent: an agent is never asked for, shown or handed a password.
- **A refusal reaches the agent as the API wrote it** (code, message, field), marked as an error, so the agent can correct itself or tell the person exactly what was refused.
- **Skills for users are a different thing from skills for builders.** Builder skills (`skills/`) change a repository. User skills (`user-skills/` in an app) teach a person's assistant one persona's job in that app: the steps, the vocabulary, and the rules the tools cannot enforce, such as "a priority is a person's decision". One per persona at least. They use the open Agent Skills format, so they work in any harness that reads it.
- **Two transports, in this order.** Local first: the CLI serves MCP over stdio (`<app> mcp`) with the session the person signed in with. That needs nothing from us and works today with every harness that starts local servers (Claude Desktop, Claude Code, Codex, Gemini CLI, Cursor). Remote second: the app serves MCP over HTTP, with OAuth from `core/auth`, for assistants that can only reach a server over the internet (ChatGPT, claude.ai on the web). The remote transport is not built.
- **The platform's own tooling follows the same rule for builders.** The check CLI is the builder's CLI, `skills/` are the builder's skills, and `mcp/` is the builder's MCP server: specs, decision records, personas and skills as data, and the checks as a tool.
- **`core/agent` owns the shared part**: the generator, the MCP server and CLI built from its output, the session handling, and later the remote transport. The CLI and the local MCP server are one Rust binary per app, whatever the backend's language (ADR-0010); only the remote transport, which runs inside the service, needs a kit per language. An app that has not moved onto it yet carries its own as a stand-in, as the issue tracker does.
- **The existing boundary holds: running business logic never requires a model call.** AI-native means an assistant can operate the app, not that the app depends on one. Every tool is deterministic.

## Alternatives

- **Leave agents to the screen** (computer use, browser automation). Needs nothing from us, and is slow, brittle and blind to the contract: the assistant guesses at what a button does.
- **An MCP server only.** Covers assistants, and leaves out scripts, CI and coding agents that work in a terminal, for which a command with JSON output is the natural tool. Generating both from one list costs almost nothing.
- **Hand-written tools, shaped for agents.** A person can design a better tool than a generator, fewer and more task-shaped. They would also be a second API to keep true. Task shape goes in the skills instead, which is where the steps and judgement live.
- **A service account or API key per agent.** Simple to issue, and it breaks attribution and permissions at once: the database would see the agent, not the person.
- **Remote MCP first.** It is the only transport every assistant can reach, and it needs an OAuth authorization server in `core/auth`, which the built-in authenticator deliberately does not have (ADR-0006). Local works now.

## Consequences

- An app builder writes operation descriptions for two readers, and treats `operationId` as public: renaming one renames a tool, a command and whatever skills call it.
- An assistant that cannot start a local program cannot use an app until the remote transport and OAuth exist. This is the largest gap this record leaves open. It is likely to arrive with the first provider connector, since a provider such as WorkOS can be the authorization server.
- The API cannot tell a request an assistant made from one the person made by hand: both carry the same session. An audit trail that distinguishes them needs the surface to label its requests, and is specified in `core/agent` and not built.
- A tool's description and a skill can tell an assistant not to decide something for the person. Nothing can prove it obeyed. Rules that must hold are enforced in the API or the database, as before.
- One generated tool per operation suits an app with tens of operations. An app with hundreds will need grouping or search over tools; revisit then.
- `mcp/` is now part of the `vias` binary and takes no runtime dependency of its own (ADR-0001); the MCP SDK (MIT) remains a test dependency, pinned to an exact version.
- Every skill that adds a capability now ends with it reachable by an assistant: `add-entity` and `add-field` cover the description and the generated surfaces, and two skills are added, `add-agent-surface` and `write-user-skill`.
- Core v0 Stack's "Bring your own agent" now has two halves: the agent that builds, and the agent that works.
