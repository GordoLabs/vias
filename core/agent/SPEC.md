---
module: agent
prefix: AGENT
---

# Core agent spec

What Core must give every app so that a person can use it from their own AI assistant. The CLI and the local MCP server are one Rust binary per app (ADR-0010), and the golden tests run it as a program against a fake app API. The remote transport, the audit label, the user-skill check and the released binaries are `proposed`.

## Surfaces from the contract

### AGENT-R001: An app's contract becomes its MCP tools and its commands

**Persona:** APP-BUILDER
**Outcome:** An app builder adds an operation to the contract once, and it reaches the screen's client, a person's assistant and the terminal together.
**Kind:** behavior
**Status:** active
**Why:** ADR-0009, ADR-0010

From an app's OpenAPI contract the kit produces one MCP tool and one CLI command per operation, named after the operation, with its arguments as JSON Schema. An operation the contract marks `x-agent: false` is left out. Nothing else is, and no tool or command exists that the contract does not have.

### AGENT-R002: An operation an agent may use has a description

**Persona:** APP-BUILDER
**Outcome:** An app builder finds out when they add an operation, not from a confused assistant, that it does not say when to use it.
**Kind:** behavior
**Status:** active
**Why:** ADR-0009

Generating from a contract in which an operation an agent may use has no `operationId` or no `description` fails and names the operation.

### AGENT-R003: A tool and a command return what the API returns

**Persona:** APP-USER
**Outcome:** An app user gets the same answer from their assistant as from the screen.
**Kind:** behavior
**Status:** active
**Why:** ADR-0009

A tool or a command makes one request to the app's HTTP API and returns its body unchanged. When the API refuses, the tool's result is marked as an error and the command exits with a non-zero code, and both carry the API's code, message and field.

## Acting as a person

### AGENT-R004: An agent acts as the signed-in user and as nobody else

**Persona:** APP-USER
**Outcome:** An app user knows that what their assistant does is done as them, with their permissions and under their name.
**Kind:** behavior
**Status:** active
**Why:** ADR-0009

Every tool call and command carries the session of the user who signed in, and no other credential exists for an agent to use. With no session, or one that has ended, every tool and command is refused as unauthenticated, says how to sign in, and changes nothing.

### AGENT-R005: The person signs in; the agent never holds the password

**Persona:** APP-USER
**Outcome:** An app user can let an assistant act for them without giving it their password, and can take that back.
**Kind:** behavior
**Status:** active
**Why:** ADR-0009

Signing in from the CLI takes the password from a terminal prompt or the environment, never as an argument, and is refused when there is nobody to ask. The session is saved in a file only that user can read (mode 0600 on Linux and macOS, the user's own `%APPDATA%` on Windows), and the password is not saved. Signing out ends the session at the app and removes the file.

### AGENT-R006: An assistant on the internet connects with the person's consent

**Persona:** APP-USER
**Outcome:** An app user can use the app from an assistant that runs in the cloud, such as ChatGPT, and can see and withdraw what they allowed.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0009, ADR-0006

The app serves its tools over MCP's HTTP transport. A client gets access through OAuth with the authenticator the app is configured with, the user approves it by name, and a token is refused once the user withdraws it.

### AGENT-R007: What an assistant did can be told from what the person did

**Persona:** REVIEWER
**Outcome:** A reviewer reading the audit trail can see which changes a person made by hand and which an assistant made for them.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0009

A request made through a tool or a command is recorded with the surface it came through and the client's name, alongside the user it was made as. The CLI already labels each request with `x-vias-surface` (`cli` or `mcp`) and `x-vias-client` (the MCP client's name); recording them is the API's part and is not built.

## Skills for users

### AGENT-R008: Every persona of an app has a skill that names only real tools

**Persona:** APP-BUILDER
**Outcome:** An app builder cannot ship a skill that sends an assistant to a tool that does not exist, or leave a kind of user with none.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0009

An app whose `personas/` holds a persona that no skill under `user-skills/` names is an error. So is a skill that names a tool the contract does not produce.

## Languages

### AGENT-R009: An app's CLI is one binary, whatever its backend language

**Persona:** APP-BUILDER
**Outcome:** An app builder can choose the app's language without changing what an assistant sees or what a person installs.
**Kind:** behavior
**Status:** active
**Why:** ADR-0009, ADR-0010

An app's CLI and local MCP server are built from its contract and its user skills alone, by the one Rust kit, and offer exactly the operations the generator lists from that contract: the same names, descriptions and argument schemas.

## Distribution

### AGENT-R010: An app's user skills ship inside its CLI

**Persona:** APP-USER
**Outcome:** An app user who installed the CLI can give their assistant the app's skills without cloning the app's repository.
**Kind:** behavior
**Status:** active
**Why:** ADR-0009, ADR-0010

The CLI carries every file under the app's `user-skills/` from the build. `skills` lists them by name and description, and `skills --install <directory>` writes each skill's folder into that directory and nowhere else.

### AGENT-R011: An app's CLI is released for Linux, macOS and Windows

**Persona:** APP-USER
**Outcome:** An app user can install the app's CLI on Linux, macOS or Windows, with no language runtime, and know the download is the one the app released.
**Kind:** behavior
**Status:** proposed
**Why:** ADR-0010

Releasing an app builds its CLI for Linux (x86-64 and ARM64), macOS (Apple silicon and Intel) and Windows (x86-64), each a single program that starts with nothing else installed, and attaches the archives and their SHA-256 checksums to the release. The install scripts refuse an archive whose checksum does not match.
