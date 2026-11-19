//! What the front end needs to call the GitHub REST API itself: a token,
//! from the `gh` CLI or from the macOS Keychain.

pub mod error;
pub mod keychain;
pub mod token;
