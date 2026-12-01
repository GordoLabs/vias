//! The check CLI: enforces placement and keeps every `SPEC.md` true, with no
//! AI, so it gives the same answer whichever agent or person made the change.
//! The binary `vias` runs it as `vias check`; the builder's MCP server runs
//! it in-process for `run_checks`.

pub mod cli;
pub mod frontmatter;
pub mod junit;
pub mod load;
pub mod posix;
pub mod repo;
pub mod rules;
pub mod spec;

use regex::Regex;

/// Compiles a pattern written in this crate. A bad one is a bug, caught by
/// the first test that reaches it.
pub fn regex(pattern: &str) -> Regex {
    Regex::new(pattern).expect("a valid pattern")
}

/// A pattern compiled once, the first time it is used.
#[macro_export]
macro_rules! pattern {
    ($pattern:expr) => {{
        static PATTERN: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| $crate::regex($pattern));
        &*PATTERN
    }};
}

/// Splits text into lines on `\n` or `\r\n`, as every file here is read.
pub fn lines(text: &str) -> Vec<&str> {
    text.split('\n').map(|line| line.strip_suffix('\r').unwrap_or(line)).collect()
}
