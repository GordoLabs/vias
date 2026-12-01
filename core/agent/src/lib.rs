//! Gives an app its CLI and its local MCP server, both built from its OpenAPI
//! contract, both acting as the person who signed in (ADR-0009). One Rust
//! binary per app, whatever language the app's backend is written in, released
//! for Linux, macOS and Windows (ADR-0010).
//!
//! An app's `cli/` crate is a build script and a `main` of a few lines:
//!
//! ```ignore
//! // cli/build.rs
//! fn main() {
//!     vias_agent::build::embed("../contracts/openapi.yaml", "../user-skills");
//! }
//!
//! // cli/src/main.rs
//! fn main() {
//!     vias_agent::run(&vias_agent::App {
//!         command: "issues",
//!         name: "issue-tracker",
//!         title: "issue tracker",
//!         env_prefix: "ISSUES",
//!         version: env!("CARGO_PKG_VERSION"),
//!         default_url: "http://localhost:8080",
//!         instructions: include_str!("../instructions.md"),
//!         operations: vias_agent::operations!(),
//!         skills: vias_agent::skills!(),
//!     })
//! }
//! ```

mod internal;

#[cfg(feature = "build")]
pub mod build;

/// What makes one app's CLI its own. Everything else comes from the contract.
pub struct App {
    /// The program's name, typed in a terminal: `issues`.
    pub command: &'static str,
    /// The app's name: the MCP server's name and the folder its session is kept in.
    pub name: &'static str,
    /// How a sentence names the app: "the {title} could not be reached".
    pub title: &'static str,
    /// Prefix of the environment variables: `ISSUES_URL`, `ISSUES_PASSWORD`, `ISSUES_SESSION_FILE`.
    pub env_prefix: &'static str,
    pub version: &'static str,
    /// The address used when none is given and none was used before.
    pub default_url: &'static str,
    /// Sent to an agent once, when it connects over MCP: the app's vocabulary,
    /// and the decisions that are the person's to make.
    pub instructions: &'static str,
    /// The operations JSON the build script wrote: `vias_agent::operations!()`.
    pub operations: &'static str,
    /// The app's user skills, as (path, contents): `vias_agent::skills!()`.
    pub skills: &'static [(&'static str, &'static [u8])],
}

/// The operations an app's build script generated from its contract.
#[macro_export]
macro_rules! operations {
    () => {
        include_str!(concat!(env!("OUT_DIR"), "/vias-agent/operations.json"))
    };
}

/// The user skills an app's build script embedded.
#[macro_export]
macro_rules! skills {
    () => {
        include!(concat!(env!("OUT_DIR"), "/vias-agent/skills.rs"))
    };
}

/// Runs the CLI with the process's arguments and exits.
pub fn run(app: &App) -> ! {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    std::process::exit(run_with(app, &argv))
}

/// Runs the CLI with these arguments and returns the exit code.
pub fn run_with(app: &App, argv: &[String]) -> i32 {
    use internal::cli::Outcome;
    let operations = internal::operations::load(app.operations);
    let pretty = |value: &serde_json::Value| serde_json::to_string_pretty(value).unwrap_or_default();
    match internal::cli::main(app, &operations, argv) {
        Outcome::Print(value) => {
            println!("{}", pretty(&value));
            internal::cli::DONE
        }
        Outcome::Text(text) => {
            println!("{text}");
            internal::cli::DONE
        }
        Outcome::Refuse(error, code) => {
            eprintln!("{}", pretty(&serde_json::json!({ "error": error })));
            code
        }
        Outcome::Quiet => internal::cli::DONE,
    }
}
