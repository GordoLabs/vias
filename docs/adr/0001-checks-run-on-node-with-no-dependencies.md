# ADR-0001: The check CLI runs on Node with no installed dependencies

**Status:** accepted (2026-11-28)

## Context

The checks are the safety net for every other piece of work, in four languages, so they have to run on a fresh clone, in a pre-commit hook and in CI before anything else is installed. Core v0 Stack names Vitest as the TypeScript test runner.

## Decision

The check CLI is TypeScript that Node runs directly (type stripping, Node 24.2 or later), using only the Node standard library. Its own tests use `node:test`, whose built-in JUnit reporter writes the report the proof rules read. TypeScript and Biome are development dependencies used for type-checking and formatting; running the checks needs neither.

## Consequences

- `node checks/src/cli.ts` works with nothing installed.
- The CLI's tests do not use Vitest. This exception covers `checks/` only; the TypeScript service template still uses Vitest.
- Source must stay within erasable TypeScript syntax (no enums, no parameter properties), which `erasableSyntaxOnly` enforces.
- Front matter and JUnit XML are read by small parsers in `checks/src`, limited to the subset the repo uses.
