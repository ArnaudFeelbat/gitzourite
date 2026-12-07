//! Runs the system `git` and turns its output into serde structs, one file
//! per capability.

pub mod branches;
pub mod changes;
pub mod cherry_picking;
pub mod commit;
pub mod committing;
pub mod diff;
pub mod discarding;
pub mod error;
pub mod history;
pub mod integration;
pub mod merging;
pub mod opening;
pub mod operation;
pub mod pulling;
pub mod rebasing;
pub mod refs;
pub mod remote;
pub mod renaming;
pub mod repository;
pub mod resetting;
pub mod reverting;
pub mod rewriting;
pub mod runner;
pub mod staging;
pub mod stash;
pub mod status;
pub mod tags;
#[cfg(test)]
pub(crate) mod testing;
pub mod tracking;
pub mod worktree;
