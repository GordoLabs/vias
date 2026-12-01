//! Not part of the public surface: an app uses `App`, `run`, the macros and,
//! from its build script, `build`.

pub mod cli;
#[cfg(feature = "build")]
pub mod generate;
pub mod mcp;
pub mod operations;
pub mod session;
