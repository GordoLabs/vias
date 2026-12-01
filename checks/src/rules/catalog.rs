//! Rules E1 to E5: every catalog entry is well formed, pinned, licensed and
//! explained (ADR-0008).

use std::collections::HashMap;

use crate::frontmatter::parse_frontmatter;
use crate::load::Repo;
use crate::pattern;
use crate::repo::{Finding, list, read};

/// Where catalog entries live, one file per entry.
pub const CATALOG_DIR: &str = "catalog/entries";

const REQUIRED: [&str; 7] = ["id", "kind", "origin", "repository", "pin", "license", "access"];

const CLOSED: [(&str, &[&str]); 7] = [
    ("kind", &["platform", "app", "library", "tool", "service"]),
    ("origin", &["ours", "open-source"]),
    ("relationship", &["use", "contribute", "fork"]),
    ("agreement", &["none", "cla", "dco"]),
    ("cla-signed", &["yes", "no"]),
    ("bot-sign-off", &["yes", "no"]),
    ("automated", &["allowed", "disclosed", "forbidden", "unknown"]),
];

/// The catalog requirement each rule proves.
fn requirement(rule: &str) -> &'static str {
    match rule {
        "E1" => "CATALOG-R002",
        "E2" => "CATALOG-R003",
        "E3" => "CATALOG-R004",
        "E4" => "CATALOG-R005",
        _ => "CATALOG-R006",
    }
}

pub const LICENSE_ALLOW_LIST: [&str; 7] =
    ["MIT", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "ISC", "PostgreSQL", "FSL-1.1-ALv2"];

/// A full commit hash, or a tag that carries a version number such as `v1.7.29` or `REL_16_4`.
pub fn is_pin(pin: &str) -> bool {
    pattern!("^[0-9a-f]{40}$").is_match(pin) || pattern!("[0-9]+[._][0-9]+").is_match(pin)
}

pub fn check_catalog(repo: &Repo) -> Vec<Finding> {
    let mut findings = vec![];
    let mut owners: HashMap<String, String> = HashMap::new();

    for name in list(&repo.root, CATALOG_DIR) {
        if !name.ends_with(".md") {
            continue;
        }
        let file = format!("{CATALOG_DIR}/{name}");
        let mut add = |rule: &str, message: String| {
            findings.push(Finding::error(rule, message).file(&file).line(1).requirement(requirement(rule)));
        };

        let Some(parsed) = parse_frontmatter(&read(&repo.root, &file).unwrap_or_default()) else {
            add("E1", "entry has no front matter".into());
            continue;
        };
        let field = |key: &str| parsed.text(key);
        let why: Vec<String> = parsed.list("why").into_iter().filter(|link| !link.is_empty()).collect();

        for key in REQUIRED {
            if field(key).is_empty() {
                add("E1", format!("entry has no `{key}`"));
            }
        }
        for (key, allowed) in CLOSED {
            let value = field(key);
            if !value.is_empty() && !allowed.contains(&value.as_str()) {
                add("E1", format!("`{key}` is `{value}`; expected one of {}", allowed.join(", ")));
            }
        }

        let id = field("id");
        if !id.is_empty() {
            if format!("{id}.md") != name {
                add("E1", format!("`id` is `{id}` but the file is {name}"));
            }
            if let Some(owner) = owners.get(&id) {
                add("E1", format!("`id` `{id}` is already used by {owner}"));
            } else {
                owners.insert(id.clone(), file.clone());
            }
        }

        let relationship = field("relationship");
        if field("origin") == "open-source" && relationship.is_empty() {
            add("E1", "an open source entry needs a `relationship`".into());
        }
        if field("origin") == "ours" && !relationship.is_empty() {
            add("E1", "an entry of ours has no `relationship`".into());
        }
        if (relationship == "contribute" || relationship == "fork") && field("fork").is_empty() {
            add("E1", format!("a `{relationship}` entry needs a `fork` repository"));
        }
        for link in &why {
            if !pattern!("^ADR-[0-9]{4}$").is_match(link) {
                add("E1", format!("`why` entry `{link}` is not a decision record ID"));
            } else if !repo.adrs.contains(link) {
                add("E1", format!("`why` points at {link}, which is not in docs/adr"));
            }
        }

        let pin = field("pin");
        if !pin.is_empty() && !is_pin(&pin) {
            add("E2", format!("pin `{pin}` is neither a full commit hash nor a version tag"));
        }

        let access = field("access");
        if !access.is_empty() && access != "public" && access != "granted" {
            add("E3", format!("`access` is `{access}`; expected public or granted"));
        }

        let license = field("license");
        if !license.is_empty() && !LICENSE_ALLOW_LIST.contains(&license.as_str()) && why.is_empty() {
            add(
                "E4",
                format!("license `{license}` is not on the allow-list, and no decision record accepts it in `why`"),
            );
        }

        if relationship == "fork" && why.is_empty() {
            add("E5", "a `fork` entry needs a decision record in `why` saying why".into());
        }
    }
    findings
}
