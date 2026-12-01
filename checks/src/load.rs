//! Loads what every check reads: modules and their specs, personas, retired
//! requirement IDs and decision records.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

use crate::frontmatter::parse_frontmatter;
use crate::repo::{Finding, Module, PLATFORM_DIR, Tier, find_modules, in_module, is_dir, list, path, read};
use crate::spec::{ParsedSpec, Requirement, field_line, parse_spec, persona_id};
use crate::{lines, pattern};

#[derive(Debug, Clone)]
pub struct Persona {
    pub id: String,
    pub file: String,
    /// The tier that owns the persona: core, pack, app or tenant.
    pub tier: Tier,
    /// The pack, app or tenant name for those tiers.
    pub owner: Option<String>,
}

#[derive(Debug, Clone)]
pub struct LoadedSpec {
    pub module: Module,
    pub file: String,
    /// None when the module has no SPEC.md.
    pub parsed: Option<ParsedSpec>,
}

#[derive(Debug, Clone)]
pub struct Repo {
    pub root: PathBuf,
    pub modules: Vec<Module>,
    pub specs: Vec<LoadedSpec>,
    pub personas: Vec<Persona>,
    pub persona_findings: Vec<Finding>,
    pub retired: HashSet<String>,
    pub adrs: HashSet<String>,
}

impl Repo {
    pub fn requirements(&self) -> impl Iterator<Item = (&Requirement, &LoadedSpec)> {
        self.specs.iter().flat_map(|spec| {
            spec.parsed.iter().flat_map(move |parsed| parsed.requirements.iter().map(move |req| (req, spec)))
        })
    }
}

pub fn load_repo(root: &Path) -> Repo {
    let modules = find_modules(root);
    let specs = modules
        .iter()
        .map(|module| {
            let file = in_module(module, "SPEC.md");
            let parsed = read(root, &file).map(|text| parse_spec(&text, &file));
            LoadedSpec { module: module.clone(), file, parsed }
        })
        .collect();

    let mut personas = vec![];
    let mut persona_findings = vec![];
    // In an app's own repository, Core and pack personas come from the pinned platform checkout.
    let app = modules.iter().any(|module| module.dir.is_empty());
    let platform = if app { format!("{PLATFORM_DIR}/") } else { String::new() };
    let mut load = |dir: &str, tier: Tier, owner: Option<&str>| {
        load_personas(root, dir, tier, owner, &mut personas, &mut persona_findings);
    };
    load(&format!("{platform}personas"), Tier::Core, None);
    if app {
        for name in list(root, &format!("{PLATFORM_DIR}/packs")) {
            if is_dir(&path(root, &format!("{PLATFORM_DIR}/packs/{name}"))) {
                load(&format!("{PLATFORM_DIR}/packs/{name}/personas"), Tier::Pack, Some(&name));
            }
        }
    }
    for module in &modules {
        if module.tier == Tier::Core || module.tier == Tier::Tool {
            continue;
        }
        load(&in_module(module, "personas"), module.tier, Some(&module.name));
    }

    let retired = lines(&read(root, "spec/retired-ids.txt").unwrap_or_default())
        .into_iter()
        .map(|line| line.split('#').next().unwrap_or_default().trim().to_string())
        .filter(|line| !line.is_empty())
        .collect();

    let mut adrs = HashSet::new();
    let mut dirs = vec!["docs/adr".to_string()];
    if app {
        dirs.push(format!("{PLATFORM_DIR}/docs/adr"));
    }
    for dir in dirs {
        for name in list(root, &dir) {
            if let Some(found) = pattern!(r"^([0-9]{4})-.+\.md$").captures(&name) {
                adrs.insert(format!("ADR-{}", &found[1]));
            }
        }
    }

    Repo { root: root.to_path_buf(), modules, specs, personas, persona_findings, retired, adrs }
}

/// The `**Field:** value` lines of a body, by field name.
pub fn body_fields(body: &str) -> BTreeMap<String, String> {
    let mut fields = BTreeMap::new();
    for line in lines(body) {
        if let Some(field) = field_line().captures(line.trim()) {
            fields.insert(field[1].to_string(), field[2].to_string());
        }
    }
    fields
}

fn load_personas(
    root: &Path,
    dir: &str,
    tier: Tier,
    owner: Option<&str>,
    personas: &mut Vec<Persona>,
    findings: &mut Vec<Finding>,
) {
    for name in list(root, dir) {
        if !name.ends_with(".md") || name == "README.md" {
            continue;
        }
        let file = format!("{dir}/{name}");
        let mut u1 = |message: String| findings.push(Finding::error("U1", message).file(&file));

        let Some(front) = parse_frontmatter(&read(root, &file).unwrap_or_default()) else {
            u1("persona file must start with front matter (id, name, confidence)".into());
            continue;
        };
        let id = front.text("id");
        if !persona_id().is_match(&id) {
            u1("`id` must be an upper-case persona ID such as TEAM-LEAD".into());
            continue;
        }
        if name != format!("{id}.md") {
            u1(format!("file must be named `{id}.md` to match its id"));
        }
        if front.text("name").is_empty() {
            u1("missing `name`".into());
        }
        let confidence = front.text("confidence");
        if confidence != "assumed" && confidence != "observed" {
            u1("`confidence` must be `assumed` or `observed`".into());
        }
        let body = body_fields(&front.body);
        if body.get("Who").is_none_or(String::is_empty) {
            u1("missing `**Who:**`".into());
        }
        if body.get("Wants").is_none_or(String::is_empty) {
            u1("missing `**Wants:**`".into());
        }

        if let Some(existing) = personas.iter().find(|persona| persona.id == id) {
            u1(format!("persona ID `{id}` is already defined in {}", existing.file));
            continue;
        }
        personas.push(Persona { id, file, tier, owner: owner.map(String::from) });
    }
}
