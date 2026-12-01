//! `vias-agent`: the generator, for an app builder in any language.
//!
//!   vias-agent generate contracts/openapi.yaml   # print the operations, or fail naming the one at fault
//!
//! Exit codes: 0 the contract is usable, 1 it is not, 2 the command was wrong.

use std::process::ExitCode;

use vias_agent::build::{operations, parse_contract};

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.as_slice() {
        [command] if command == "--version" || command == "version" => {
            println!("vias-agent {}", env!("CARGO_PKG_VERSION"));
            ExitCode::SUCCESS
        }
        [command, contract] if command == "generate" => {
            let result = std::fs::read_to_string(contract)
                .map_err(|error| error.to_string())
                .and_then(|source| parse_contract(&source))
                .and_then(|value| operations(&value));
            match result {
                Ok(list) => {
                    println!("{}", serde_json::to_string_pretty(&list).expect("operations serialize"));
                    ExitCode::SUCCESS
                }
                Err(message) => {
                    eprintln!("{contract}: {message}");
                    ExitCode::from(1)
                }
            }
        }
        _ => {
            eprintln!("Usage: vias-agent generate <contract>");
            ExitCode::from(2)
        }
    }
}
