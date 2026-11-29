---
name: choose-language
description: Pick the backend language for a system (TypeScript, Python, Java or Go) from its workload, start the service from that language's template, and record the choice and the reason in a decision record. Use when starting a new system, right after create-tenant, or when someone proposes splitting a service out of an existing one.
metadata:
  tiers: tenant
  priority: P0
---

# Choose a language

The default is one modular monolith per system, in one language. This skill picks that language once, or decides whether a second service is justified.

## Steps

1. Read the "Decisions" section of the tenant's `AGENTS.md` (`orient` if you have not). If a record already names the language and nobody is asking for a separate service, use that language and stop.
2. Decide the shape before the language:
   - **New system:** one modular monolith. Go to step 3.
   - **New capability in an existing system:** it is a module inside the existing monolith, in its language. Stop here and run `place-change`.
   - **Separate service:** allowed only for a stated reason, and the reasons are a different language, scale or isolation. Write the reason as one sentence with a fact in it ("the pricing model needs a Python library with no equivalent", not "it feels cleaner"). No such sentence, no split.
3. Write the workload as facts: what the service mostly does (request and response, data crunching, long-running jobs, integrations), any library it cannot do without, who will run it and where, and any budget in the tenant's `SPEC.md`.
4. Choose one of the four. The design does not rank them, so choose by which runtime and standard tools fit the facts from step 3:

   | Language   | Runtime       | HTTP           | Database access | Jobs            | Tests   |
   | ---------- | ------------- | -------------- | --------------- | --------------- | ------- |
   | TypeScript | Node LTS      | Hono           | Drizzle         | graphile-worker | Vitest  |
   | Python     | CPython       | FastAPI        | SQLAlchemy 2    | Procrastinate   | pytest  |
   | Java       | JVM, LTS      | Spring Boot    | jOOQ            | db-scheduler    | JUnit 5 |
   | Go         | Native binary | net/http + chi | sqlc + pgx      | River           | go test |

   The UI is TypeScript whatever you pick. If two fit equally, pick either and say in the record that it was a tie. A language outside the four is a question for a person, not a choice this skill makes.
5. Start the service from `templates/<language>/`. No template is built yet (`templates/README.md`), so until one is, do it by hand: create the smallest service that starts inside `tenants/<name>/`, using only the tools in that language's row, and note in the record that it was not generated. Then:
   - code other modules must not import goes under `internal/`;
   - schema changes are plain SQL files in the system's own `migrations/` directory, run by dbmate. A single-language system may use its language's own migration tool only with its own decision record;
   - the test command writes JUnit XML into `.reports/junit/`, and the tenant's `AGENTS.md` says how to run it. The root `pnpm test` runs only `checks/tests` today;
   - a Core kit for the language does not exist yet. Anything standing in for one follows the stand-in rule in `place-change`.
6. Record the decision:

   ```bash
   node skills/write-adr/scripts/new-adr.ts "The acme-wood service is written in Go"
   ```

   Fill it in with `write-adr`. Context holds the workload facts; Alternatives names each of the other three and why not; a separate service also states its reason from step 2 and the contract the two services meet at.
7. Link the record under "Decisions" in the tenant's `AGENTS.md`, and add how to run and test the service (`update-context`).
8. If the choice came with behavior, that behavior needs a requirement (`write-spec`) and a golden test tagged `[ID]`. Either way write the change file with `skills/write-spec/scripts/new-change.ts`; `--impact none` when no requirement changed.
9. Finish with `run-checks`.

## Never

- Split out a service without a stated reason in a decision record.
- Mix two backend languages inside one monolith.
- Swap a tool in the language's row for another without its own decision record.
- Choose from habit. The record names a workload fact, or the choice is not made.
- Let services share code or tables directly. They meet at a contract in `contracts/`.
