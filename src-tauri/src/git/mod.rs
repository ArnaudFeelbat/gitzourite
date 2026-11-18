//! Runs the system `git` and turns its output into serde structs, one file
//! per capability.

pub mod branches;
pub mod changes;
pub mod commit;
pub mod diff;
pub mod error;
pub mod history;
pub mod refs;
pub mod remote;
pub mod repository;
pub mod runner;
#[cfg(test)]
mod testing;
