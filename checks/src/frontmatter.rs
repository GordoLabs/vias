//! The small subset of YAML front matter the repository uses: `key: value`
//! lines, where a value is a scalar or an inline list such as `[A, B]`.

use std::collections::HashMap;

use crate::{lines, pattern};

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Text(String),
    List(Vec<String>),
}

#[derive(Debug, Clone)]
pub struct Frontmatter {
    pub data: HashMap<String, Value>,
    pub body: String,
    /// 1-based line number of the first body line in the original text.
    pub body_line: usize,
}

impl Frontmatter {
    /// A scalar value, or empty when it is missing or a list.
    pub fn text(&self, key: &str) -> String {
        as_string(self.data.get(key))
    }

    /// A value as a list: a scalar is a list of one, a missing value is empty.
    pub fn list(&self, key: &str) -> Vec<String> {
        as_list(self.data.get(key))
    }
}

pub fn parse_frontmatter(text: &str) -> Option<Frontmatter> {
    let lines = lines(text);
    if lines.first().map(|line| line.trim()) != Some("---") {
        return None;
    }
    let end = lines.iter().enumerate().skip(1).find(|(_, line)| line.trim() == "---")?.0;
    let mut data = HashMap::new();
    for line in &lines[1..end] {
        if let Some(found) = pattern!(r"^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$").captures(line) {
            data.insert(found[1].to_string(), parse_value(&found[2]));
        }
    }
    Some(Frontmatter { data, body: lines[end + 1..].join("\n"), body_line: end + 2 })
}

/// Strips one pair of matching quotes.
fn unquote(raw: &str) -> String {
    let text = raw.trim();
    let bytes = text.as_bytes();
    if bytes.len() >= 2 && (bytes[0] == b'"' || bytes[0] == b'\'') && bytes[bytes.len() - 1] == bytes[0] {
        return text[1..text.len() - 1].to_string();
    }
    text.to_string()
}

fn parse_value(raw: &str) -> Value {
    let text = raw.trim();
    if text.starts_with('[') && text.ends_with(']') && text.len() >= 2 {
        let inner = text[1..text.len() - 1].trim();
        return Value::List(if inner.is_empty() { vec![] } else { inner.split(',').map(unquote).collect() });
    }
    Value::Text(unquote(text))
}

pub fn as_list(value: Option<&Value>) -> Vec<String> {
    match value {
        None => vec![],
        Some(Value::Text(text)) if text.is_empty() => vec![],
        Some(Value::Text(text)) => vec![text.clone()],
        Some(Value::List(list)) => list.clone(),
    }
}

pub fn as_string(value: Option<&Value>) -> String {
    match value {
        Some(Value::Text(text)) => text.clone(),
        _ => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_scalars_quoted_strings_and_inline_lists() {
        let front =
            parse_frontmatter("---\nid: A\nnote: \"x: y\"\nlist: [A, \"B\", C]\nempty: []\n---\nbody\n").unwrap();
        assert_eq!(front.text("id"), "A");
        assert_eq!(front.text("note"), "x: y");
        assert_eq!(front.list("list"), ["A", "B", "C"]);
        assert_eq!(front.data["empty"], Value::List(vec![]));
        assert_eq!(front.body, "body\n");
        assert_eq!(front.body_line, 7);
        assert_eq!(as_list(Some(&Value::Text("A".into()))), ["A"]);
        assert!(parse_frontmatter("no front matter").is_none());
        assert!(parse_frontmatter("---\r\nid: B\r\n---\r\n").is_some_and(|front| front.text("id") == "B"));
    }
}
