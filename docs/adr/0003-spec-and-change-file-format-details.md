# ADR-0003: Spec and change file format details

**Status:** accepted (2026-11-28)

## Context

Spec Check Rules defines the format by example. Building the parser forced a few choices the design did not make.

## Decision

- **`SPEC.md` starts with front matter that sets `prefix`.** Rule S2 needs to know each module's prefix, and deriving it from the directory name breaks for names like `ui-kit`.
- **Every `###` heading in a `SPEC.md` is a requirement.** Sections use `##`. A mistyped requirement heading then fails rule S1 instead of silently dropping the requirement.
- **Field names are a closed list** (Persona, Outcome, Kind, Budget, Status, Why, Overridable, Overrides), so a typo such as `Personas` fails rule S1.
- **A performance requirement needs no statement.** Its budget is its statement.
- **A budget reads `<metric> under <number> <unit>, <conditions>`**, with `under`, `below`, `at most`, `within`, `over`, `above` or `at least` as the comparator.
- **`spec-impact` may be a list**, such as `[adds, updates]`, because one change often adds a requirement and edits another. `none` and `editorial` stand alone.
- **`ticket` is optional** until there is a tracker to link to.
- **A persona file is named `<ID>.md`.**

## Consequences

These go beyond the written design, so Spec Check Rules should be updated to match or this record replaced.
