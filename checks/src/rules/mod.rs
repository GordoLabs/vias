//! One file per command.

pub mod boundaries;
pub mod catalog;
pub mod changes;
pub mod drift;
pub mod proof;
pub mod spec;

/// What a command found, or why it could not run.
#[derive(Debug, Default)]
pub struct Outcome {
    pub findings: Vec<crate::repo::Finding>,
    /// Set when the rules could not run, with the reason.
    pub skipped: Option<String>,
}

impl Outcome {
    pub fn skipped(reason: impl Into<String>) -> Self {
        Outcome { findings: vec![], skipped: Some(reason.into()) }
    }
}
