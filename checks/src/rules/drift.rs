//! The fork rules. D1: every upstream file the fork changed or deleted is
//! listed in a record. D2: an edit to upstream's `internal/` code is called
//! out. D3: records are well formed and list only files that still differ.

use std::path::Path;

use super::Outcome;
use super::changes::{changed_files, git};
use crate::frontmatter::parse_frontmatter;
use crate::load::Repo;
use crate::repo::{Finding, is_dir, list, path, read};
use crate::{posix, regex};

/// A repository is a fork of an app when it has this directory.
pub const RECORDS_DIR: &str = ".customizations";
pub const DEFAULT_UPSTREAM: &str = "upstream/main";

/// Regenerated, never merged by hand, so a difference from upstream needs no record.
const LOCKFILES: [&str; 7] =
    ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "uv.lock", "poetry.lock", "go.sum", "gradle.lockfile"];

/// One file under `.customizations/`: why the fork edited upstream's files and how to redo the edit.
pub struct CustomizationRecord {
    pub file: String,
    /// Repo-relative paths; one ending in `/` covers everything under it.
    pub files: Vec<String>,
    pub requirements: Vec<String>,
    pub why: String,
    pub reapply: String,
}

pub fn covers(entry: &str, path: &str) -> bool {
    entry == path || (entry.ends_with('/') && path.starts_with(entry))
}

fn field(body: &str, name: &str) -> String {
    regex(&format!(r"(?mR)^\*\*{name}:\*\*[ \t]*(\S.*)$"))
        .captures(body)
        .map(|found| found[1].trim().to_string())
        .unwrap_or_default()
}

/// Reads every record, reporting the malformed ones under rule D3.
pub fn load_records(root: &Path) -> (Vec<CustomizationRecord>, Vec<Finding>) {
    let mut records = vec![];
    let mut findings = vec![];
    for name in list(root, RECORDS_DIR) {
        if !name.ends_with(".md") || name == "README.md" {
            continue;
        }
        let file = format!("{RECORDS_DIR}/{name}");
        let d3 = |message: &str| Finding::error("D3", message).file(&file);
        let Some(front) = parse_frontmatter(&read(root, &file).unwrap_or_default()) else {
            findings.push(d3("customization record must start with front matter that sets `files`"));
            continue;
        };
        let record = CustomizationRecord {
            file: file.clone(),
            files: front.list("files").iter().map(|path| posix::normalize(path)).collect(),
            requirements: front.list("requirements"),
            why: field(&front.body, "Why"),
            reapply: field(&front.body, "Reapply"),
        };
        if record.files.is_empty() {
            findings.push(d3("missing `files`"));
        }
        if record.why.is_empty() {
            findings.push(d3("missing a `**Why:**` line"));
        }
        if record.reapply.is_empty() {
            findings.push(d3("missing a `**Reapply:**` line"));
        }
        records.push(record);
    }
    (records, findings)
}

pub fn check_drift(repo: &Repo, upstream: Option<&str>) -> Outcome {
    let root = repo.root.as_path();
    if upstream.is_none() && !is_dir(&path(root, RECORDS_DIR)) {
        return Outcome::default();
    }
    let reference = upstream.unwrap_or(DEFAULT_UPSTREAM);
    if git(root, &["rev-parse", "--verify", "--quiet", &format!("{reference}^{{commit}}")]).is_none() {
        return Outcome::skipped(format!(
            "no upstream ref `{reference}`: add the app's repository as the `upstream` remote and fetch it, or pass --upstream <ref>"
        ));
    }
    let base =
        git(root, &["merge-base", "HEAD", reference]).map(|out| out.trim().to_string()).filter(|out| !out.is_empty());
    let Some(base) = base else {
        return Outcome::skipped(format!("this branch shares no history with `{reference}`"));
    };

    let (records, mut findings) = load_records(root);
    let mut edited: Vec<String> = changed_files(root, &base)
        .into_iter()
        .filter(|(path, status)| {
            *status != 'A'
                && !path.starts_with(&format!("{RECORDS_DIR}/"))
                && !LOCKFILES.contains(&posix::basename(path))
        })
        .map(|(path, _)| path)
        .collect();
    edited.sort();

    for path in &edited {
        let recorded = records.iter().any(|record| record.files.iter().any(|entry| covers(entry, path)));
        if !recorded {
            findings.push(
                Finding::error(
                    "D1",
                    format!(
                        "this upstream file differs from {reference} and no record in {RECORDS_DIR}/ lists it; a later merge will not know why or how to keep the change"
                    ),
                )
                .file(path),
            );
        }
        if path.split('/').any(|part| part == "internal") {
            findings.push(
                Finding::warning(
                    "D2",
                    "this edits the app's internal code, which upstream may change at any time; expect conflicts, and ask upstream for an extension point",
                )
                .file(path),
            );
        }
    }
    for record in &records {
        for entry in &record.files {
            if !edited.iter().any(|path| covers(entry, path)) {
                findings.push(
                    Finding::error(
                        "D3",
                        format!(
                            "lists `{entry}`, which no longer differs from {reference}; remove the entry, or the record if nothing is left"
                        ),
                    )
                    .file(&record.file),
                );
            }
        }
    }
    Outcome { findings, skipped: None }
}
