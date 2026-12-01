//! Rules C1 and C2: every change adds one change file, and what it declares
//! matches what happened to the requirements in each SPEC.md.

use std::collections::HashMap;
use std::path::Path;
use std::process::{Command, Stdio};

use super::Outcome;
use crate::frontmatter::parse_frontmatter;
use crate::load::Repo;
use crate::pattern;
use crate::repo::{Finding, read};
use crate::spec::{Requirement, fingerprint, parse_spec, requirement_id};

const IMPACTS: [&str; 5] = ["none", "editorial", "adds", "updates", "removes"];

/// Runs git in the repository, returning its output, or None when it fails.
pub fn git(root: &Path, args: &[&str]) -> Option<String> {
    let output =
        Command::new("git").args(args).current_dir(root).stdin(Stdio::null()).stderr(Stdio::null()).output().ok()?;
    output.status.success().then(|| String::from_utf8_lossy(&output.stdout).into_owned())
}

/// Paths that differ between the merge base and the working tree, with `A`,
/// `M` or `D`, in the order git reports them.
pub fn changed_files(root: &Path, merge_base: &str) -> Vec<(String, char)> {
    let mut changed: Vec<(String, char)> = vec![];
    let mut set = |path: &str, status: char| match changed.iter_mut().find(|(known, _)| known == path) {
        Some(entry) => entry.1 = status,
        None => changed.push((path.to_string(), status)),
    };
    let diff =
        git(root, &["diff", "--name-status", "--no-renames", "--relative", "-z", merge_base]).unwrap_or_default();
    let parts: Vec<&str> = diff.split('\0').collect();
    let mut i = 0;
    while i + 1 < parts.len() {
        set(parts[i + 1], parts[i].chars().next().unwrap_or('M'));
        i += 2;
    }
    let untracked = git(root, &["ls-files", "--others", "--exclude-standard", "-z"]).unwrap_or_default();
    for path in untracked.split('\0').filter(|path| !path.is_empty()) {
        set(path, 'A');
    }
    changed
}

struct Declaration {
    file: String,
    impacts: Vec<String>,
    requirements: Vec<String>,
}

fn by_id(text: Option<&str>, file: &str) -> HashMap<String, Requirement> {
    text.map(|text| parse_spec(text, file).requirements)
        .unwrap_or_default()
        .into_iter()
        .map(|req| (req.id.clone(), req))
        .collect()
}

/// Rule C1: the change adds exactly one change file with a valid declaration.
fn read_declaration(repo: &Repo, changed: &[(String, char)], findings: &mut Vec<Finding>) -> Option<Declaration> {
    let added: Vec<&str> = changed
        .iter()
        .filter(|(path, status)| *status == 'A' && pattern!(r"^\.changes/[^/]+\.md$").is_match(path))
        .map(|(path, _)| path.as_str())
        .collect();
    if added.len() != 1 {
        let message = if added.is_empty() {
            "the change adds no change file under .changes/".to_string()
        } else {
            format!("the change adds {} change files ({}); expected exactly one", added.len(), added.join(", "))
        };
        findings.push(Finding::error("C1", message));
        return None;
    }

    let file = added[0].to_string();
    let before = findings.len();
    let c1 = |message: String| Finding::error("C1", message).file(&file);
    let Some(front) = parse_frontmatter(&read(&repo.root, &file).unwrap_or_default()) else {
        findings.push(c1("change file must start with front matter that sets `spec-impact`".into()));
        return None;
    };
    let impacts = front.list("spec-impact");
    let requirements = front.list("requirements");
    if impacts.is_empty() {
        findings.push(c1("missing `spec-impact`".into()));
    }
    for impact in &impacts {
        if !IMPACTS.contains(&impact.as_str()) {
            findings.push(c1(format!("`spec-impact: {impact}` is not one of {}", IMPACTS.join(", "))));
        }
    }
    if impacts.len() > 1 && impacts.iter().any(|impact| impact == "none" || impact == "editorial") {
        findings.push(c1("`none` and `editorial` cannot be combined with another spec-impact".into()));
    }
    for id in &requirements {
        if !requirement_id().is_match(id) {
            findings.push(c1(format!("`{id}` in `requirements` is not a requirement ID")));
        }
    }
    if front.body.trim().is_empty() {
        findings.push(c1("change file needs a one-line description below the front matter".into()));
    }
    (findings.len() == before).then_some(Declaration { file, impacts, requirements })
}

fn push_unique(ids: &mut Vec<String>, id: &str) {
    if !ids.iter().any(|known| known == id) {
        ids.push(id.to_string());
    }
}

/// Rule C2: the declaration matches what happened to the requirements in each SPEC.md.
fn compare_to_diff(
    repo: &Repo,
    merge_base: &str,
    changed: &[(String, char)],
    declared: &Declaration,
    findings: &mut Vec<Finding>,
) {
    let mut added = vec![];
    let mut edited = vec![];
    let mut removed = vec![];

    for (path, status) in changed {
        let is_spec = repo.specs.iter().any(|spec| &spec.file == path)
            || pattern!(r"^((core|packs|tenants)/[^/]+|checks|mcp|builder)/SPEC\.md$").is_match(path);
        if !is_spec {
            continue;
        }
        let base_text =
            if *status == 'A' { None } else { git(&repo.root, &["show", &format!("{merge_base}:./{path}")]) };
        let head_text = if *status == 'D' { None } else { read(&repo.root, path) };
        let base = by_id(base_text.as_deref(), path);
        let head_spec = head_text.as_deref().map(|text| parse_spec(text, path).requirements).unwrap_or_default();
        for req in &head_spec {
            match base.get(&req.id) {
                None => push_unique(&mut added, &req.id),
                Some(previous) if fingerprint(previous) != fingerprint(req) => push_unique(&mut edited, &req.id),
                Some(_) => {}
            }
        }
        let head: HashMap<&str, ()> = head_spec.iter().map(|req| (req.id.as_str(), ())).collect();
        let base_spec = base_text.as_deref().map(|text| parse_spec(text, path).requirements).unwrap_or_default();
        for req in &base_spec {
            if !head.contains_key(req.id.as_str()) {
                push_unique(&mut removed, &req.id);
            }
        }
    }

    let c2 = |message: String| Finding::error("C2", message).file(&declared.file);
    let has = |impact: &str| declared.impacts.iter().any(|declared| declared == impact);
    // Wording changed, meaning did not: edits are expected, adds and removes are not.
    let edit_impact = if has("editorial") { "editorial" } else { "updates" };
    let actual: [(&str, &Vec<String>, &str); 3] =
        [("adds", &added, "added to"), (edit_impact, &edited, "edited in"), ("removes", &removed, "deleted from")];

    for (impact, ids, verb) in actual {
        if !ids.is_empty() && !has(impact) {
            let hint = if has("none") || has("editorial") { String::new() } else { format!("; add `{impact}`") };
            findings.push(c2(format!(
                "{} {} {verb} SPEC.md, but spec-impact is `{}`{hint}",
                ids.join(", "),
                if ids.len() == 1 { "was" } else { "were" },
                declared.impacts.join(", ")
            )));
        }
        if ids.is_empty() && has(impact) && impact != "editorial" {
            findings.push(c2(format!("spec-impact declares `{impact}`, but no requirement was {verb} a SPEC.md")));
        }
    }

    let mut touched = vec![];
    for id in added.iter().chain(&edited).chain(&removed) {
        push_unique(&mut touched, id);
    }
    for id in &touched {
        if !declared.requirements.contains(id) {
            findings.push(c2("changed in SPEC.md but not listed under `requirements`".into()).requirement(id));
        }
    }
    let mut listed = vec![];
    for id in &declared.requirements {
        push_unique(&mut listed, id);
    }
    for id in &listed {
        if !touched.contains(id) {
            findings.push(c2("listed under `requirements` but not changed in any SPEC.md".into()).requirement(id));
        }
    }
}

/// Compares the working tree against the point where it branched from
/// `base`. With no explicit base it tries origin/main, then main, and skips
/// when there is nothing to compare against.
pub fn check_changes(repo: &Repo, base: Option<&str>) -> Outcome {
    let root = repo.root.as_path();
    if git(root, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_none() {
        return Outcome::skipped("no commits yet, so there is no base to compare against");
    }
    let candidates: Vec<&str> = match base {
        Some(base) => vec![base],
        None => vec!["origin/main", "main"],
    };
    let resolved = candidates.into_iter().find(|reference| {
        git(root, &["rev-parse", "--verify", "--quiet", &format!("{reference}^{{commit}}")]).is_some()
    });
    let merge_base = resolved
        .and_then(|reference| git(root, &["merge-base", reference, "HEAD"]))
        .map(|out| out.trim().to_string())
        .filter(|out| !out.is_empty());
    let Some(merge_base) = merge_base else {
        let Some(base) = base else { return Outcome::skipped("no base branch found (tried origin/main, main)") };
        return Outcome {
            findings: vec![Finding::error(
                "C1",
                format!("cannot compare against base `{base}`: not a commit that shares history with HEAD"),
            )],
            skipped: None,
        };
    };

    let changed = changed_files(root, &merge_base);
    if changed.is_empty() {
        return Outcome::skipped(format!("no changes relative to {}", resolved.unwrap_or_default()));
    }
    let mut findings = vec![];
    if let Some(declared) = read_declaration(repo, &changed, &mut findings) {
        compare_to_diff(repo, &merge_base, &changed, &declared, &mut findings);
    }
    Outcome { findings, skipped: None }
}
