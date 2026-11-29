# Decision records

One file per decision, named `NNNN-short-title.md`. A requirement links to one with `**Why:** ADR-NNNN`, and the spec check (rule S3) fails if the record does not exist. Records are never renumbered; a decision that is reversed gets a new record that says which one it replaces.

| ID                                                           | Decision                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| [ADR-0001](0001-checks-run-on-node-with-no-dependencies.md)  | The check CLI runs on Node with no installed dependencies                                  |
| [ADR-0002](0002-one-language-neutral-boundary-lint-first.md) | One language-neutral boundary lint first; per-language lints arrive with the templates     |
| [ADR-0003](0003-spec-and-change-file-format-details.md)      | Spec and change file format details that Spec Check Rules left open                        |
| [ADR-0004](0004-issue-tracker-slice-in-typescript.md)        | The issue tracker slice in TypeScript: the stack, the stand-ins for Core, the departures that remain |
| [ADR-0005](0005-apps-and-organizations-are-separate-tiers-and-each.md) | Apps and organizations are separate tiers, and each app owns its migrations |
