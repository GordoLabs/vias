//! The MCP server: one tool per operation of the contract, over stdio. It
//! holds no business logic and no data. Every call goes to the API as the
//! person who signed in, so the API and the database decide what is allowed,
//! exactly as they do for the screen.
//!
//! Messages are JSON-RPC 2.0, one per line, as MCP's stdio transport defines.

use std::io::{BufRead, Write};

use serde_json::{Map, Value, json};

use super::operations::Operation;
use super::session::{self, CallError, Reply, Surface};
use crate::App;

/// Protocol versions this server speaks, newest first.
const VERSIONS: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

fn text(value: &Value) -> Value {
    let text = match value {
        Value::String(text) => text.clone(),
        other => serde_json::to_string_pretty(other).unwrap_or_default(),
    };
    json!({ "type": "text", "text": text })
}

/// The API's refusal, word for word, as a tool error the agent can act on.
fn refusal(app: &App, reply: &Reply) -> Value {
    let error = match reply.body.get("error") {
        Some(error) if !error.is_null() => error.clone(),
        _ => json!({ "code": "internal", "message": format!("The {} answered {}.", app.title, reply.status) }),
    };
    json!({ "isError": true, "content": [text(&error)], "structuredContent": { "error": error } })
}

fn tool(operation: &Operation) -> Value {
    let reads = operation.method == "GET";
    json!({
        "name": operation.tool_name(),
        "title": operation.title(),
        "description": operation.description,
        "inputSchema": operation.input,
        "annotations": {
            "readOnlyHint": reads,
            "destructiveHint": operation.method == "DELETE",
            // Setting a value to what it already is changes nothing.
            "idempotentHint": reads || operation.method == "PUT" || operation.method == "DELETE",
            "openWorldHint": false,
        },
    })
}

struct Server<'a> {
    app: &'a App,
    operations: &'a [Operation],
    client: Option<String>,
}

impl Server<'_> {
    fn call_tool(&self, params: &Value) -> Value {
        let name = params["name"].as_str().unwrap_or_default();
        let Some(operation) = self.operations.iter().find(|each| each.tool_name() == name) else {
            let tools: Vec<String> = self.operations.iter().map(Operation::tool_name).collect();
            return refusal(
                self.app,
                &Reply {
                    status: 404,
                    body: json!({ "error": {
                        "code": "not_found",
                        "message": format!("There is no tool \"{name}\". The tools are: {}.", tools.join(", ")),
                    }}),
                },
            );
        };
        let args = params["arguments"].as_object().cloned().unwrap_or_default();
        // The session is read on every call, so signing in or out in a
        // terminal takes effect without restarting the agent.
        let current = session::load(self.app);
        let surface = Surface { name: "mcp", client: self.client.clone() };
        match session::call(self.app, current.as_ref(), operation, &args, &surface) {
            Ok(reply) if reply.status >= 400 => refusal(self.app, &reply),
            Ok(reply) => {
                let mut result = Map::new();
                result.insert("content".into(), json!([text(&reply.body)]));
                if reply.body.is_object() {
                    result.insert("structuredContent".into(), reply.body);
                }
                Value::Object(result)
            }
            Err(error) => {
                let (code, message) = match error {
                    CallError::Usage(error) => ("invalid", error.0),
                    CallError::Unreachable(error) => ("unavailable", error.0),
                };
                refusal(
                    self.app,
                    &Reply { status: 400, body: json!({ "error": { "code": code, "message": message } }) },
                )
            }
        }
    }

    /// The answer to one request, or `None` for a notification.
    fn handle(&mut self, message: &Value) -> Option<Value> {
        let id = message.get("id").cloned();
        let method = message["method"].as_str().unwrap_or_default();
        let params = message.get("params").cloned().unwrap_or(Value::Null);
        let result = match method {
            "initialize" => {
                self.client = params.pointer("/clientInfo/name").and_then(Value::as_str).map(String::from);
                let asked = params["protocolVersion"].as_str().unwrap_or_default();
                let version = VERSIONS.iter().find(|each| **each == asked).unwrap_or(&VERSIONS[0]);
                Ok(json!({
                    "protocolVersion": version,
                    "capabilities": { "tools": { "listChanged": false } },
                    "serverInfo": { "name": self.app.name, "version": self.app.version },
                    "instructions": self.app.instructions,
                }))
            }
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": self.operations.iter().map(tool).collect::<Vec<_>>() })),
            "tools/call" => Ok(self.call_tool(&params)),
            _ if id.is_none() => return None,
            _ => Err(json!({ "code": -32601, "message": format!("Method not found: {method}") })),
        };
        let id = id?;
        Some(match result {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
            Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
        })
    }
}

/// Serves MCP over stdin and stdout until stdin closes, which is how a
/// desktop assistant or a coding agent runs a local server.
pub fn serve_stdio(app: &App, operations: &[Operation]) {
    let mut server = Server { app, operations, client: None };
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let answers: Vec<Value> = match serde_json::from_str::<Value>(&line) {
            Ok(Value::Array(batch)) => batch.iter().filter_map(|message| server.handle(message)).collect(),
            Ok(message) => server.handle(&message).into_iter().collect(),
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
