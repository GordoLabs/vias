---
name: add-agent-surface
description: Make an app's operations usable from a person's own AI assistant, as MCP tools and CLI commands generated from the app's OpenAPI contract, each acting as the signed-in user. Use when an app has no MCP server or CLI yet, when a new operation must reach assistants, and when an assistant misuses or cannot find a tool.
metadata:
  tiers: app, pack
  priority: P0
---

# Add the agent surface

Every app is reached three ways: its screen, an MCP server and a CLI (ADR-0009). The last two are generated from the contract. You write descriptions, never tools.

## Steps

1. Run `place-change`. The surface belongs to the module that owns the contract.
2. Check the operation exists in the module's OpenAPI document under `contracts/`. If it does not, this is a data change first: `add-entity` or `add-field`. Never add a tool for something the API cannot do.
3. For each operation an assistant may use, write its `description` in the contract, for a reader who has never seen the app:
   - when to call it, in terms of what the person asked for;
   - what comes back, and what a `null` or an empty list means;
   - what is refused and what to do then ("an issue with no assignee cannot move to in_progress: assign it first");
   - which other operation supplies an argument ("the assignee is a user id from listUsers; never guess one");
   - any decision that is the person's and not the assistant's to make.

   Describe each argument the same way. Treat the `operationId` as public: a tool, a command and the skills are named after it.
4. Mark an operation `x-agent: false` only when no person would ever ask for it, such as a liveness probe. Say why in a comment beside it.
5. Check the contract with the generator: `cargo run --manifest-path .platform/core/agent/Cargo.toml --features build -- generate contracts/openapi.yaml` (in the platform, `core/agent/Cargo.toml`). It prints the operations an agent may use, or fails naming the one with no `operationId` or `description`.
6. Give the app its CLI, once: a Rust crate in `cli/` on `core/agent`, whatever the backend's language (ADR-0010). Follow "Give an app its CLI" in `.platform/core/agent/AGENTS.md`: copy its `example/`, point it at the app's contract and `user-skills/`, name the program, and write `cli/instructions.md` (what an assistant must know before its first call, and which decisions are the person's). The CLI serves the same tools over MCP with `<program> mcp`. If the app already has one, rebuild it: the build script reads the contract again, so a new operation needs no other edit.
7. Release it for Linux, macOS and Windows: add the release job from the top of `.platform/.github/workflows/agent-release.yml` to the app's release workflow, and commit `cli/Cargo.lock`. A person installs it with `core/agent/install/install.sh` or `install.ps1`.
8. Keep the surface thin. A tool or a command is one request to the app's HTTP API as the signed-in user. It never opens a database connection, never repeats a validation, and never calls a model.
9. Write the requirements with `write-spec`, for the app's own personas, and prove each with a golden test that drives a real MCP client and runs the CLI as a program:
   `core/agent` proves the kit itself (AGENT-R001 to R005, R009, R010). The app's own tests prove its contract and its API through the built binary:
   - every operation of the contract is one tool and one command;
   - a tool and a command return what the API returns;
   - a call acts as the person who signed in, and with no session every tool and command is refused and changes nothing;
   - a refusal carries the API's code, message and field unchanged;
   - sign-in keeps the session in a file only the user can read and never keeps the password.
10. Write down how a person connects, in the app's `AGENTS.md` and `README.md`: the install command, `<program> login`, `<program> skills --install <folder>`, and the MCP settings entry `{"command": "<program>", "args": ["mcp"]}`.
11. Run `write-user-skill` for each persona that has none.
12. Run `update-context`, then `run-checks`.

## Next

`write-user-skill`. `add-performance-budget` if a tool does more than one API request.

## Never

- Write a tool or a command by hand, or edit a generated one. Change the contract and rebuild.
- Write an app's CLI in another language, or ship one that needs a runtime installed.
- Give an agent its own credential, a service account or a wider role. It acts with the person's session.
- Put a password in an argument, a tool input, a file or a log, or build a path by which an agent could be handed one.
- Let the surface reach the database, or enforce a rule only in a tool's description.
- Ship an operation an agent may use with no description.
