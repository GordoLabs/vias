//! The repository on disk: its modules, and reading its files by
//! repo-relative path.

use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use crate::{pattern, regex};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    Error,
    Warning,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Finding {
    pub rule: String,
    pub level: Level,
    pub message: String,
    pub file: Option<String>,
    pub line: Option<usize>,
    pub requirement: Option<String>,
}

impl Finding {
    pub fn error(rule: &str, message: impl Into<String>) -> Self {
        Finding {
            rule: rule.into(),
            level: Level::Error,
            message: message.into(),
            file: None,
            line: None,
            requirement: None,
        }
    }

    pub fn warning(rule: &str, message: impl Into<String>) -> Self {
        Finding { level: Level::Warning, ..Finding::error(rule, message) }
    }

    pub fn file(mut self, file: impl Into<String>) -> Self {
        self.file = Some(file.into());
        self
    }

    pub fn line(mut self, line: usize) -> Self {
        self.line = Some(line);
        self
    }

    pub fn line_opt(mut self, line: Option<usize>) -> Self {
        self.line = line;
        self
    }

    pub fn requirement(mut self, requirement: impl Into<String>) -> Self {
        self.requirement = Some(requirement.into());
        self
    }

    /// As JSON, leaving out what the finding does not have.
    pub fn to_json(&self) -> Value {
        let mut object = Map::new();
        object.insert("rule".into(), json!(self.rule));
        object.insert("level".into(), json!(if self.level == Level::Error { "error" } else { "warning" }));
        object.insert("message".into(), json!(self.message));
        if let Some(file) = &self.file {
            object.insert("file".into(), json!(file));
        }
        if let Some(line) = self.line {
            object.insert("line".into(), json!(line));
        }
        if let Some(requirement) = &self.requirement {
            object.insert("requirement".into(), json!(requirement));
        }
        Value::Object(object)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tier {
    Core,
    Pack,
    App,
    Tenant,
    Tool,
}

impl Tier {
    pub fn as_str(self) -> &'static str {
        match self {
            Tier::Core => "core",
            Tier::Pack => "pack",
            Tier::App => "app",
            Tier::Tenant => "tenant",
            Tier::Tool => "tool",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Module {
    pub name: String,
    pub tier: Tier,
    /// Repo-relative path with forward slashes, e.g. `core/auth`. Empty when
    /// the repository itself is the module.
    pub dir: String,
}

/// Where an app repository keeps its pinned checkout of the platform.
pub const PLATFORM_DIR: &str = ".platform";

/// Top-level directories whose children are modules, and their tier.
pub const TIER_DIRS: [(&str, Tier); 3] = [("core", Tier::Core), ("packs", Tier::Pack), ("tenants", Tier::Tenant)];

/// Top-level directories that are themselves a module.
pub const TOOL_MODULES: [&str; 4] = ["checks", "mcp", "builder", "catalog"];

const SKIP_DIRS: [&str; 9] =
    ["node_modules", ".git", ".reports", "dist", "build", "target", ".venv", "__pycache__", PLATFORM_DIR];

/// A path inside a module, repo-relative.
pub fn in_module(module: &Module, path: &str) -> String {
    if module.dir.is_empty() { path.to_string() } else { format!("{}/{path}", module.dir) }
}

/// The file at a repo-relative path. A leading `/` is read as relative too,
/// so nothing given to the checks reaches outside the root by that route.
pub fn path(root: &Path, relative: &str) -> PathBuf {
    let relative = relative.trim_start_matches('/');
    if relative.is_empty() { root.to_path_buf() } else { root.join(relative) }
}

pub fn is_dir(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|meta| meta.is_dir())
}

pub fn read(root: &Path, relative: &str) -> Option<String> {
    std::fs::read(path(root, relative)).ok().map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
}

/// Names of the entries in a repo-relative directory, sorted. Empty if it
/// does not exist.
pub fn list(root: &Path, dir: &str) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(path(root, dir)) else { return vec![] };
    let mut names: Vec<String> = entries.filter_map(|entry| entry.ok()?.file_name().into_string().ok()).collect();
    names.sort();
    names
}

/// Every file under a repo-relative directory, as sorted repo-relative paths.
pub fn walk(root: &Path, dir: &str) -> Vec<String> {
    let mut files = vec![];
    for name in list(root, dir) {
        let child = if dir.is_empty() { name.clone() } else { format!("{dir}/{name}") };
        if is_dir(&path(root, &child)) {
            if !SKIP_DIRS.contains(&name.as_str()) {
                files.extend(walk(root, &child));
            }
        } else {
            files.push(child);
        }
    }
    files
}

pub fn find_modules(root: &Path) -> Vec<Module> {
    // An app's own repository: the root is the one module, and it has a SPEC.md.
    if let Some(root_spec) = read(root, "SPEC.md") {
        let split = regex(r"(?m)^---[ \t]*\r?$");
        let front = split.split(&root_spec).nth(1).unwrap_or("");
        let named = pattern!(r"(?mR)^module:[ \t]*(\S+)[ \t]*$").captures(front).map(|found| found[1].to_string());
        let fallback = root.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
        return vec![Module { name: named.unwrap_or(fallback), tier: Tier::App, dir: String::new() }];
    }
    let mut modules = vec![];
    for (dir, tier) in TIER_DIRS {
        for name in list(root, dir) {
            if name.starts_with('.') || !is_dir(&path(root, &format!("{dir}/{name}"))) {
                continue;
            }
            modules.push(Module { dir: format!("{dir}/{name}"), name, tier });
        }
    }
    for name in TOOL_MODULES {
        if is_dir(&path(root, name)) {
            modules.push(Module { name: name.into(), tier: Tier::Tool, dir: name.into() });
        }
    }
    modules
}

/// 1-based line number of a byte offset.
pub fn line_at(text: &str, index: usize) -> usize {
    1 + text.as_bytes()[..index.min(text.len())].iter().filter(|byte| **byte == b'\n').count()
}
