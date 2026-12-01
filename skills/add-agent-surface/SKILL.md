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
5. Generate the list of operations, the tools and the commands. `core/agent` is specified and not built, so there is no shared generator yet. Until there is, the app keeps a stand-in, lists it in its `AGENTS.md` under "Stand-ins" and records it with `write-adr`. Copy the issue tracker's (`scripts/generate-operations.ts` and `src/agent/` in `GordoLabs/issue-tracker`): a script that writes `contracts/operations.gen.ts` from the contract, and an MCP server and a CLI that are both built from that list and hold no operation of their own.
6. Keep the surface thin. A tool or a command is one request to the app's HTTP API as the signed-in user. It never opens a database connection, never repeats a validation, and never calls a model.
7. Write the requirements with `write-spec`, for the app's own personas, and prove each with a golden test that drives a real MCP client and runs the CLI as a program:
   - every operation of the contract is one tool and one command, and the generated list is not stale;
   - a tool and a command return what the API returns;
   - a call acts as the person who signed in, and with no session every tool and command is refused and changes nothing;
   - a refusal carries the API's code, message and field unchanged;
   - sign-in keeps the session in a file only the user can read and never keeps the password.
8. Write down how a person connects: the sign-in command and the MCP settings entry, in the app's `AGENTS.md` and `README.md`.
9. Run `write-user-skill` for each persona that has none.
10. Run `update-context`, then `run-checks`.

## Next

`write-user-skill`. `add-performance-budget` if a tool does more than one API request.

## Never

- Write a tool or a command by hand, or edit a generated one. Change the contract and regenerate.
- Give an agent its own credential, a service account or a wider role. It acts with the person's session.
- Put a password in an argument, a tool input, a file or a log, or build a path by which an agent could be handed one.
- Let the surface reach the database, or enforce a rule only in a tool's description.
- Ship an operation an agent may use with no description.
