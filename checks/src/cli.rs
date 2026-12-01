//! `vias check`: argument parsing and output.

use std::path::{Path, PathBuf};

use serde_json::json;

use crate::load::load_repo;
use crate::repo::{Finding, Level};
use crate::rules::boundaries::check_boundaries;
use crate::rules::catalog::check_catalog;
use crate::rules::changes::{check_changes, git};
use crate::rules::drift::check_drift;
use crate::rules::proof::check_proof;
use crate::rules::spec::check_spec;

/// The check commands, in the order they run. `all` runs every one. The
/// builder's MCP server offers exactly these, so this is the only list.
pub const COMMANDS: [&str; 6] = ["spec", "boundaries", "proof", "changes", "drift", "catalog"];
const OPTIONS: [&str; 5] = ["--root", "--base", "--upstream", "--reports", "--format"];

pub const USAGE: &str = "usage: vias check <command...> [options]

commands
  spec         spec and persona format (S1-S3, P5, U1, U2)
  boundaries   tier-boundary lint (B1-B3)
  proof        requirement-to-test tags, from JUnit reports (P1-P3)
  changes      change file and its declared spec impact (C1, C2)
  drift        in a fork of an app: edits to upstream files and their records (D1-D3)
  catalog      catalog entries: fields, pins, access, licenses, forks (E1-E5)
  all          everything above

options
  --base <ref>      branch or commit that `changes` compares against (default: origin/main, then main)
  --upstream <ref>  what `drift` compares a fork against (default: upstream/main, when .customizations/ exists)
  --reports <dir>   where `proof` looks for JUnit XML, inside the root (default: .reports/junit)
  --format <fmt>    text (default) or json
  --root <dir>      repository root (default: the current directory when it has a SPEC.md, else the top of the git repository it is in, else the current directory)
";

pub struct RunResult {
    pub code: i32,
    pub stdout: String,
}

/// The root the checks run on when `--root` is not given: an app's own
/// repository has a SPEC.md at its root; the platform repository does not, so
/// the top of the git working tree it is in.
pub fn default_root(cwd: &Path) -> PathBuf {
    if cwd.join("SPEC.md").is_file() {
        return cwd.to_path_buf();
    }
    git(cwd, &["rev-parse", "--show-toplevel"])
        .map(|top| PathBuf::from(top.trim()))
        .filter(|top| !top.as_os_str().is_empty())
        .unwrap_or_else(|| cwd.to_path_buf())
}

/// An absolute path with `.` segments removed.
pub fn absolute(path: &Path) -> PathBuf {
    std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf()).components().collect()
}

fn location(finding: &Finding) -> String {
    match (&finding.file, finding.line) {
        (Some(file), Some(line)) => format!("{file}:{line}"),
        (Some(file), None) => file.clone(),
        _ => String::new(),
    }
}

/// Runs the checks. Exit code 0 is a pass, 1 means at least one error, 2 is a usage mistake.
pub fn run(argv: &[String], default_root: &Path) -> RunResult {
    let mut commands: Vec<&str> = vec![];
    let mut options: std::collections::HashMap<&str, &str> = std::collections::HashMap::new();
    let mut i = 0;
    while i < argv.len() {
        let arg = argv[i].as_str();
        if OPTIONS.contains(&arg) && i + 1 < argv.len() {
            options.insert(arg, &argv[i + 1]);
            i += 1;
        } else if arg == "all" {
            commands.extend(COMMANDS);
        } else if let Some(command) = COMMANDS.iter().find(|command| **command == arg) {
            commands.push(command);
        } else {
            return RunResult { code: 2, stdout: format!("unknown argument: {arg}\n\n{USAGE}") };
        }
        i += 1;
    }
    let format = options.get("--format").copied().unwrap_or("text");
    if commands.is_empty() || !["text", "json"].contains(&format) {
        return RunResult { code: 2, stdout: USAGE.to_string() };
    }

    let root = options.get("--root").map_or_else(|| default_root.to_path_buf(), PathBuf::from);
    let repo = load_repo(&absolute(&root));
    let ran: Vec<&str> = COMMANDS.into_iter().filter(|command| commands.contains(command)).collect();
    let mut findings: Vec<Finding> = vec![];
    let mut skipped: Vec<(&str, String)> = vec![];

    for &command in &ran {
        let outcome = match command {
            "spec" => check_spec(&repo).into(),
            "boundaries" => check_boundaries(&repo).into(),
            "proof" => check_proof(&repo, options.get("--reports").copied().unwrap_or(".reports/junit")).into(),
            "changes" => check_changes(&repo, options.get("--base").copied()),
            "drift" => check_drift(&repo, options.get("--upstream").copied()),
            _ => check_catalog(&repo).into(),
        };
        findings.extend(outcome.findings);
        if let Some(reason) = outcome.skipped {
            skipped.push((command, reason));
        }
    }

    let errors = findings.iter().filter(|finding| finding.level == Level::Error).count();
    let warnings = findings.len() - errors;
    let code = if errors > 0 { 1 } else { 0 };

    if format == "json" {
        let report = json!({
            "ok": errors == 0,
            "errors": errors,
            "warnings": warnings,
            "ran": ran,
            "skipped": skipped.iter().map(|(command, reason)| json!({ "command": command, "reason": reason })).collect::<Vec<_>>(),
            "findings": findings.iter().map(Finding::to_json).collect::<Vec<_>>(),
        });
        return RunResult { code, stdout: format!("{}\n", serde_json::to_string_pretty(&report).unwrap_or_default()) };
    }
    let mut lines: Vec<String> = findings
        .iter()
        .map(|finding| {
            let level = if finding.level == Level::Error { "error" } else { "warning" };
            [
                level,
                &finding.rule,
                &location(finding),
                finding.requirement.as_deref().unwrap_or_default(),
                &finding.message,
            ]
            .into_iter()
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join("  ")
        })
        .collect();
    for (command, reason) in &skipped {
        lines.push(format!("skipped  {command}: {reason}"));
    }
    lines.push(format!(
        "{}: {errors} error(s), {warnings} warning(s) from {}",
        if errors == 0 { "pass" } else { "fail" },
        ran.join(", ")
    ));
    RunResult { code, stdout: format!("{}\n", lines.join("\n")) }
}

impl From<Vec<Finding>> for crate::rules::Outcome {
    fn from(findings: Vec<Finding>) -> Self {
        crate::rules::Outcome { findings, skipped: None }
    }
}
