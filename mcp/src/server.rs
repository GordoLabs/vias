//! The transport: JSON-RPC 2.0 over standard input and output, one message
//! per line, as MCP's stdio transport defines (the same loop as
//! `core/agent`'s). Nothing but the protocol is written to stdout.

use std::io::{BufRead, Write};
use std::path::Path;

use serde_json::{Value, json};

use super::internal::tools::{Tool, call_tool, tools};

/// Protocol versions this server speaks, newest first.
const VERSIONS: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS: &str = "Answers questions about one repository of the platform stack, for a person or agent building on it: what each module must do (list_modules, get_spec, get_requirement), which decisions are in force (list_decisions, get_decision), who requirements are for (list_personas), how to do a job (list_skills, get_skill), and whether the repository passes its checks (run_checks). Every answer is read from the files when asked.";

fn describe(tool: &Tool) -> Value {
    json!({
        "name": tool.name,
        "description": tool.description,
        "inputSchema": tool.input_schema,
        "annotations": tool.annotations,
    })
}

/// The answer to one request, or None for a notification.
fn handle(root: &Path, tools: &[Tool], message: &Value) -> Option<Value> {
    let id = message.get("id").cloned();
    let method = message["method"].as_str().unwrap_or_default();
    let params = message.get("params").cloned().unwrap_or(Value::Null);
    let result = match method {
        "initialize" => {
            let asked = params["protocolVersion"].as_str().unwrap_or_default();
            let version = VERSIONS.iter().find(|each| **each == asked).unwrap_or(&VERSIONS[0]);
            Ok(json!({
                "protocolVersion": version,
                "capabilities": { "tools": {} },
                "serverInfo": { "name": "vias-platform", "version": env!("CARGO_PKG_VERSION") },
                "instructions": INSTRUCTIONS,
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools.iter().map(describe).collect::<Vec<_>>() })),
        "tools/call" => {
            let name = params["name"].as_str().unwrap_or_default();
            let args = params["arguments"].as_object().cloned().unwrap_or_default();
            Ok(call_tool(root, tools, name, &args))
        }
        _ if id.is_none() => return None,
        _ => Err(json!({ "code": -32601, "message": format!("Method not found: {method}") })),
    };
    let id = id?;
    Some(match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
    })
}

/// Serves MCP for the repository at `root` over stdin and stdout until stdin closes.
pub fn serve_stdio(root: &Path) {
    let tools = tools();
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let answers: Vec<Value> = match serde_json::from_str::<Value>(&line) {
            Ok(Value::Array(batch)) => batch.iter().filter_map(|message| handle(root, &tools, message)).collect(),
            Ok(message) => handle(root, &tools, &message).into_iter().collect(),
            Err(_) => {
                vec![json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "Parse error" } })]
            }
        };
        for answer in answers {
            if writeln!(stdout, "{answer}").and_then(|_| stdout.flush()).is_err() {
                return;
            }
        }
    }
}
