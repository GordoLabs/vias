//! The app from a terminal, for people, scripts and agents that run
//! commands. One command per operation of the contract, the same list the MCP
//! server offers as tools.
//!
//! Results are JSON on stdout. A refusal is `{"error": ...}` on stderr.
//! Exit codes: 0 done, 1 the API refused, 2 the command was wrong,
//! 3 nobody is signed in, 4 the app could not be reached.

use std::collections::BTreeMap;
use std::io::IsTerminal;
use std::path::{Component, Path};

use serde_json::{Map, Value, json};

use super::mcp;
use super::operations::{Operation, UsageError};
use super::session::{self, CallError, Surface, Unreachable};
use crate::App;

pub const DONE: i32 = 0;
pub const REFUSED: i32 = 1;
pub const USAGE: i32 = 2;
pub const UNAUTHENTICATED: i32 = 3;
pub const UNAVAILABLE: i32 = 4;

/// How a command ended: what to print, and the exit code.
pub enum Outcome {
    Print(Value),
    Text(String),
    Refuse(Value, i32),
    Quiet,
}

fn usage_error(message: impl Into<String>) -> Outcome {
    Outcome::Refuse(json!({ "code": "usage", "message": message.into() }), USAGE)
}

fn unavailable(error: Unreachable) -> Outcome {
    Outcome::Refuse(json!({ "code": "unavailable", "message": error.0 }), UNAVAILABLE)
}

/// How an argument is typed: its allowed values, or its name.
fn describe(operation: &Operation, name: &str) -> String {
    let schema = &operation.properties()[name];
    let mut allowed: Vec<String> =
        schema["enum"].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from).collect();
    if allowed.is_empty() {
        for each in schema["oneOf"].as_array().into_iter().flatten() {
            allowed.extend(each["enum"].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from));
        }
    }
    if allowed.is_empty() { name.to_string() } else { allowed.join("|") }
}

/// `set-status <number> --status <open|in_progress|done>`.
fn usage(operation: &Operation) -> String {
    let required = operation.required();
    let mut parts = vec![operation.command_name()];
    parts.extend(operation.path_arguments.iter().map(|name| format!("<{name}>")));
    for name in &operation.body_arguments {
        let flag = format!("--{name} <{}>", describe(operation, name));
        parts.push(if required.contains(name) { flag } else { format!("[{flag}]") });
    }
    parts.join(" ")
}

fn help(app: &App, operations: &[Operation]) -> String {
    let entry = |line: &str, what: &str| format!("  {line}\n      {what}");
    let mut lines = vec![
        format!("{}: the {} from a terminal. Results are JSON.", app.command, app.title),
        String::new(),
        entry(
            "login [--url <address>] --email <email>",
            "Sign in. The password is asked for, never passed as an argument",
        ),
        entry("logout", "End the session"),
        entry("whoami", "Who is signed in"),
        String::new(),
    ];
    lines.extend(operations.iter().map(|each| entry(&usage(each), &each.title())));
    lines.extend([
        String::new(),
        entry("commands", "Every command in full, as JSON"),
        entry("mcp", "Serve the same operations over MCP (stdio)"),
        entry("skills [--install <directory>]", "List the skills for assistants, or copy them into a directory"),
        entry("help [command]", "This, or one command in full"),
        entry("version", "The version of this program"),
    ]);
    lines.join("\n")
}

/// Every command as data, so an agent can learn the CLI without the help text.
fn catalog(app: &App, operations: &[Operation]) -> Value {
    let commands: Vec<Value> = operations
        .iter()
        .map(|operation| {
            json!({
                "command": operation.command_name(),
                "tool": operation.tool_name(),
                "usage": format!("{} {}", app.command, usage(operation)),
                "description": operation.description,
                "arguments": operation.input,
            })
        })
        .collect();
    json!({ "commands": commands })
}

/// `--name value` and `--name=value` pairs, then positionals.
fn parse_flags(argv: &[String], allowed: &[&str]) -> Result<(BTreeMap<String, String>, Vec<String>), String> {
    let mut flags = BTreeMap::new();
    let mut positionals = Vec::new();
    let mut rest = argv.iter();
    while let Some(token) = rest.next() {
        let Some(flag) = token.strip_prefix("--") else {
            positionals.push(token.clone());
            continue;
        };
        let (name, value) = match flag.split_once('=') {
            Some((name, value)) => (name.to_string(), value.to_string()),
            None => {
                let value = rest.next().ok_or_else(|| format!("--{flag} needs a value."))?;
                (flag.to_string(), value.clone())
            }
        };
        if !allowed.contains(&name.as_str()) {
            return Err(format!("There is no option --{name}."));
        }
        flags.insert(name, value);
    }
    Ok((flags, positionals))
}

/// A value typed on the command line, as the type its schema asks for. A
/// value that does not fit is passed on as typed, for the API to refuse.
fn coerce(schema: &Value, raw: &str) -> Value {
    let kind = schema["type"].as_str().unwrap_or("");
    let parsed = match kind {
        "integer" | "number" | "boolean" | "object" | "array" => serde_json::from_str::<Value>(raw.trim()).ok(),
        _ => None,
    };
    let fits = match (&parsed, kind) {
        (Some(Value::Number(n)), "integer") => n.is_i64() || n.is_u64(),
        (Some(Value::Number(_)), "number") => true,
        (Some(Value::Bool(_)), "boolean") => true,
        (Some(Value::Object(_)), "object") => true,
        (Some(Value::Array(_)), "array") => true,
        _ => false,
    };
    if fits { parsed.expect("checked above") } else { Value::String(raw.to_string()) }
}

/// Turns `12 --status done` into `{ "number": 12, "status": "done" }`.
fn arguments_of(app: &App, operation: &Operation, argv: &[String]) -> Result<Map<String, Value>, UsageError> {
    let wrong = || UsageError(format!("Usage: {} {}", app.command, usage(operation)));
    let allowed: Vec<&str> = operation.body_arguments.iter().map(String::as_str).collect();
    let (flags, positionals) = parse_flags(argv, &allowed).map_err(|_| wrong())?;
    if positionals.len() != operation.path_arguments.len() {
        return Err(wrong());
    }
    let properties = operation.properties();
    let mut args = Map::new();
    for (name, value) in flags {
        args.insert(name.clone(), coerce(&properties[&name], &value));
    }
    for (name, value) in operation.path_arguments.iter().zip(positionals) {
        args.insert(name.clone(), coerce(&properties[name], &value));
    }
    Ok(args)
}

fn login(app: &App, argv: &[String]) -> Outcome {
    let (flags, positionals) = match parse_flags(argv, &["url", "email"]) {
        Ok(parsed) => parsed,
        Err(message) => {
            return usage_error(format!("{message} Usage: {} login [--url <address>] --email <email>", app.command));
        }
    };
    if !positionals.is_empty() {
        return usage_error(format!("Usage: {} login [--url <address>] --email <email>", app.command));
    }
    let Some(email) = flags.get("email") else { return usage_error("login needs --email <email>.") };
    let address = flags
        .get("url")
        .cloned()
        .or_else(|| std::env::var(format!("{}_URL", app.env_prefix)).ok())
        .or_else(|| session::load(app).map(|each| each.url))
        .unwrap_or_else(|| app.default_url.to_string());
    let Some(origin) = session::origin(&address) else { return usage_error(format!("{address} is not an address.")) };
    // The password is typed by the person, or handed to a script in the
    // environment. It is never an argument, where other processes can read it.
    let password = match std::env::var(format!("{}_PASSWORD", app.env_prefix)) {
        Ok(password) if !password.is_empty() => password,
        _ => {
            if !std::io::stdin().is_terminal() {
                return usage_error(format!(
                    "login asks for the password in a terminal. Run it yourself, not through an agent, or set {}_PASSWORD for a script.",
                    app.env_prefix
                ));
            }
            match rpassword::prompt_password(format!("Password for {email}: ")) {
                Ok(password) => password,
                Err(error) => return usage_error(format!("The password could not be read: {error}")),
            }
        }
    };
    match session::sign_in(app, &origin, email, &password) {
        Err(error) => unavailable(error),
        Ok(None) => Outcome::Refuse(
            json!({ "code": "unauthenticated", "message": "The email or the password is wrong." }),
            UNAUTHENTICATED,
        ),
        Ok(Some(session)) => Outcome::Print(json!({ "signed_in": session.user, "url": session.url })),
    }
}

fn whoami(app: &App) -> Outcome {
    let nobody = || {
        Outcome::Refuse(
            json!({ "code": "unauthenticated", "message": format!("Nobody is signed in. Run `{} login`.", app.command) }),
            UNAUTHENTICATED,
        )
    };
    let Some(current) = session::load(app) else { return nobody() };
    match session::current_user(app, &current) {
        Err(error) => unavailable(error),
        Ok(None) => nobody(),
        Ok(Some(user)) => Outcome::Print(json!({ "user": user, "url": current.url })),
    }
}

fn front_matter_field(source: &str, name: &str) -> String {
    let prefix = format!("{name}: ");
    source.lines().find_map(|line| line.strip_prefix(&prefix)).unwrap_or("").trim().to_string()
}

fn skills(app: &App, argv: &[String]) -> Outcome {
    let (flags, positionals) = match parse_flags(argv, &["install"]) {
        Ok(parsed) => parsed,
        Err(message) => return usage_error(message),
    };
    if !positionals.is_empty() {
        return usage_error(format!("Usage: {} skills [--install <directory>]", app.command));
    }
    let listed: Vec<Value> = app
        .skills
        .iter()
        .filter_map(|(path, bytes)| {
            let directory = path.strip_suffix("/SKILL.md").filter(|dir| !dir.contains('/'))?;
            let source = String::from_utf8_lossy(bytes);
            Some(json!({
                "name": front_matter_field(&source, "name"),
                "description": front_matter_field(&source, "description"),
                "directory": directory,
            }))
        })
        .collect();
    let Some(target) = flags.get("install") else { return Outcome::Print(json!({ "skills": listed })) };
    let mut installed = Vec::new();
    for skill in &listed {
        let directory = skill["directory"].as_str().unwrap_or_default();
        let prefix = format!("{directory}/");
        for (path, bytes) in app.skills.iter().filter(|(path, _)| path.starts_with(&prefix)) {
            let relative = Path::new(path);
            // Only plain relative paths: a skill cannot write outside the directory.
            if relative.components().any(|part| !matches!(part, Component::Normal(_))) {
                continue;
            }
            let destination = Path::new(target).join(relative);
            let written = destination
                .parent()
                .map_or(Ok(()), std::fs::create_dir_all)
                .and_then(|_| std::fs::write(&destination, bytes));
            if let Err(error) = written {
                return Outcome::Refuse(
                    json!({ "code": "invalid", "message": format!("{} could not be written: {error}", destination.display()) }),
                    USAGE,
                );
            }
        }
        installed.push(Path::new(target).join(directory).display().to_string());
    }
    Outcome::Print(json!({ "installed": installed }))
}

fn operation_help(app: &App, operation: &Operation) -> Outcome {
    Outcome::Text(format!("{} {}\n\n{}", app.command, usage(operation), operation.description))
}

pub fn main(app: &App, operations: &[Operation], argv: &[String]) -> Outcome {
    let Some((command, rest)) = argv.split_first() else { return Outcome::Text(help(app, operations)) };
    let find = |name: &str| operations.iter().find(|each| each.command_name() == name);
    match command.as_str() {
        "help" | "--help" | "-h" => match rest.first().and_then(|name| find(name)) {
            Some(operation) => operation_help(app, operation),
            None => Outcome::Text(help(app, operations)),
        },
        "version" | "--version" | "-V" => Outcome::Text(format!("{} {}", app.command, app.version)),
        "login" => login(app, rest),
        "logout" => match session::sign_out(app) {
            Ok(()) => Outcome::Print(json!({ "signed_out": true })),
            Err(error) => unavailable(error),
        },
        "whoami" => whoami(app),
        "commands" => Outcome::Print(catalog(app, operations)),
        "skills" => skills(app, rest),
        "mcp" => {
            mcp::serve_stdio(app, operations);
            Outcome::Quiet
        }
        name => {
            let Some(operation) = find(name) else {
                return usage_error(format!("There is no command \"{name}\". Run `{} help`.", app.command));
            };
            if rest.iter().any(|token| token == "--help" || token == "-h") {
                return operation_help(app, operation);
            }
            let args = match arguments_of(app, operation, rest) {
                Ok(args) => args,
                Err(error) => return usage_error(error.0),
            };
            let current = session::load(app);
            let surface = Surface { name: "cli", client: None };
            match session::call(app, current.as_ref(), operation, &args, &surface) {
                Err(CallError::Usage(error)) => usage_error(error.0),
                Err(CallError::Unreachable(error)) => unavailable(error),
                Ok(reply) if reply.status == 401 => Outcome::Refuse(reply.body["error"].clone(), UNAUTHENTICATED),
                Ok(reply) if reply.status >= 400 => {
                    let error = match reply.body.get("error") {
                        Some(error) if !error.is_null() => error.clone(),
                        _ => {
                            json!({ "code": "internal", "message": format!("The {} answered {}.", app.title, reply.status) })
                        }
                    };
                    Outcome::Refuse(error, REFUSED)
                }
                Ok(reply) => Outcome::Print(reply.body),
            }
        }
    }
}
