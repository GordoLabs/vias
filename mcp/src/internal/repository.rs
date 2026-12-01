//! What the tools read: modules and their specs, decision records, personas
//! and skills. Every function loads from disk when called, so an answer is
//! never older than the files. Parsing is the check CLI's, never a second way.

use std::path::Path;

use serde_json::{Value, json};
use vias_checks::frontmatter::parse_frontmatter;
use vias_checks::load::{LoadedSpec, Repo, body_fields, load_repo};
use vias_checks::repo::{PLATFORM_DIR, is_dir, list, path};
use vias_checks::spec::{Requirement, adr_id, split_list};
use vias_checks::{pattern, regex};

/// A refusal the caller can act on: the message says what was wrong and
/// which tool lists valid values.
#[derive(Debug)]
pub struct ToolError(pub String);

pub type Answer = Result<Value, ToolError>;

struct LocatedSpec {
    spec: LoadedSpec,
    /// `repository` is the repository the server was started on; `platform`
    /// is the platform checkout pinned inside an app.
    source: &'static str,
    /// Prefix that turns the spec's own repo-relative paths into paths from the root.
    base: &'static str,
}

struct View {
    /// `platform` is this repository; `app` is an app's repository with the
    /// platform pinned under `.platform/`.
    layout: &'static str,
    repo: Repo,
    specs: Vec<LocatedSpec>,
}

fn skill_name() -> &'static regex::Regex {
    pattern!("^[a-z0-9][a-z0-9-]*$")
}

fn load(root: &Path) -> View {
    let repo = load_repo(root);
    let mut specs: Vec<LocatedSpec> =
        repo.specs.iter().map(|spec| LocatedSpec { spec: spec.clone(), source: "repository", base: "" }).collect();
    let app = repo.modules.iter().any(|module| module.dir.is_empty());
    if app && is_dir(&path(root, PLATFORM_DIR)) {
        // An app builds on Core and the packs, so their specs are part of what it can ask about.
        for spec in load_repo(&path(root, PLATFORM_DIR)).specs {
            specs.push(LocatedSpec { spec, source: "platform", base: ".platform/" });
        }
    }
    View { layout: if app { "app" } else { "platform" }, repo, specs }
}

/// Reads a repo-relative file, or None when it does not exist or when
/// following links takes it outside the root.
fn read_inside(root: &Path, relative: &str) -> Option<String> {
    let base = std::fs::canonicalize(root).ok()?;
    let real = std::fs::canonicalize(path(root, relative)).ok()?;
    if real == base || !real.starts_with(&base) {
        return None;
    }
    std::fs::read(real).ok().map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
}

fn dir_of(located: &LocatedSpec) -> String {
    let dir = &located.spec.module.dir;
    if dir.is_empty() { ".".into() } else { format!("{}{dir}", located.base) }
}

fn summarize(located: &LocatedSpec) -> Value {
    let requirements = located.spec.parsed.as_ref().map_or(&[][..], |parsed| &parsed.requirements[..]);
    let count = |status: &str| requirements.iter().filter(|req| req.status() == status).count();
    json!({
        "name": located.spec.module.name,
        "tier": located.spec.module.tier.as_str(),
        "dir": dir_of(located),
        "source": located.source,
        "spec_file": format!("{}{}", located.base, located.spec.file),
        "has_spec": located.spec.parsed.is_some(),
        "requirements": { "active": count("active"), "proposed": count("proposed"), "total": requirements.len() },
    })
}

fn view_requirement(req: &Requirement, located: &LocatedSpec) -> Value {
    json!({
        "id": req.id,
        "module": located.spec.module.name,
        "title": req.title,
        "personas": split_list(req.field("Persona")),
        "outcome": req.field("Outcome").unwrap_or_default(),
        "kind": req.field("Kind").unwrap_or_default(),
        "status": req.status(),
        "budget": req.field("Budget"),
        "why": split_list(req.field("Why")),
        "statement": req.statement,
        "file": format!("{}{}", located.base, located.spec.file),
        "line": req.line,
    })
}

pub fn list_modules(root: &Path) -> Answer {
    let view = load(root);
    Ok(json!({ "layout": view.layout, "modules": view.specs.iter().map(summarize).collect::<Vec<_>>() }))
}

pub fn get_spec(root: &Path, name: &str) -> Answer {
    let view = load(root);
    let wanted = name.trim_end_matches('/');
    // A directory names exactly one module; a bare name can match one in the app and one in the platform.
    let mut matches: Vec<&LocatedSpec> = view.specs.iter().filter(|located| dir_of(located) == wanted).collect();
    if matches.is_empty() {
        matches = view.specs.iter().filter(|located| located.spec.module.name == wanted).collect();
    }
    match matches[..] {
        [] => Err(ToolError(format!(
            "No module is named `{name}`. Call list_modules for the modules in this repository."
        ))),
        [located] => Ok(json!({
            "module": summarize(located),
            "prefix": located.spec.parsed.as_ref().map_or("", |parsed| parsed.prefix.as_str()),
            "requirements": located.spec.parsed.iter().flat_map(|parsed| &parsed.requirements).map(|req| view_requirement(req, located)).collect::<Vec<_>>(),
        })),
        _ => Err(ToolError(format!(
            "More than one module is named `{name}`. Pass its directory instead: {}. list_modules shows every module's directory.",
            matches.iter().map(|located| dir_of(located)).collect::<Vec<_>>().join(", ")
        ))),
    }
}

pub fn get_requirement(root: &Path, id: &str) -> Answer {
    for located in &load(root).specs {
        let found = located.spec.parsed.as_ref().and_then(|parsed| parsed.requirements.iter().find(|req| req.id == id));
        if let Some(req) = found {
            return Ok(view_requirement(req, located));
        }
    }
    Err(ToolError(format!(
        "No requirement has the ID `{id}`. Call list_modules to find the module, then get_spec for its requirement IDs."
    )))
}

struct Decision {
    id: String,
    title: String,
    status: String,
    source: &'static str,
    file: String,
    text: String,
}

impl Decision {
    fn summary(&self) -> serde_json::Map<String, Value> {
        let value = json!({ "id": self.id, "title": self.title, "status": self.status, "source": self.source, "file": self.file });
        match value {
            Value::Object(object) => object,
            _ => unreachable!(),
        }
    }
}

fn load_decisions(root: &Path) -> Vec<Decision> {
    let view = load(root);
    let mut dirs: Vec<(String, &'static str)> = vec![("docs/adr".into(), "repository")];
    if view.layout == "app" {
        dirs.push((format!("{PLATFORM_DIR}/docs/adr"), "platform"));
    }
    let mut decisions: Vec<Decision> = vec![];
    for (dir, source) in dirs {
        for name in list(root, &dir) {
            let Some(found) = pattern!(r"^([0-9]{4})-.+\.md$").captures(&name) else { continue };
            let file = format!("{dir}/{name}");
            let Some(text) = read_inside(root, &file) else { continue };
            let id = format!("ADR-{}", &found[1]);
            // An app's own record wins over a platform record with the same number.
            if decisions.iter().any(|decision| decision.id == id) {
                continue;
            }
            let title = pattern!(r"(?mR)^#\s+(?:ADR-[0-9]{4}:\s*)?(.+)$")
                .captures(&text)
                .map_or_else(|| name.clone(), |found| found[1].trim().to_string());
            let status = pattern!(r"(?mR)^\*\*Status:\*\*\s*(.*)$")
                .captures(&text)
                .map(|found| found[1].trim().to_string())
                .unwrap_or_default();
            decisions.push(Decision { id, title, status, source, file, text });
        }
    }
    decisions.sort_by(|a, b| a.id.cmp(&b.id));
    decisions
}

pub fn list_decisions(root: &Path) -> Answer {
    Ok(json!({ "decisions": load_decisions(root).iter().map(Decision::summary).collect::<Vec<_>>() }))
}

pub fn get_decision(root: &Path, id: &str) -> Answer {
    let decision =
        if adr_id().is_match(id) { load_decisions(root).into_iter().find(|decision| decision.id == id) } else { None };
    let Some(decision) = decision else {
        return Err(ToolError(format!(
            "No decision record has the ID `{id}` (an ID looks like ADR-0005). Call list_decisions for the records in this repository."
        )));
    };
    let mut answer = decision.summary();
    answer.insert("text".into(), json!(decision.text));
    Ok(Value::Object(answer))
}

pub fn list_personas(root: &Path) -> Answer {
    let mut personas = vec![];
    for persona in &load(root).repo.personas {
        let Some(front) = parse_frontmatter(&read_inside(root, &persona.file).unwrap_or_default()) else { continue };
        let body = body_fields(&front.body);
        personas.push(json!({
            "id": persona.id,
            "name": front.text("name"),
            "tier": persona.tier.as_str(),
            "owner": persona.owner,
            "confidence": front.text("confidence"),
            "who": body.get("Who").cloned().unwrap_or_default(),
            "wants": body.get("Wants").cloned().unwrap_or_default(),
            "file": persona.file,
        }));
    }
    Ok(json!({ "personas": personas }))
}

struct Skill {
    summary: serde_json::Map<String, Value>,
    text: String,
}

fn load_skills(root: &Path) -> Vec<Skill> {
    let mut skills = vec![];
    for name in list(root, "skills") {
        if !skill_name().is_match(&name) {
            continue;
        }
        let file = format!("skills/{name}/SKILL.md");
        let Some(text) = read_inside(root, &file) else { continue };
        let front = parse_frontmatter(&text);
        // `tiers` sits under `metadata:`, one level deeper than the front matter parser reads.
        let header =
            front.as_ref().map_or("", |front| text.get(..text.len().saturating_sub(front.body.len())).unwrap_or(""));
        let tiers = regex(r"(?mR)^[ \t]+tiers:[ \t]*(.*)$").captures(header).map(|found| found[1].to_string());
        let summary = json!({
            "name": name,
            "description": front.as_ref().map(|front| front.text("description")).unwrap_or_default(),
            "tiers": split_list(tiers.as_deref()),
            "file": file,
        });
        let Value::Object(summary) = summary else { unreachable!() };
        skills.push(Skill { summary, text });
    }
    skills
}

pub fn list_skills(root: &Path) -> Answer {
    Ok(json!({ "skills": load_skills(root).into_iter().map(|skill| skill.summary).collect::<Vec<_>>() }))
}

pub fn get_skill(root: &Path, name: &str) -> Answer {
    let skill = if skill_name().is_match(name) {
        load_skills(root).into_iter().find(|skill| skill.summary["name"] == name)
    } else {
        None
    };
    let Some(skill) = skill else {
        return Err(ToolError(format!(
            "No skill is named `{name}`. Call list_skills for the skills in this repository."
        )));
    };
    let mut answer = skill.summary;
    answer.insert("text".into(), json!(skill.text));
    Ok(Value::Object(answer))
}
