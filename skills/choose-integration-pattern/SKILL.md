---
name: choose-integration-pattern
description: Decide how two parts of the system connect (a direct call, an outbox event or a background job) and record the choice. Use before writing any code that makes one module, service or external system act on another, and whenever a request says "when X happens, do Y".
metadata:
  tiers: core, pack, tenant
  priority: P0
---

# Choose an integration pattern

There are three patterns in v0 and no others. This skill decides and records. It changes no code.

## Steps

1. Run `place-change` if the two sides have not been placed. You need each side's tier and module.
2. Restate the connection as one sentence: what happens on side A, what side B must then do, and who waits for it.
3. Answer these in order and stop at the first yes:

   | Question                                                                                        | Pattern                                | Build it with                          |
   | ----------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------- |
   | Is it several steps, or does it wait for a person, a date or another system, or must it finish? | **Background jobs** on a status column | `add-workflow`                         |
   | Must it retry until it works, run later, or run on a schedule?                                  | **Background job**                     | the language's job library             |
   | Does it touch an external system that can be down or slow?                                      | **Background job**                     | the language's job library             |
   | Is A announcing a fact ("something happened") without needing to know who reacts, or how many?  | **Outbox event**                       | `add-event`                            |
   | Does A need B's answer to finish its own request, and does B answer in milliseconds?            | **Direct call**                        | B's public surface in its `contracts/` |

   If no row is a yes, the request is not understood yet. Go back to step 2 or ask a person.
4. Check the choice against the tier rules. A direct call is an import, so it may only point from a higher tier to a lower one, and never into `internal/`. When a lower tier must cause something in a higher tier, the lower tier publishes an event or exposes a named hook; it never calls up.
5. Check the two common mistakes:
   - A direct call to something that can fail on its own (a vendor, another service) inside a request that must succeed. Make it a job.
   - An event used as a command, where the publisher depends on one consumer having acted. Make it a direct call or a job.
6. Name the tool. The job library is fixed per language: graphile-worker (TypeScript), Procrastinate (Python), db-scheduler (Java), River (Go). Events go through the transactional outbox table in Postgres. Core's job kit and outbox are not built yet, so say in the record whether the build will need a stand-in (`place-change`, step 6).
7. Record the decision in the change file's description (`write-spec` writes the file): the two sides, the pattern, and the row of the table that decided it, in one sentence.
8. If the answer you want is none of the three (a message broker, a workflow engine, a webhook between our own modules, a second database), stop. That departs from the design, so it needs a person's agreement and a record from `write-adr` before any code.

## Next

`add-event` for an outbox event, `add-workflow` for a multi-step process, otherwise `write-spec` and the build.

## Never

- Add a message broker or a workflow engine. Neither is in v0.
- Publish an event and then read the consumer's result in the same request.
- Call an external system synchronously from a database transaction.
- Pick a pattern because it is already used nearby. Answer the questions.
