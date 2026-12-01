//! For an app's `build.rs`: reads the app's contract and its user skills and
//! writes what the binary embeds. A contract with an operation an agent may
//! use but no `operationId` or `description` fails the build, naming it.
//!
//! ```ignore
//! // cli/build.rs
//! fn main() {
//!     vias_agent::build::embed("../contracts/openapi.yaml", "../user-skills");
//! }
//! ```

use std::fs;
use std::path::{Path, PathBuf};

pub use crate::internal::generate::{operations, parse_contract};

/// Checks the contract and writes `operations.json` and `skills.rs` into
/// `OUT_DIR`, where `vias_agent::operations!()` and `vias_agent::skills!()`
/// find them. Paths are relative to the crate's `Cargo.toml`.
pub fn embed(contract: &str, user_skills: &str) {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("run from a build script"));
    let out = PathBuf::from(std::env::var("OUT_DIR").expect("run from a build script")).join("vias-agent");
    fs::create_dir_all(&out).expect("OUT_DIR is writable");

    let contract_path = manifest.join(contract);
    println!("cargo:rerun-if-changed={}", contract_path.display());
    let source = fs::read_to_string(&contract_path).unwrap_or_else(|error| fail(&contract_path, &error.to_string()));
    let list = parse_contract(&source)
        .and_then(|value| operations(&value))
        .unwrap_or_else(|message| fail(&contract_path, &message));
    let json = serde_json::to_string_pretty(&list).expect("operations serialize");
    fs::write(out.join("operations.json"), json).expect("OUT_DIR is writable");

    let skills_root = manifest.join(user_skills);
    println!("cargo:rerun-if-changed={}", skills_root.display());
    let mut files = Vec::new();
    if skills_root.is_dir() {
        collect(&skills_root, &skills_root, &mut files);
    }
    files.sort();
    let mut code = String::from("&[\n");
    for (relative, absolute) in files {
        println!("cargo:rerun-if-changed={}", absolute.display());
        code.push_str(&format!("    ({relative:?}, include_bytes!({:?}) as &[u8]),\n", absolute.display().to_string()));
    }
    code.push(']');
    fs::write(out.join("skills.rs"), code).expect("OUT_DIR is writable");
}

/// Every file under the skills directory, as (path with `/`, absolute path).
fn collect(root: &Path, directory: &Path, files: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = fs::read_dir(directory) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            println!("cargo:rerun-if-changed={}", path.display());
            collect(root, &path, files);
        } else if let Ok(relative) = path.strip_prefix(root) {
            let parts: Vec<String> =
                relative.components().map(|part| part.as_os_str().to_string_lossy().into_owned()).collect();
            files.push((parts.join("/"), path));
        }
    }
}

fn fail(path: &Path, message: &str) -> ! {
    eprintln!("{}: {message}", path.display());
    panic!("{}: {message}", path.display());
}
