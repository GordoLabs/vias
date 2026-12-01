//! Rules P1 to P3: every active requirement is proven by a test that ran and
//! passed, and every requirement tag and golden test points at a requirement.
//! Reads JUnit XML reports, so it only counts tests that actually ran.

use std::collections::HashSet;

use crate::junit::{Status, TestCase, parse_junit};
use crate::load::Repo;
use crate::repo::{Finding, read, walk};

fn is_golden(test: &TestCase) -> bool {
    let class_path = test.classname.as_deref().unwrap_or_default().replace('.', "/");
    let file_path = test.file.as_deref().unwrap_or_default().replace('\\', "/");
    file_path.contains("tests/golden") || class_path.contains("tests/golden")
}

pub fn check_proof(repo: &Repo, reports_dir: &str) -> Vec<Finding> {
    let mut findings = vec![];
    let reports: Vec<String> =
        walk(&repo.root, reports_dir).into_iter().filter(|file| file.ends_with(".xml")).collect();

    if reports.is_empty() {
        if repo.requirements().any(|(req, _)| req.status() == "active") {
            findings
                .push(Finding::error("P1", format!("no JUnit reports found under {reports_dir}; run the tests first")));
        }
        return findings;
    }

    let tests: Vec<TestCase> =
        reports.iter().flat_map(|report| parse_junit(&read(&repo.root, report).unwrap_or_default(), report)).collect();
    let known: HashSet<&str> = repo.requirements().map(|(req, _)| req.id.as_str()).collect();

    for (req, spec) in repo.requirements() {
        if req.status() != "active" {
            continue;
        }
        let tagged: Vec<&TestCase> = tests.iter().filter(|test| test.tags.contains(&req.id)).collect();
        if tagged.iter().any(|test| test.status == Status::Passed) {
            continue;
        }
        let message = if tagged.is_empty() {
            format!("no test is tagged [{}]", req.id)
        } else {
            format!("{} test(s) tagged [{}], but none ran and passed", tagged.len(), req.id)
        };
        findings.push(Finding::error("P1", message).file(&spec.file).line(req.line).requirement(&req.id));
    }

    for test in &tests {
        let file = test.file.clone().unwrap_or_else(|| test.report.clone());
        for tag in &test.tags {
            if known.contains(tag.as_str()) {
                continue;
            }
            findings.push(
                Finding::error(
                    "P2",
                    format!("test \"{}\" is tagged with a requirement that does not exist", test.name),
                )
                .file(&file)
                .requirement(tag),
            );
        }
        if is_golden(test) && test.tags.is_empty() {
            findings.push(
                Finding::error("P3", format!("golden test \"{}\" carries no requirement tag", test.name)).file(&file),
            );
        }
    }
    findings
}
