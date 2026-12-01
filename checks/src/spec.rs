//! Reads a module's `SPEC.md`: its prefix and its requirements.

use std::collections::BTreeMap;

use regex::Regex;

use crate::frontmatter::{Value, parse_frontmatter};
use crate::repo::Finding;
use crate::{lines, pattern};

const ID_BODY: &str = "[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*";

pub fn prefix_pattern() -> &'static Regex {
    pattern!(&format!("^{ID_BODY}$"))
}

pub fn requirement_id() -> &'static Regex {
    pattern!(&format!("^{ID_BODY}-R[0-9]{{3,}}$"))
}

/// A persona ID has the same shape as a module prefix.
pub fn persona_id() -> &'static Regex {
    prefix_pattern()
}

pub fn adr_id() -> &'static Regex {
    pattern!("^ADR-[0-9]{4}$")
}

/// A `**Field:** value` line.
pub fn field_line() -> &'static Regex {
    pattern!(r"^\*\*([A-Za-z]+):\*\*\s*(.*)$")
}

const FIELDS: [&str; 8] = ["Persona", "Outcome", "Kind", "Budget", "Status", "Why", "Overridable", "Overrides"];

#[derive(Debug, Clone)]
pub struct Requirement {
    pub id: String,
    pub title: String,
    pub line: usize,
    pub fields: BTreeMap<String, String>,
    pub statement: String,
}

impl Requirement {
    pub fn field(&self, name: &str) -> Option<&str> {
        self.fields.get(name).map(String::as_str)
    }

    pub fn status(&self) -> &str {
        self.field("Status").unwrap_or_default()
    }
}

#[derive(Debug, Clone)]
pub struct ParsedSpec {
    pub prefix: String,
    pub requirements: Vec<Requirement>,
    pub findings: Vec<Finding>,
}

pub struct Budget {
    pub metric: String,
    pub comparator: String,
    pub threshold: f64,
    pub unit: String,
    pub conditions: String,
}

pub fn split_list(value: Option<&str>) -> Vec<String> {
    value.unwrap_or_default().split(',').map(str::trim).filter(|item| !item.is_empty()).map(String::from).collect()
}

/// The module prefix of a requirement ID: everything before the final `-R<digits>`.
pub fn prefix_of(id: &str) -> &str {
    id.rfind("-R").map_or(id, |index| &id[..index])
}

/// A budget is `<metric> <comparator> <number> <unit>, <conditions>`. The
/// comma must be followed by a space, so `1,000 ms` is rejected instead of
/// read as 1.
pub fn parse_budget(text: &str) -> Option<Budget> {
    let found = pattern!(
        r"(?i)^(.+?)\s+(under|below|at most|within|over|above|at least)\s+([0-9]+(?:\.[0-9]+)?)\s*([^\s,]*)\s*,\s+(\S.*)$"
    )
    .captures(text.trim())?;
    Some(Budget {
        metric: found[1].to_string(),
        comparator: found[2].to_lowercase(),
        threshold: found[3].parse().ok()?,
        unit: found[4].to_string(),
        conditions: found[5].to_string(),
    })
}

/// The text that defines a requirement's meaning, used to tell whether it was edited.
pub fn fingerprint(req: &Requirement) -> String {
    let mut parts = vec![req.title.clone()];
    parts.extend(req.fields.iter().map(|(key, value)| format!("{key}={value}")));
    parts.push(req.statement.clone());
    pattern!(r"\s+").replace_all(&parts.join("\n"), " ").trim().to_string()
}

/// Parses a SPEC.md. Structure problems are reported as S1 findings (P5 for
/// budgets, S3 for malformed decision links); the requirements that could be
/// read are returned either way.
pub fn parse_spec(text: &str, file: &str) -> ParsedSpec {
    let mut findings = vec![];
    let mut requirements: Vec<Requirement> = vec![];
    let s1 = |message: String, line: Option<usize>, requirement: Option<&str>| {
        let finding = Finding::error("S1", message).file(file).line_opt(line);
        match requirement {
            Some(id) => finding.requirement(id),
            None => finding,
        }
    };

    let front = parse_frontmatter(text);
    let prefix = match front.as_ref().and_then(|front| front.data.get("prefix")) {
        Some(Value::Text(prefix)) => prefix.clone(),
        _ => String::new(),
    };
    if front.is_none() {
        findings.push(s1("SPEC.md must start with front matter that sets `prefix`".into(), Some(1), None));
    } else if !prefix_pattern().is_match(&prefix) {
        findings.push(s1(
            "front matter must set `prefix` to an upper-case module prefix such as ISSUES".into(),
            Some(1),
            None,
        ));
    }

    let body = front.as_ref().map_or(text, |front| front.body.as_str());
    let first_line = front.as_ref().map_or(1, |front| front.body_line);
    let mut current: Option<usize> = None;
    let mut open_field: Option<String> = None;
    let mut fenced = false;

    for (index, raw) in lines(body).into_iter().enumerate() {
        let line = raw.trim();
        let line_no = first_line + index;
        if line.starts_with("```") {
            fenced = !fenced;
            continue;
        }
        if fenced {
            continue;
        }
        if pattern!(r"^#{1,2}\s").is_match(line) {
            current = None;
            continue;
        }
        if line.starts_with("### ") {
            let heading = pattern!(r"^###\s+(\S+):\s+(\S.*)$").captures(line);
            match heading {
                Some(heading) if requirement_id().is_match(&heading[1]) => {
                    requirements.push(Requirement {
                        id: heading[1].to_string(),
                        title: heading[2].to_string(),
                        line: line_no,
                        fields: BTreeMap::new(),
                        statement: String::new(),
                    });
                    current = Some(requirements.len() - 1);
                    open_field = None;
                }
                _ => {
                    findings.push(s1(
                        "every `###` heading must be `### <PREFIX>-R<number>: <title>`".into(),
                        Some(line_no),
                        None,
                    ));
                    current = None;
                }
            }
            continue;
        }
        let Some(index) = current else { continue };
        let req = &mut requirements[index];

        if line.is_empty() {
            open_field = None;
            continue;
        }
        if let Some(field) = field_line().captures(line) {
            let name = &field[1];
            if !FIELDS.contains(&name) {
                findings.push(s1(
                    format!("unknown field `{name}` (expected one of {})", FIELDS.join(", ")),
                    Some(line_no),
                    Some(&req.id),
                ));
            } else if req.fields.contains_key(name) {
                findings.push(s1(format!("field `{name}` appears twice"), Some(line_no), Some(&req.id)));
            } else {
                req.fields.insert(name.to_string(), field[2].to_string());
                open_field = Some(name.to_string());
            }
            continue;
        }
        if let Some(open) = &open_field {
            let value = req.fields.get(open).cloned().unwrap_or_default();
            req.fields.insert(open.clone(), format!("{value} {line}").trim().to_string());
        } else {
            req.statement = format!("{}\n{line}", req.statement).trim().to_string();
        }
    }

    for req in &requirements {
        findings.extend(validate(req, file));
    }
    ParsedSpec { prefix, requirements, findings }
}

fn validate(req: &Requirement, file: &str) -> Vec<Finding> {
    let mut findings = vec![];
    let mut add = |rule: &str, message: String| {
        findings.push(Finding::error(rule, message).file(file).line(req.line).requirement(&req.id));
    };

    let personas = split_list(req.field("Persona"));
    if personas.is_empty() {
        add("S1", "missing `Persona`".into());
    }
    for persona in &personas {
        if !persona_id().is_match(persona) {
            add("S1", format!("`{persona}` is not a persona ID"));
        }
    }
    if req.field("Outcome").unwrap_or_default().is_empty() {
        add("S1", "missing `Outcome`".into());
    }
    let kind = req.field("Kind");
    if kind != Some("behavior") && kind != Some("performance") {
        add("S1", "`Kind` must be `behavior` or `performance`".into());
    }
    if req.status() != "active" && req.status() != "proposed" {
        add("S1", "`Status` must be `active` or `proposed`".into());
    }
    if let Some(overridable) = req.field("Overridable") {
        if overridable != "yes" && overridable != "no" {
            add("S1", "`Overridable` must be `yes` or `no`".into());
        }
    }
    if kind == Some("behavior") && req.statement.is_empty() {
        add("S1", "missing a statement below the fields".into());
    }
    if kind == Some("performance") {
        match req.field("Budget") {
            None | Some("") => add("P5", "a performance requirement needs a `Budget`".into()),
            Some(budget) if parse_budget(budget).is_none() => add(
                "P5",
                "`Budget` must read `<metric> under <number> <unit>, <conditions>`, e.g. `p95 response under 300 ms, 50 concurrent users`"
                    .into(),
            ),
            Some(_) => {}
        }
    }
    for link in split_list(req.field("Why")) {
        if !adr_id().is_match(&link) {
            add("S3", format!("`Why` entry `{link}` is not a decision record ID such as ADR-0007"));
        }
    }
    findings
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn budgets_parse_only_in_the_stated_shape() {
        let budget = parse_budget("p95 response under 300 ms, 50 concurrent users").unwrap();
        assert_eq!(
            (budget.metric.as_str(), budget.comparator.as_str(), budget.threshold, budget.unit.as_str()),
            ("p95 response", "under", 300.0, "ms")
        );
        assert_eq!(budget.conditions, "50 concurrent users");
        assert!(parse_budget("wall time Under 1.5 s, one run").is_some());
        assert!(parse_budget("p95 under 1,000 ms, 50 users").is_none());
        assert!(parse_budget("fast").is_none());
    }

    #[test]
    fn fenced_headings_are_not_requirements() {
        let spec = "---\nprefix: A\n---\n## S\n\n```\n### A-R002: not real\n```\n### A-R001: Real\n**Persona:** U\n**Outcome:** x\n  continued\n**Kind:** behavior\n**Status:** active\n\nIt does.\n";
        let parsed = parse_spec(spec, "SPEC.md");
        assert_eq!(parsed.requirements.len(), 1);
        assert_eq!(parsed.requirements[0].line, 9);
        assert_eq!(parsed.requirements[0].field("Outcome"), Some("x continued"));
        assert!(parsed.findings.is_empty(), "{:?}", parsed.findings);
    }
}
