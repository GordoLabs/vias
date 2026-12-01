//! The tools the server offers: what each is called, what it tells an agent,
//! and what it runs.

use std::path::Path;

use serde_json::{Map, Value, json};
use vias_checks::cli::{COMMANDS, run};

use super::repository::{self, Answer, ToolError};

type Args = Map<String, Value>;

pub struct Tool {
    pub name: &'static str,
    pub description: &'static str,
    pub input_schema: Value,
    pub annotations: Value,
    run: fn(&Path, &Args) -> Answer,
}

/// What `run_checks` takes: the check CLI's own commands and `all`, from the
/// CLI's one list, so the two can never disagree.
pub fn check_commands() -> Vec<&'static str> {
    COMMANDS.iter().copied().chain(["all"]).collect()
}
const DEFAULT_COMMANDS: [&str; 2] = ["spec", "boundaries"];

fn read_only() -> Value {
    json!({ "readOnlyHint": true, "openWorldHint": false })
}

fn no_input() -> Value {
    json!({ "type": "object", "properties": {}, "additionalProperties": false })
}

fn one_string(name: &str, description: &str) -> Value {
    json!({
        "type": "object",
        "properties": { name: { "type": "string", "description": description } },
        "required": [name],
        "additionalProperties": false,
    })
}

/// A non-empty string argument, trimmed.
fn text(tool: &str, args: &Args, key: &str) -> Result<String, ToolError> {
    match args.get(key).and_then(Value::as_str).map(str::trim) {
        Some(value) if !value.is_empty() => Ok(value.to_string()),
        _ => Err(ToolError(format!("{tool} needs `{key}`, a non-empty string."))),
    }
}

fn commands(args: &Args) -> Result<Vec<String>, ToolError> {
    let allowed = check_commands();
    let given = match args.get("commands") {
        None | Some(Value::Null) => Some(DEFAULT_COMMANDS.iter().map(|command| command.to_string()).collect()),
        Some(Value::Array(items)) if !items.is_empty() => items
            .iter()
            .map(|item| item.as_str().filter(|command| allowed.contains(command)).map(String::from))
            .collect::<Option<Vec<_>>>(),
        _ => None,
    };
    given.ok_or_else(|| {
        ToolError(format!(
            "run_checks takes `commands`, a list of one or more of: {}. Nothing else is passed to the check CLI.",
            allowed.join(", ")
        ))
    })
}

/// Runs the checks in this process, exactly as `vias check <commands> --format json` would.
fn run_checks(root: &Path, args: &Args) -> Answer {
    let mut argv = commands(args)?;
    argv.extend(["--format".into(), "json".into()]);
    let result = run(&argv, root);
    if result.code != 0 && result.code != 1 {
        return Err(ToolError(format!("The check CLI did not finish: {}", result.stdout.trim())));
    }
    let report: Value = serde_json::from_str(&result.stdout)
        .map_err(|_| ToolError(format!("The check CLI did not print a JSON report: {}", result.stdout.trim())))?;
    Ok(json!({
        "passed": report["ok"],
        "exit_code": result.code,
        "errors": report["errors"],
        "warnings": report["warnings"],
        "ran": report["ran"],
        "skipped": report["skipped"],
        "findings": report["findings"],
    }))
}

pub fn tools() -> Vec<Tool> {
    vec![
        Tool {
            name: "list_modules",
            description: "Lists every module visible from this repository with its tier (core, pack, app, tool), its directory, and how many requirements it has by status (active, proposed). In an app's repository this is the app itself plus the modules of the pinned platform. Call this first to find the module name that get_spec takes.",
            input_schema: no_input(),
            annotations: read_only(),
            run: |root, _| repository::list_modules(root),
        },
        Tool {
            name: "get_spec",
            description: "Returns one module's SPEC.md as data: every requirement with its id, title, personas, outcome, kind, status, budget, why (decision record IDs) and statement. Use it before changing or building on a module, to learn what the module must do. An `active` requirement is proven by a passing test; a `proposed` one is not built yet.",
            input_schema: one_string(
                "module",
                "A module name or directory from list_modules, such as `auth` or `core/auth`. Use `.` for an app's own repository.",
            ),
            annotations: read_only(),
            run: |root, args| repository::get_spec(root, &text("get_spec", args, "module")?),
        },
        Tool {
            name: "get_requirement",
            description: "Returns one requirement by its ID, such as AUTH-R001, with the module it belongs to, its personas, outcome, kind, status, budget, why and statement, and the file and line where it is written. Use it when a test title, a change file or a check finding names a requirement ID.",
            input_schema: one_string("id", "A requirement ID, such as `AUTH-R001`."),
            annotations: read_only(),
            run: |root, args| repository::get_requirement(root, &text("get_requirement", args, "id")?),
        },
        Tool {
            name: "list_decisions",
            description: "Lists the decision records (ADRs) visible from this repository: id, title, status and file. In an app's repository this includes the pinned platform's records. Use it to find out whether a choice has already been made before making it again.",
            input_schema: no_input(),
            annotations: read_only(),
            run: |root, _| repository::list_decisions(root),
        },
        Tool {
            name: "get_decision",
            description: "Returns the full text of one decision record by its ID, such as ADR-0005: context, decision, alternatives and consequences. Use it when a requirement's `why` names a record, or before departing from one.",
            input_schema: one_string("id", "A decision record ID from list_decisions, such as `ADR-0005`."),
            annotations: read_only(),
            run: |root, args| repository::get_decision(root, &text("get_decision", args, "id")?),
        },
        Tool {
            name: "list_personas",
            description: "Lists the personas requirements are written for: id, name, who they are, what they want, the tier that owns them and whether they are assumed or observed. Use it when writing a requirement, to name a persona that exists.",
            input_schema: no_input(),
            annotations: read_only(),
            run: |root, _| repository::list_personas(root),
        },
        Tool {
            name: "list_skills",
            description: "Lists the builder skills under `skills/`: name, description (what the skill does and when to use it) and the tiers it applies to. Use it at the start of a task to pick the skill for the job, then read it with get_skill.",
            input_schema: no_input(),
            annotations: read_only(),
            run: |root, _| repository::list_skills(root),
        },
        Tool {
            name: "get_skill",
            description: "Returns one skill's SKILL.md text, the step-by-step instructions for a job such as adding an entity or writing a spec, with its name, description and tiers. Follow the steps as written; files a skill refers to are under `skills/<name>/` in the repository.",
            input_schema: one_string("name", "A skill name from list_skills, such as `orient`."),
            annotations: read_only(),
            run: |root, args| repository::get_skill(root, &text("get_skill", args, "name")?),
        },
        Tool {
            name: "run_checks",
            description: "Runs the check CLI on this repository and returns whether it passed, the error and warning counts, and every finding (rule, level, message, file, line, requirement). The answer is the same as `vias check <commands> --format json`. Commands: spec, boundaries, proof (needs the tests to have written JUnit reports), changes, drift, catalog, all. The default, `spec boundaries`, needs nothing installed. Use it after a change and before asking for review. It changes no files.",
            input_schema: json!({
                "type": "object",
                "properties": {
                    "commands": {
                        "type": "array",
                        "items": { "type": "string", "enum": check_commands() },
                        "minItems": 1,
                        "description": "Which checks to run. Defaults to `spec` and `boundaries`.",
                    },
                },
                "additionalProperties": false,
            }),
            // It runs git for `changes` and `drift`, so it is not marked
            // read-only, though the checks only read.
            annotations: json!({
                "readOnlyHint": false,
                "destructiveHint": false,
                "idempotentHint": true,
                "openWorldHint": false,
            }),
            run: run_checks,
        },
    ]
}

/// Refuses any argument the tool does not declare, so nothing undeclared can
/// reach a file path or a command line.
fn only(tool: &Tool, args: &Args) -> Result<(), ToolError> {
    let known: Vec<&String> =
        tool.input_schema["properties"].as_object().map(|props| props.keys().collect()).unwrap_or_default();
    for key in args.keys() {
        if !known.contains(&key) {
            let takes = if known.is_empty() {
                "no arguments".to_string()
            } else {
                known.iter().map(|name| format!("`{name}`")).collect::<Vec<_>>().join(", ")
            };
            return Err(ToolError(format!("{} does not take `{key}`. It takes {takes}.", tool.name)));
        }
    }
    Ok(())
}

/// Runs one tool. A refusal comes back as a tool error an agent can read and
/// act on, never as a protocol error.
pub fn call_tool(root: &Path, tools: &[Tool], name: &str, args: &Args) -> Value {
    let outcome = match tools.iter().find(|tool| tool.name == name) {
        None => Err(ToolError(format!(
            "No tool is named `{name}`. The tools are: {}.",
            tools.iter().map(|tool| tool.name).collect::<Vec<_>>().join(", ")
        ))),
        Some(tool) => only(tool, args).and_then(|()| (tool.run)(root, args)),
    };
    match outcome {
        Ok(data) => json!({
            "content": [{ "type": "text", "text": serde_json::to_string_pretty(&data).unwrap_or_default() }],
            "structuredContent": data,
        }),
        Err(ToolError(message)) => json!({ "content": [{ "type": "text", "text": message }], "isError": true }),
    }
}
