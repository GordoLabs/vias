# skills

Agent Skills in the open format: one folder per skill, holding a `SKILL.md`, optional `scripts/` and an `evals/evals.json`. They work in any agent that supports the format. `.claude/skills` is a link to this folder, so Claude Code loads them from a checkout.

They run in two kinds of repository. In the platform (this one) they work on Core, packs and the tooling. In an app's repository, and in an organization's fork of one, `skills/` and `checks/` are links into `.platform/`, the checkout of the platform tag the app pins, so every command a skill names runs from that repository's root unchanged. A skill's `metadata.tiers` says where it applies: `core`, `pack` and `tool` are the platform, `app` is an app's repository, `fork` is an organization's fork.

All 27 P0 skills from Skills v0 are here, plus two for an organization's fork of an app (ADR-0005) and two for agent surfaces (ADR-0009) and one for the catalog (ADR-0008). The usual chain is `orient`, `place-change`, `write-spec`, the build skill, `update-context`, `run-checks`.

## Orientation and placement

| Skill                             | Use it                                                       | Script        |
| --------------------------------- | ------------------------------------------------------------ | ------------- |
| [orient](orient/SKILL.md)             | At the start of a task in a module you have not read         |               |
| [place-change](place-change/SKILL.md) | Before writing any code: which tier, module, extension point |               |
| [run-checks](run-checks/SKILL.md)     | At the end of every skill, and whenever a check fails        | the check CLI |

## Data and API

| Skill                                           | Use it                                | Script             |
| ----------------------------------------------- | ------------------------------------- | ------------------ |
| [add-entity](add-entity/SKILL.md)                   | A new kind of business record         |                    |
| [add-field](add-field/SKILL.md)                     | A new attribute on an existing record |                    |
| [safe-migration](safe-migration/SKILL.md)           | Any schema change on live data        | `new-migration.ts` |
| [add-role-permission](add-role-permission/SKILL.md) | A new role or access rule             |                    |

## Workflows and events

| Skill                                                         | Use it                                                | Script |
| ------------------------------------------------------------- | ----------------------------------------------------- | ------ |
| [choose-integration-pattern](choose-integration-pattern/SKILL.md) | Connecting two parts of the system                    |        |
| [add-event](add-event/SKILL.md)                                   | Something happened that others react to               |        |
| [add-workflow](add-workflow/SKILL.md)                             | A multi-step, waiting or must-finish process          |        |
| [extend-workflow](extend-workflow/SKILL.md)                       | An app needs different behavior in a pack workflow    |        |

## User experience

| Skill                                           | Use it                                                          | Script |
| ----------------------------------------------- | --------------------------------------------------------------- | ------ |
| [add-component](add-component/SKILL.md)             | A new reusable UI piece in Core ui-kit or a pack                |        |
| [compose-screen](compose-screen/SKILL.md)           | A new page or view                                              |        |
| [customize-component](customize-component/SKILL.md) | An app needs a shared component to look or behave differently   |        |
| [theme-app](theme-app/SKILL.md)                     | Branding an app, or an organization's fork of one               |        |

## Extension and lifecycle

| Skill                                           | Use it                                           | Script          |
| ----------------------------------------------- | ------------------------------------------------ | --------------- |
| [create-app](create-app/SKILL.md)                   | Starting a new system, as its own repository     | `new-app.ts`    |
| [choose-language](choose-language/SKILL.md)         | Starting a new system, or splitting out a service |                 |
| [add-extension-point](add-extension-point/SKILL.md) | `place-change` found no suitable hook or slot    |                 |
| [upgrade-core](upgrade-core/SKILL.md)               | The platform has a newer tag than an app pins    | `overrides.ts`  |

## Forks

| Skill                                             | Use it                                                   | Script                 |
| ------------------------------------------------- | -------------------------------------------------------- | ---------------------- |
| [record-customization](record-customization/SKILL.md) | A fork changes one of the app's own files                | `new-customization.ts` |
| [merge-upstream](merge-upstream/SKILL.md)             | Upstream has updates for a fork                          | `merge-context.ts`     |

A fork is a repository with a `.customizations/` directory. `place-change` lists the layers to try before editing an upstream file, and the `drift` check (D1 to D3) reports edits that have no record. A fork gets the check CLI and both skills the way the app does, from the platform tag pinned in `platform.json`.

## Agent surfaces

Every app is reached through its screen, an MCP server and a CLI, and its users get skills of their own (ADR-0009).

| Skill                                             | Use it                                                             | Script |
| ------------------------------------------------- | ------------------------------------------------------------------ | ------ |
| [add-agent-surface](add-agent-surface/SKILL.md)   | An app's operations must be usable from a person's AI assistant    |        |
| [write-user-skill](write-user-skill/SKILL.md)     | A persona of an app has no skill for their own assistant           |        |

These two build what users' assistants use. The skills in this folder are for builders; an app keeps its users' skills in `user-skills/`. A builder's own agent can also read specs, decision records, personas and these skills, and run the checks, through the platform's MCP server (`mcp/AGENTS.md`).

## Catalog

| Skill                                   | Use it                                                          | Script |
| --------------------------------------- | --------------------------------------------------------------- | ------ |
| [add-to-catalog](add-to-catalog/SKILL.md) | A repository joins, changes in or leaves the stack             |        |

The catalog (`catalog/entries/`, ADR-0008) lists every repository the stack is built from. `create-app`, `write-adr` and `place-change` each say when to run this skill.

## Connectors, deploy and operate

| Skill                                     | Use it                                  | Script |
| ----------------------------------------- | --------------------------------------- | ------ |
| [import-from-saas](import-from-saas/SKILL.md) | Moving off a tool we are replacing      |        |
| [deploy](deploy/SKILL.md)                     | Shipping to a host                      |        |
| [add-observability](add-observability/SKILL.md) | A new module, or an incident follow-up |        |

## Knowledge upkeep

| Skill                                                 | Use it                                                         | Script                        |
| ----------------------------------------------------- | -------------------------------------------------------------- | ----------------------------- |
| [write-persona](write-persona/SKILL.md)                   | A requirement serves a kind of user not yet described          |                               |
| [write-spec](write-spec/SKILL.md)                         | New module, or a change to what a module must do               | `next-id.ts`, `new-change.ts` |
| [add-performance-budget](add-performance-budget/SKILL.md) | A new operation or screen, or a module with no budget          | `check-budget.ts`             |
| [write-adr](write-adr/SKILL.md)                           | Any non-obvious decision or departure from the design          | `new-adr.ts`                  |
| [update-context](update-context/SKILL.md)                 | After a change to a module's behavior, rules or public surface |                               |

## Conventions

- **One job each.** Bigger tasks chain skills.
- **Scripts over prose.** A mechanical step calls a script, run with `node` from the repository root. Scripts use the Node standard library and the parsers in `checks/lib` only, and `pnpm typecheck` covers them.
- **Every skill ends with `run-checks`**, except `orient`, `place-change` and `choose-integration-pattern`, which change no files.
- **Every skill declares its tiers** in `metadata.tiers`. No check enforces the list yet.
- **Every skill has evals**: example tasks with pass conditions, in `evals/evals.json`. There is no harness to run them yet, so no skill has been evaluated against any agent.
- **A `description` is one YAML line with no `: ` inside it**, or the front matter does not parse.

## What the build skills cannot do yet

The Core modules, the pack and the templates are placeholders, so 20 of these skills describe work whose generators do not exist. Each one names the tool Core v0 Stack prescribes and says, in the step, what to do by hand until the module or template is built. Only the scripts above are real automation. When a module or template lands, the skills that depend on it are revised in the same change, replacing each by-hand step with the script or generator:

- `core/data` and the templates: `add-entity`, `add-field`, `safe-migration`, `add-role-permission`.
- `core/jobs`: `add-event`, `add-workflow`, `extend-workflow`.
- `core/ui-kit`: `add-component`, `compose-screen`, `customize-component`, `theme-app`.
- The templates: `choose-language`, `deploy`, `add-observability`, and the language tooling and CI that `create-app` leaves out.
- `core/connectors-sdk`: `import-from-saas`.
- The measured-performance check (P6): `add-performance-budget`.
- `core/agent`: `add-agent-surface`, and the check behind `write-user-skill`. The issue tracker's stand-in is the working example.

One gap touches most of them: in the platform, `pnpm test` runs only the check CLI's tests, so each skill tells the agent to run a Core or pack module's own runner with JUnit XML written into `.reports/junit/`.

The 11 P1 skills in Skills v0 are not written.
