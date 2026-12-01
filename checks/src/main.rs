//! `vias`: the platform's own CLI. `vias check` runs the checks and `vias mcp`
//! serves the builder's MCP server over stdio (ADR-0001).

use std::io::Write;
use std::path::PathBuf;
use std::process::ExitCode;

use vias_checks::cli::{absolute, default_root, run};

// The server's code lives with the module that owns it, `mcp/`.
#[path = "../../mcp/src/lib.rs"]
mod mcp;

const USAGE: &str = "usage: vias <command>

commands
  check <command...> [options]   run the checks; `vias check` alone lists them
  mcp [--root <dir>]             serve the builder's MCP server over stdio, for <dir> or the current directory
  version                        print the version
";

fn out(text: &str) {
    // A closed pipe, such as `vias check all | head`, is not an error.
    let _ = std::io::stdout().write_all(text.as_bytes());
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    match args.first().map(String::as_str) {
        Some("check") => {
            let result = run(&args[1..], &default_root(&cwd));
            out(&result.stdout);
            ExitCode::from(result.code as u8)
        }
        Some("mcp") => {
            let root = match &args[1..] {
                [] => cwd,
                [flag, dir] if flag == "--root" => absolute(&PathBuf::from(dir)),
                _ => {
                    // stdout carries the protocol, so anything for a person goes to stderr.
                    eprintln!("usage: vias mcp [--root <dir>]");
                    return ExitCode::from(2);
                }
            };
            if !root.is_dir() {
                eprintln!("not a directory: {}", root.display());
                return ExitCode::from(2);
            }
            mcp::serve_stdio(&root);
            ExitCode::SUCCESS
        }
        Some("version" | "--version" | "-V") => {
            out(&format!("vias {}\n", env!("CARGO_PKG_VERSION")));
            ExitCode::SUCCESS
        }
        Some("help" | "--help" | "-h") => {
            out(USAGE);
            ExitCode::SUCCESS
        }
        _ => {
            eprint!("{USAGE}");
            ExitCode::from(2)
        }
    }
}
