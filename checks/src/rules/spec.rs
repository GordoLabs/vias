//! Rules S1 to S3, P5, U1 and U2: the spec and persona files are well formed
//! and consistent.

use std::collections::HashMap;

use crate::load::{Persona, Repo};
use crate::repo::{Finding, Module, Tier};
use crate::spec::{adr_id, prefix_of, split_list};

/// A requirement may name personas from its own tier or a tier below it.
fn persona_allowed(persona: &Persona, module: &Module) -> bool {
    match persona.tier {
        Tier::Core => true,
        Tier::Pack => module.tier != Tier::Core,
        Tier::App => module.tier == Tier::App && Some(&module.name) == persona.owner.as_ref(),
        _ => module.tier == Tier::Tenant && Some(&module.name) == persona.owner.as_ref(),
    }
}

pub fn check_spec(repo: &Repo) -> Vec<Finding> {
    let mut findings = repo.persona_findings.clone();
    let mut prefix_owner: HashMap<&str, &str> = HashMap::new();
    let mut id_owner: HashMap<&str, &str> = HashMap::new();

    for spec in &repo.specs {
        let file = spec.file.as_str();
        let module = &spec.module;
        let Some(parsed) = &spec.parsed else {
            let place = if module.dir.is_empty() { "at the repository root" } else { &module.dir };
            findings.push(Finding::error("S1", format!("module {place} has no SPEC.md")).file(file));
            continue;
        };
        findings.extend(parsed.findings.iter().cloned());

        if !parsed.prefix.is_empty() {
            if let Some(owner) = prefix_owner.get(parsed.prefix.as_str()) {
                findings.push(
                    Finding::error("S2", format!("prefix `{}` is already used by {owner}", parsed.prefix))
                        .file(file)
                        .line(1),
                );
            } else {
                prefix_owner.insert(&parsed.prefix, file);
            }
        }

        for req in &parsed.requirements {
            let mut add = |rule: &str, message: String| {
                findings.push(Finding::error(rule, message).file(file).line(req.line).requirement(&req.id));
            };
            if !parsed.prefix.is_empty() && prefix_of(&req.id) != parsed.prefix {
                add("S2", format!("ID must use this module's prefix `{}`", parsed.prefix));
            }
            if let Some(owner) = id_owner.get(req.id.as_str()) {
                add("S2", format!("ID is already used in {owner}"));
            } else {
                id_owner.insert(&req.id, file);
            }
            if repo.retired.contains(&req.id) {
                add("S2", "ID is listed in spec/retired-ids.txt and must not be reused".into());
            }
            for link in split_list(req.field("Why")) {
                if adr_id().is_match(&link) && !repo.adrs.contains(&link) {
                    add("S3", format!("`Why` points at {link}, which is not in docs/adr"));
                }
            }

            if req.status() != "active" {
                continue;
            }
            for id in split_list(req.field("Persona")) {
                match repo.personas.iter().find(|persona| persona.id == id) {
                    None => add("U2", format!("persona `{id}` does not exist")),
                    Some(persona) if !persona_allowed(persona, module) => add(
                        "U2",
                        format!(
                            "persona `{id}` ({}) belongs to a higher tier than {}",
                            persona.file,
                            if module.dir.is_empty() { &module.name } else { &module.dir }
                        ),
                    ),
                    Some(_) => {}
                }
            }
        }
    }
    findings
}
