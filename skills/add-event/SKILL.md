---
name: add-event
description: Add an outbox event end to end (the event schema, a publisher that writes it in the same transaction as the change it reports, a consumer, and an idempotency test). Use when something happened in one module that other modules react to, after choose-integration-pattern picked an outbox event.
metadata:
  tiers: core, pack, tenant
  priority: P0
---

# Add an event

An event is a fact in the past tense, written to the outbox table in Postgres in the same transaction as the change it reports. There is no message broker in v0.

Core's outbox (table, publish helper, delivery) and the language templates are not built yet. Each step below says what to do by hand until they are.

## Steps

1. Run `choose-integration-pattern` if nobody has confirmed this is an event. Run `place-change` for the publisher and for each consumer. The publisher's module owns the event. A consumer imports the event's contract, so it sits in the publisher's tier or a higher one, never a lower one.
2. Find the language of each module: its `AGENTS.md` and the decision record that chose it. If no language is chosen yet, run `choose-language` first.
3. Write the requirements with `write-spec`, taking IDs from `node skills/write-spec/scripts/next-id.ts <module-dir>`:
   - in the publisher's `SPEC.md`: the event is published when the change happens;
   - in each consumer's `SPEC.md`: what the consumer does, and that the same event delivered twice has no second effect.
4. Write the event schema as one JSON Schema file in the publisher's `contracts/`, named after the event. Name the event in the past tense (`issue-assigned`). The payload carries a unique event ID, the time it happened, and the IDs and values that changed. No secrets, and nothing a consumer could read from the publisher's public surface instead.
5. Generate the payload type from the schema in each language that uses it: Zod (TypeScript), Pydantic through datamodel-code-generator (Python), plain types (Java, Go). The templates that wire the generators are not built, so run the tool by hand, or write the type by hand to match the schema and list it in the module's `AGENTS.md` as hand-written.
6. Look in `migrations/` for the outbox table. If no migration creates it, it does not exist: the outbox belongs to Core's shared schema. Either make that Core change first as its own change, or build a stand-in under the rule in `place-change` step 6: a new plain SQL migration in `migrations/` for the table (see `migrations/README.md`; nothing in the repo runs dbmate yet, so apply it to a development database by hand), the helper code under the tenant's `internal/`, both listed in the tenant's `AGENTS.md`, recorded with `write-adr`.
7. Write the publisher. Insert the outbox row inside the same database transaction as the state change, with the language's database tool: Drizzle (TypeScript), SQLAlchemy 2 with asyncpg (Python), jOOQ (Java), sqlc with pgx (Go). If the transaction rolls back, there is no event.
8. Write the consumer in the consuming module. Delivery from the outbox to consumers is Core's job and is not built; by hand, a background job in the language's job library (graphile-worker, Procrastinate, db-scheduler, River) reads undelivered rows, calls the consumer and marks the row delivered. That job is part of the stand-in from step 6. Delivery is at least once, so the consumer records the event ID in the same transaction as its effect and does nothing when the ID is already recorded.
9. Write the tests in the language's runner (Vitest, pytest, JUnit 5, go test), each with `[ID]` in its title, under `tests/golden/`:
   - publisher: the change and the outbox row commit together, and a rolled-back change leaves no row;
   - consumer, the idempotency test: deliver the same event twice and assert the effect happened once.

   The runner must write JUnit XML into `.reports/junit/`. `pnpm test` runs only the check CLI's own tests today, so run the module's runner yourself before the check CLI. Set each requirement to `active` once its test passes.
10. Run `update-context`: the event is in the publisher's `contracts/` and under "Extension points" in its `AGENTS.md`; each consumer's `AGENTS.md` says which event it reacts to.
11. Finish with `run-checks`.

## Never

- Write the outbox row in a separate transaction, or after the commit.
- Publish a command ("send-email") as an event. An event says what happened, not what to do.
- Let a consumer assume it sees an event once, or in order.
- Import the publisher's `internal/` code from a consumer. The contract is the only shared surface.
- Remove or rename a field of a published event without a decision record. Add fields instead.
