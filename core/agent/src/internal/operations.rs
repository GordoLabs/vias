//! What the MCP server and the CLI share: the list of operations, the names
//! each surface gives them, and how a set of arguments becomes an API request.

use serde_json::{Map, Value};

/// One operation of the contract, as agents see it.
#[derive(Debug, Clone)]
pub struct Operation {
    /// The contract's operationId, such as `createIssue`.
    pub id: String,
    pub method: String,
    /// The path as the contract writes it, such as `/api/issues/{number}/status`.
    pub path: String,
    pub summary: String,
    /// Written for an agent: when to call it and what comes back.
    pub description: String,
    pub path_arguments: Vec<String>,
    pub body_arguments: Vec<String>,
    /// Every argument, as JSON Schema.
    pub input: Value,
}

/// A mistake in how a tool or command was called, before the API is asked.
#[derive(Debug)]
pub struct UsageError(pub String);

pub fn load(json: &str) -> Vec<Operation> {
    let list: Vec<Value> = serde_json::from_str(json).expect("the embedded operations are valid JSON");
    let strings = |value: &Value, key: &str| -> Vec<String> {
        value[key].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from).collect()
    };
    list.iter()
        .map(|each| Operation {
            id: each["id"].as_str().unwrap_or_default().into(),
            method: each["method"].as_str().unwrap_or_default().into(),
            path: each["path"].as_str().unwrap_or_default().into(),
            summary: each["summary"].as_str().unwrap_or_default().into(),
            description: each["description"].as_str().unwrap_or_default().into(),
            path_arguments: strings(each, "pathArguments"),
            body_arguments: strings(each, "bodyArguments"),
            input: each["input"].clone(),
        })
        .collect()
}

fn words(id: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![String::new()];
    let mut previous: Option<char> = None;
    for c in id.chars() {
        if c.is_ascii_uppercase() && previous.is_some_and(|p| p.is_ascii_lowercase() || p.is_ascii_digit()) {
            out.push(String::new());
        }
        out.last_mut().expect("never empty").push(c.to_ascii_lowercase());
        previous = Some(c);
    }
    out
}

impl Operation {
    /// The MCP tool: `createIssue` is `create_issue`.
    pub fn tool_name(&self) -> String {
        words(&self.id).join("_")
    }

    /// The CLI command: `createIssue` is `create-issue`.
    pub fn command_name(&self) -> String {
        words(&self.id).join("-")
    }

    /// The summary without a trailing note in brackets, such as a requirement ID.
    pub fn title(&self) -> String {
        let summary = self.summary.trim_end();
        if let Some(inner) = summary.strip_suffix(')') {
            if let Some(open) = inner.rfind('(') {
                if !inner[open + 1..].contains(')') {
                    return inner[..open].trim_end().to_string();
                }
            }
        }
        summary.to_string()
    }

    pub fn properties(&self) -> Map<String, Value> {
        self.input["properties"].as_object().cloned().unwrap_or_default()
    }

    pub fn required(&self) -> Vec<String> {
        self.input["required"].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from).collect()
    }
}

pub struct ApiRequest {
    pub method: String,
    pub path: String,
    pub body: Option<Value>,
}

/// Like JavaScript's `encodeURIComponent`.
fn encode(text: &str) -> String {
    let mut out = String::new();
    for byte in text.bytes() {
        let keep = byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte);
        if keep {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// The API request for an operation and its arguments. Only what the API
/// cannot be asked without is checked here: a missing argument, or one the
/// operation does not have. Whether a value is allowed is the API's to say,
/// so its messages reach the agent unchanged.
pub fn to_request(operation: &Operation, args: &Map<String, Value>) -> Result<ApiRequest, UsageError> {
    let properties = operation.properties();
    let known: Vec<&String> = properties.keys().collect();
    for name in args.keys() {
        if !properties.contains_key(name) {
            let takes = if known.is_empty() {
                "nothing".to_string()
            } else {
                known.iter().map(|k| k.as_str()).collect::<Vec<_>>().join(", ")
            };
            return Err(UsageError(format!("{} has no argument \"{name}\". It takes: {takes}.", operation.id)));
        }
    }
    for name in operation.required() {
        let missing = match args.get(&name) {
            None | Some(Value::Null) => true,
            Some(Value::String(text)) => text.is_empty(),
            _ => false,
        };
        if missing {
            return Err(UsageError(format!("{} needs \"{name}\".", operation.id)));
        }
    }
    let mut path = operation.path.clone();
    for name in &operation.path_arguments {
        let value = match &args[name] {
            Value::String(text) => text.clone(),
            other => other.to_string(),
        };
        path = path.replace(&format!("{{{name}}}"), &encode(&value));
    }
    if operation.method == "GET" {
        return Ok(ApiRequest { method: "GET".into(), path, body: None });
    }
    let mut body = Map::new();
    for name in &operation.body_arguments {
        if let Some(value) = args.get(name) {
            body.insert(name.clone(), value.clone());
        }
    }
    Ok(ApiRequest { method: operation.method.clone(), path, body: Some(Value::Object(body)) })
}
