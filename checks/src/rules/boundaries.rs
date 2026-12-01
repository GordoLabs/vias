//! The tier-boundary lint, the same placement rules in every language: B1 a
//! lower tier never imports a higher one, B2 tenants never import each
//! other, B3 no module imports another module's `internal/` code. Imports are
//! found with regular expressions: good enough to place a dependency, with no
//! per-language toolchain (ADR-0002).

use std::collections::HashSet;

use regex::{Captures, Regex};

use crate::load::Repo;
use crate::repo::{Finding, Module, TIER_DIRS, Tier, line_at, read, walk};
use crate::{pattern, posix};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Language {
    Js,
    Py,
    Go,
    Java,
}

fn language(file: &str) -> Option<Language> {
    match posix::extname(file) {
        ".ts" | ".tsx" | ".mts" | ".cts" | ".js" | ".jsx" | ".mjs" | ".cjs" => Some(Language::Js),
        ".py" => Some(Language::Py),
        ".go" => Some(Language::Go),
        ".java" => Some(Language::Java),
        _ => None,
    }
}

fn rank(tier: Tier) -> u8 {
    match tier {
        Tier::Core => 0,
        Tier::Pack => 1,
        Tier::App => 2,
        Tier::Tenant => 3,
        Tier::Tool => 4,
    }
}

pub struct Import {
    pub specifier: String,
    pub line: usize,
}

pub fn extract_imports(language: Language, text: &str) -> Vec<Import> {
    let mut imports = vec![];
    let mut collect = |pattern: &Regex, pick: &dyn Fn(&Captures) -> Vec<String>| {
        for found in pattern.captures_iter(text) {
            let line = line_at(text, found.get(0).map_or(0, |whole| whole.start()));
            for specifier in pick(&found) {
                imports.push(Import { specifier, line });
            }
        }
    };
    let first = |found: &Captures| vec![found[1].to_string()];

    match language {
        Language::Js => {
            collect(pattern!(r#"\bfrom\s*["']([^"'\n]+)["']"#), &first);
            collect(pattern!(r#"\bimport\s*["']([^"'\n]+)["']"#), &first);
            collect(pattern!(r#"\b(?:import|require)\s*\(\s*["']([^"'\n]+)["']\s*\)"#), &first);
        }
        Language::Py => {
            collect(pattern!(r"(?m)^[ \t]*from[ \t]+(\.*[A-Za-z0-9_.]*)[ \t]+import\b"), &first);
            collect(pattern!(r"(?m)^[ \t]*import[ \t]+([^\n#]+)"), &|found| {
                found[1].split(',').map(|part| part.split_whitespace().next().unwrap_or_default().to_string()).collect()
            });
        }
        Language::Go => {
            collect(pattern!(r#"(?m)^[ \t]*import[ \t]+(?:[A-Za-z0-9_.]+[ \t]+)?"([^"\n]+)""#), &first);
            collect(pattern!(r"(?m)^[ \t]*import[ \t]*\(((?s:.)*?)\)"), &|found| {
                pattern!(r#""([^"\n]+)""#).captures_iter(&found[1]).map(|inner| inner[1].to_string()).collect()
            });
        }
        Language::Java => {
            collect(pattern!(r"(?m)^[ \t]*import[ \t]+(?:static[ \t]+)?([A-Za-z0-9_.]+?)(?:\.\*)?[ \t]*;"), &first);
        }
    }
    imports.retain(|item| !item.specifier.is_empty());
    imports
}

struct Context {
    module_dirs: HashSet<String>,
    /// npm package name to repo-relative directory, for packages inside the tiers.
    packages: Vec<(String, String)>,
}

/// Looks for `core/<module>`, `packs/<module>` or `tenants/<module>` inside a package or module path.
fn find_tier_path(path: &str, context: &Context) -> Option<String> {
    let parts: Vec<&str> = path.split('/').collect();
    for i in 0..parts.len().saturating_sub(1) {
        if TIER_DIRS.iter().any(|(dir, _)| *dir == parts[i])
            && context.module_dirs.contains(&format!("{}/{}", parts[i], parts[i + 1]))
        {
            return Some(parts[i..].join("/"));
        }
    }
    None
}

/// Turns an import specifier into a repo-relative path, or None when it points outside the tiers.
fn resolve_import(language: Language, specifier: &str, file: &str, context: &Context) -> Option<String> {
    let here = posix::dirname(file);
    match language {
        Language::Js => {
            if specifier.starts_with('.') {
                return Some(posix::join(&[&here, specifier]));
            }
            context.packages.iter().find_map(|(name, dir)| {
                let rest = specifier.strip_prefix(name.as_str())?;
                (rest.is_empty() || rest.starts_with('/')).then(|| format!("{dir}{rest}"))
            })
        }
        Language::Py if specifier.starts_with('.') => {
            let dots = specifier.len() - specifier.trim_start_matches('.').len();
            let up = "../".repeat(dots - 1);
            let rest = specifier[dots..].replace('.', "/");
            Some(posix::join(&[&here, &up, &rest]))
        }
        Language::Go => find_tier_path(specifier, context),
        _ => find_tier_path(&specifier.replace('.', "/"), context),
    }
}

fn module_at<'a>(path: &str, modules: &[&'a Module]) -> Option<&'a Module> {
    modules
        .iter()
        .find(|module| {
            path == module.dir || path.strip_prefix(module.dir.as_str()).is_some_and(|rest| rest.starts_with('/'))
        })
        .copied()
}

pub fn check_boundaries(repo: &Repo) -> Vec<Finding> {
    let mut findings = vec![];
    let modules: Vec<&Module> = repo.modules.iter().filter(|module| module.tier != Tier::Tool).collect();
    let mut context =
        Context { module_dirs: modules.iter().map(|module| module.dir.clone()).collect(), packages: vec![] };
    let files: Vec<String> = TIER_DIRS.iter().flat_map(|(dir, _)| walk(&repo.root, dir)).collect();

    for file in &files {
        if posix::basename(file) != "package.json" {
            continue;
        }
        // An unreadable package.json cannot name a package to import.
        let parsed: Option<serde_json::Value> =
            serde_json::from_str(&read(&repo.root, file).unwrap_or("{}".into())).ok();
        if let Some(name) = parsed.as_ref().and_then(|json| json.get("name")).and_then(|name| name.as_str()) {
            context.packages.push((name.to_string(), posix::dirname(file)));
        }
    }
    // Longest name first, so `@org/a-b` wins over `@org/a`.
    context.packages.sort_by_key(|(name, _)| std::cmp::Reverse(name.len()));

    for file in &files {
        let (Some(language), Some(source)) = (language(file), module_at(file, &modules)) else { continue };
        let text = read(&repo.root, file).unwrap_or_default();
        for item in extract_imports(language, &text) {
            let Some(target_path) = resolve_import(language, &item.specifier, file, &context) else { continue };
            let Some(target) = module_at(&target_path, &modules) else { continue };
            if target.dir == source.dir {
                continue;
            }
            let mut add = |rule: &str, message: String| {
                findings.push(
                    Finding::error(rule, format!("{message} (import \"{}\")", item.specifier))
                        .file(file)
                        .line(item.line),
                );
            };
            if rank(source.tier) < rank(target.tier) {
                add(
                    "B1",
                    format!(
                        "{} is {} tier and must not import {}, a {}",
                        source.dir,
                        source.tier.as_str(),
                        target.dir,
                        target.tier.as_str()
                    ),
                );
            }
            if source.tier == Tier::Tenant && target.tier == Tier::Tenant {
                add("B2", format!("tenant {} must not import tenant {}", source.name, target.name));
            }
            if target_path[target.dir.len()..].split('/').any(|part| part == "internal") {
                add(
                    "B3",
                    format!(
                        "{} must not import internal code of {}; use its public extension points",
                        source.dir, target.dir
                    ),
                );
            }
        }
    }
    findings
}
