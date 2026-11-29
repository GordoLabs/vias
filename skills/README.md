# skills

Agent Skills in the open format: one folder per skill, holding a `SKILL.md`, optional `scripts/` and an `evals/evals.json`. They work in any agent that supports the format. `.claude/skills` is a link to this folder, so Claude Code loads them from a checkout.

## Built

| Skill                                     | Use it                                                         | Script                                                        |
| ----------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| [orient](orient/SKILL.md)                 | At the start of a task in a module you have not read           |                                                               |
| [place-change](place-change/SKILL.md)     | Before writing any code: which tier, module, extension point   |                                                               |
| [write-persona](write-persona/SKILL.md)   | A requirement serves a kind of user not yet described          |                                                               |
| [write-spec](write-spec/SKILL.md)         | New module, or a change to what a module must do               | `next-id.ts` (requirement IDs), `new-change.ts` (change file) |
| [write-adr](write-adr/SKILL.md)           | Any non-obvious decision or departure from the design          | `new-adr.ts` (record and index row)                           |
| [update-context](update-context/SKILL.md) | After a change to a module's behavior, rules or public surface |                                                               |
| [run-checks](run-checks/SKILL.md)         | At the end of every skill, and whenever a check fails          | the check CLI                                                 |

The usual chain is `orient`, `place-change`, `write-spec`, the build, `update-context`, `run-checks`, with `write-persona` and `write-adr` called when needed.

## Conventions

- **One job each.** Bigger tasks chain skills.
- **Scripts over prose.** A mechanical step calls a script, run with `node` from the repository root. Scripts use the Node standard library and the check CLI's parsers only.
- **Every skill ends with `run-checks`**, except `orient` and `place-change`, which change no files.
- **Every skill declares its tiers** in `metadata.tiers`. No check enforces the list yet.
- **Every skill has evals**: example tasks with pass conditions, in `evals/evals.json`. There is no harness to run them yet, so no skill has been evaluated against any agent.

## Not built yet

The other P0 skills each script a generator, template or Core module that does not exist, so they are written alongside it: the data and API skills with `core/data` and the templates, the workflow skills with `core/jobs`, the UI skills with `core/ui-kit`, `deploy` and `add-observability` with the templates, and `add-performance-budget` with the measured-performance check (P6). `place-change` reads extension points from `AGENTS.md` by hand until the check CLI can list them.
