---

module: mcp
prefix: MCP
---

# MCP server spec

The server answers for one repository: this platform repository, or an app's repository with the platform pinned under `.platform/`. It serves a person or an agent building on the platform, not the users of an app.

## Reading what a repository must do

### MCP-R001: Modules, specs and requirements are readable as data

**Persona:** APP-BUILDER, CONTRIBUTOR
**Outcome:** A builder's agent can learn what a module must do without finding and parsing its `SPEC.md` itself.
**Kind:** behavior
**Status:** active

`list_modules` returns every module with its tier, its directory and its count of active and proposed requirements. `get_spec` returns one module's requirements, named by the module's name or directory, and `get_requirement` returns one requirement by its ID. A requirement comes back with its id, title, personas, outcome, kind, status, budget, why and statement, read from the files at the time of the call.

### MCP-R002: Decision records are found and read by ID

**Persona:** APP-BUILDER, CONTRIBUTOR, REVIEWER
**Outcome:** A builder can check whether a choice has already been made before making it again, and a reviewer can read the record a requirement cites.
**Kind:** behavior
**Status:** active

`list_decisions` returns each decision record's ID, title, status and file. `get_decision` returns the full text of the record with a given ID, such as `ADR-0005`.

### MCP-R003: Personas are listed with who they are and what they want

**Persona:** APP-BUILDER, CONTRIBUTOR
**Outcome:** A builder writing a requirement can name a persona that exists and fits.
**Kind:** behavior
**Status:** active

`list_personas` returns each persona's ID, name, owning tier, confidence, and its `Who` and `Wants` lines.

### MCP-R004: Skills are listed and readable

**Persona:** APP-BUILDER, CONTRIBUTOR
**Outcome:** A builder's agent in any harness can pick the skill for a job and follow it, whether or not the harness loads skills itself.
**Kind:** behavior
**Status:** active

`list_skills` returns the name, description and tiers of every skill under `skills/`, read from each `SKILL.md`'s front matter. `get_skill` returns one skill's `SKILL.md` text.

## Running the checks

### MCP-R005: Checks run through the server give the check CLI's answer

**Persona:** CONTRIBUTOR, REVIEWER
**Outcome:** A contributor can trust a check result from their agent harness exactly as they would trust the same command in a terminal or in CI.
**Kind:** behavior
**Status:** active

`run_checks` runs the checks on the repository for the commands given, `spec` and `boundaries` when none are given, with the same code as `vias check`, and returns whether it passed, the error and warning counts, and the same findings `vias check` reports for those commands. It accepts exactly the command names `vias check` lists, `catalog` and `all` among them, and passes nothing else to the checks. It is the only tool not marked read-only, because `changes` and `drift` run git.

## Where and how it runs

### MCP-R006: The server works in an app's repository

**Persona:** APP-BUILDER
**Outcome:** An app builder gets the same tools in their app's repository, answering for the app and for the platform release it pins.
**Kind:** behavior
**Status:** active
**Why:** ADR-0005

In a repository with a `SPEC.md` at its root, the app is a module alongside the modules of the platform checkout under `.platform/`. Decision records and personas come from both the app and that checkout, skills are read through the app's `skills/` link, and `run_checks` checks the app.

### MCP-R007: An unknown name is refused with a way forward

**Persona:** APP-BUILDER, CONTRIBUTOR
**Outcome:** A builder's agent that asks for something that does not exist can correct itself in one step instead of guessing again.
**Kind:** behavior
**Status:** active

A call that names a module, requirement, decision record or skill that does not exist, or that passes an argument the tool does not take, returns a tool error. The message says what was not found and names the tool that lists the valid values. No such call returns a partial or guessed answer.

### MCP-R008: No tool input reads a file outside the repository

**Persona:** APP-BUILDER, CONTRIBUTOR
**Outcome:** A builder can connect the server to an agent knowing the agent cannot use it to read the rest of their machine.
**Kind:** behavior
**Status:** active

A skill name or decision record ID is matched against the entries the repository has and is never used as a path, so a name containing `..`, a path separator or an absolute path is refused. A skill or decision record whose file is a link leading outside the repository is not listed and not returned.

### MCP-R009: Any MCP client can start the server and see what each tool does

**Persona:** APP-BUILDER, CONTRIBUTOR
**Outcome:** A builder can use the platform from whichever agent harness they already work in.
**Kind:** behavior
**Status:** active
**Why:** ADR-0001, ADR-0009

`vias mcp` speaks the Model Context Protocol over standard input and output, for the repository named by `--root` or, without it, the directory it was started in. A mistaken command line is refused with exit code 2 and a message on standard error, never on standard output. Listing its tools returns each tool's name, a description of what it returns and when to use it, and a JSON Schema for its input. Every tool except `run_checks` is marked read-only.
