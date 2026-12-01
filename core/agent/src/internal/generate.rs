//! The generator: from an app's OpenAPI contract, the list of operations an
//! agent may use, each with its arguments as JSON Schema. The CLI and the MCP
//! server are both built from this one list, so neither can offer something
//! the API does not, or miss something it does.
//!
//! An operation is left out only when the contract marks it `x-agent: false`.

use serde_json::{Map, Value, json};

const METHODS: [&str; 5] = ["get", "post", "put", "patch", "delete"];

/// Reads a contract written as YAML or JSON.
pub fn parse_contract(source: &str) -> Result<Value, String> {
    serde_norway::from_str::<Value>(source).map_err(|error| format!("the contract does not parse: {error}"))
}

/// Follows `#/components/...` references, however deep they go.
fn resolve(contract: &Value, value: &Value, depth: usize) -> Result<Value, String> {
    if depth > 64 {
        return Err("a $ref refers back to itself".into());
    }
    match value {
        Value::Array(items) => {
            items.iter().map(|item| resolve(contract, item, depth + 1)).collect::<Result<Vec<_>, _>>().map(Value::Array)
        }
        Value::Object(node) => {
            if let Some(Value::String(reference)) = node.get("$ref") {
                let pointer =
                    reference.strip_prefix('#').ok_or_else(|| format!("{reference} is not a local reference"))?;
                let target = contract.pointer(pointer).ok_or_else(|| format!("{reference} does not exist"))?;
                return resolve(contract, target, depth + 1);
            }
            let mut out = Map::new();
            for (key, child) in node {
                out.insert(key.clone(), resolve(contract, child, depth + 1)?);
            }
            Ok(Value::Object(out))
        }
        other => Ok(other.clone()),
    }
}

/// Every operation an agent may use, in the order the contract lists them.
/// Fails, naming the operation, when one has no `operationId` or no
/// `description` (AGENT-R002).
pub fn operations(contract: &Value) -> Result<Vec<Value>, String> {
    let paths = contract.get("paths").and_then(Value::as_object).ok_or("the contract has no paths")?;
    let mut operations = Vec::new();
    for (path, item) in paths {
        for method in METHODS {
            let Some(operation) = item.get(method) else { continue };
            if operation.get("x-agent") == Some(&Value::Bool(false)) {
                continue;
            }
            let where_ = format!("{} {path}", method.to_uppercase());
            let id = operation
                .get("operationId")
                .and_then(Value::as_str)
                .ok_or_else(|| format!("{where_} has no operationId. A tool and a command are named after it."))?;
            let description = operation
                .get("description")
                .and_then(Value::as_str)
                .filter(|text| !text.trim().is_empty())
                .ok_or_else(|| {
                    format!(
                        "{where_} ({id}) has no description. An agent reads it to decide when to call the operation."
                    )
                })?;

            let mut properties = Map::new();
            let mut required: Vec<Value> = Vec::new();
            let mut path_arguments: Vec<Value> = Vec::new();
            let parameters = operation.get("parameters").cloned().unwrap_or(Value::Array(vec![]));
            for raw in parameters.as_array().into_iter().flatten() {
                let parameter = resolve(contract, raw, 0)?;
                let place = parameter.get("in").and_then(Value::as_str).unwrap_or("");
                if place != "path" {
                    return Err(format!("{id}: only path parameters are supported, not {place}"));
                }
                let name = parameter
                    .get("name")
                    .and_then(Value::as_str)
                    .ok_or_else(|| format!("{id}: a parameter has no name"))?;
                let mut schema = parameter.get("schema").and_then(Value::as_object).cloned().unwrap_or_default();
                if let Some(text) = parameter.get("description") {
                    schema.insert("description".into(), text.clone());
                }
                properties.insert(name.into(), Value::Object(schema));
                required.push(json!(name));
                path_arguments.push(json!(name));
            }

            let mut body_arguments: Vec<Value> = Vec::new();
            if let Some(body) = operation.pointer("/requestBody") {
                let body = resolve(contract, body, 0)?;
                if let Some(schema) = body.pointer("/content/application~1json/schema") {
                    if schema.get("type").and_then(Value::as_str) != Some("object") {
                        return Err(format!("{id}: the body must be an object"));
                    }
                    if let Some(fields) = schema.get("properties").and_then(Value::as_object) {
                        for (name, property) in fields {
                            if properties.contains_key(name) {
                                return Err(format!("{id}: \"{name}\" is both a path parameter and a body field"));
                            }
                            properties.insert(name.clone(), property.clone());
                            body_arguments.push(json!(name));
                        }
                    }
                    required.extend(schema.get("required").and_then(Value::as_array).cloned().unwrap_or_default());
                }
            }

            operations.push(json!({
                "id": id,
                "method": method.to_uppercase(),
                "path": path,
                "summary": operation.get("summary").and_then(Value::as_str).unwrap_or(""),
                "description": description.trim(),
                "pathArguments": path_arguments,
                "bodyArguments": body_arguments,
                "input": {
                    "type": "object",
                    "properties": properties,
                    "required": required,
                    "additionalProperties": false,
                },
            }));
        }
    }
    Ok(operations)
}
