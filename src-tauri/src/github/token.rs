//! Which GitHub token the app uses: the one the `gh` CLI is logged in with,
//! else one the user pasted, kept in the Keychain.

use std::fmt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::Serialize;

use super::error::{GitHubError, GitHubErrorKind};
use crate::executable;

/// The host whose token `gh` is asked for: GitHub.com only in V1.
const GITHUB_HOST: &str = "github.com";

/// Where a token was found. The UI offers to forget only a Keychain token:
/// a `gh` login belongs to `gh`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TokenSource {
    Gh,
    Keychain,
}

/// A token the front end sends to the GitHub API, and where it came from.
#[derive(Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubToken {
    pub token: String,
    pub source: TokenSource,
}

/// Redacted by hand: a derived `Debug` would print the token in any log or
/// panic message that formats it.
impl fmt::Debug for GitHubToken {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("GitHubToken")
            .field("token", &format_args!("<redacted>"))
            .field("source", &self.source)
            .finish()
    }
}

/// Where a pasted token is kept. A trait so tests use one in memory and
/// never touch the user's Keychain.
pub trait SecretStore {
    /// The stored secret, or `None` when there is none.
    fn read(&self) -> Result<Option<String>, GitHubError>;
    /// Stores `secret`, replacing any stored before.
    fn write(&self, secret: &str) -> Result<(), GitHubError>;
    /// Removes the stored secret; removing none succeeds.
    fn delete(&self) -> Result<(), GitHubError>;
}

/// The `gh` executable, looked up on each call rather than once per run:
/// the user may install `gh` while the app is open, and the lookup is a
/// handful of `stat` calls.
pub fn locate_gh() -> Option<PathBuf> {
    executable::locate("gh", &[])
}

/// The token of `gh` when there is one, else the stored one, else `None`.
/// `gh` missing, logged out or broken is not an error: the Keychain is
/// the fallback, and a token can still be pasted.
pub fn lookup(
    gh: Option<&Path>,
    store: &impl SecretStore,
) -> Result<Option<GitHubToken>, GitHubError> {
    if let Some(token) = gh.and_then(gh_token) {
        return Ok(Some(GitHubToken {
            token,
            source: TokenSource::Gh,
        }));
    }
    Ok(store
        .read()?
        .map(|stored| stored.trim().to_owned())
        .filter(|token| !token.is_empty())
        .map(|token| GitHubToken {
            token,
            source: TokenSource::Keychain,
        }))
}

/// Stores the token the user pasted, trimmed of the blank lines and spaces
/// copying often brings along.
pub fn save(store: &impl SecretStore, token: &str) -> Result<(), GitHubError> {
    let token = token.trim();
    validate(token)?;
    store.write(token)
}

/// Removes the pasted token. The `gh` login, if any, stays.
pub fn forget(store: &impl SecretStore) -> Result<(), GitHubError> {
    store.delete()
}

/// A GitHub token is one word of printable characters. The messages never
/// quote it.
fn validate(token: &str) -> Result<(), GitHubError> {
    if token.is_empty() {
        return Err(GitHubError::new(
            GitHubErrorKind::InvalidToken,
            "the GitHub token is empty",
        ));
    }
    if token
        .chars()
        .any(|character| character.is_whitespace() || character.is_control())
    {
        return Err(GitHubError::new(
            GitHubErrorKind::InvalidToken,
            "the GitHub token holds spaces or control characters",
        ));
    }
    Ok(())
}

/// What `gh auth token` prints for github.com, or `None` when `gh` cannot
/// be run, exits non-zero (no login) or prints nothing. Its stderr is
/// dropped: it is meant for a terminal, and none is wanted here.
fn gh_token(program: &Path) -> Option<String> {
    let output = Command::new(program)
        .args(["auth", "token", "--hostname", GITHUB_HOST])
        // `gh` must fail rather than wait on a prompt nobody sees.
        .env("GH_PROMPT_DISABLED", "1")
        // Keeps `gh` from checking for its own updates over the network.
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let token = String::from_utf8(output.stdout).ok()?.trim().to_owned();
    (!token.is_empty()).then_some(token)
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    use super::*;

    /// A store in memory, standing in for the Keychain.
    #[derive(Default)]
    struct MemoryStore {
        secret: RefCell<Option<String>>,
    }

    impl MemoryStore {
        fn holding(secret: &str) -> Self {
            Self {
                secret: RefCell::new(Some(secret.to_owned())),
            }
        }
    }

    impl SecretStore for MemoryStore {
        fn read(&self) -> Result<Option<String>, GitHubError> {
            Ok(self.secret.borrow().clone())
        }

        fn write(&self, secret: &str) -> Result<(), GitHubError> {
            *self.secret.borrow_mut() = Some(secret.to_owned());
            Ok(())
        }

        fn delete(&self) -> Result<(), GitHubError> {
            *self.secret.borrow_mut() = None;
            Ok(())
        }
    }

    /// A store whose every call fails, like a locked Keychain.
    struct LockedStore;

    impl SecretStore for LockedStore {
        fn read(&self) -> Result<Option<String>, GitHubError> {
            Err(locked())
        }

        fn write(&self, _: &str) -> Result<(), GitHubError> {
            Err(locked())
        }

        fn delete(&self) -> Result<(), GitHubError> {
            Err(locked())
        }
    }

    fn locked() -> GitHubError {
        GitHubError::new(GitHubErrorKind::KeychainFailed, "locked")
    }

    /// A fake `gh` in `dir` that runs `body` as a shell script.
    fn fake_gh(dir: &Path, body: &str) -> PathBuf {
        let gh = dir.join("gh");
        fs::write(&gh, format!("#!/bin/sh\n{body}\n")).unwrap();
        fs::set_permissions(&gh, fs::Permissions::from_mode(0o755)).unwrap();
        gh
    }

    /// A `gh` logged in to github.com, which prints its token only when
    /// asked exactly as the app asks, with prompts disabled.
    fn logged_in_gh(dir: &Path) -> PathBuf {
        fake_gh(
            dir,
            r#"[ "$*" = "auth token --hostname github.com" ] || exit 9
[ "$GH_PROMPT_DISABLED" = "1" ] || exit 8
printf '  gho_from_gh \n'"#,
        )
    }

    fn token(token: &str, source: TokenSource) -> Option<GitHubToken> {
        Some(GitHubToken {
            token: token.to_owned(),
            source,
        })
    }

    #[test]
    fn takes_the_token_gh_prints_trimmed() {
        let dir = tempfile::tempdir().unwrap();
        let gh = logged_in_gh(dir.path());
        let store = MemoryStore::holding("ghp_stored");

        let found = lookup(Some(&gh), &store).unwrap();

        assert_eq!(found, token("gho_from_gh", TokenSource::Gh));
    }

    #[test]
    fn falls_back_to_the_keychain_when_gh_is_missing() {
        let dir = tempfile::tempdir().unwrap();
        let store = MemoryStore::holding("ghp_stored");

        let not_found = lookup(None, &store).unwrap();
        let not_there = lookup(Some(&dir.path().join("gh")), &store).unwrap();

        assert_eq!(not_found, token("ghp_stored", TokenSource::Keychain));
        assert_eq!(not_there, token("ghp_stored", TokenSource::Keychain));
    }

    #[test]
    fn falls_back_to_the_keychain_when_gh_is_logged_out() {
        let dir = tempfile::tempdir().unwrap();
        let gh = fake_gh(
            dir.path(),
            "echo 'no oauth token found for github.com' >&2\nexit 1",
        );
        let store = MemoryStore::holding("ghp_stored");

        let found = lookup(Some(&gh), &store).unwrap();

        assert_eq!(found, token("ghp_stored", TokenSource::Keychain));
    }

    #[test]
    fn falls_back_to_the_keychain_when_gh_prints_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let gh = fake_gh(dir.path(), "printf '\\n'");
        let store = MemoryStore::holding("ghp_stored");

        let found = lookup(Some(&gh), &store).unwrap();

        assert_eq!(found, token("ghp_stored", TokenSource::Keychain));
    }

    #[test]
    fn finds_no_token_when_neither_has_one() {
        let dir = tempfile::tempdir().unwrap();
        let gh = fake_gh(dir.path(), "exit 1");

        let found = lookup(Some(&gh), &MemoryStore::default()).unwrap();

        assert_eq!(found, None);
    }

    #[test]
    fn reports_a_keychain_that_cannot_be_read() {
        let error = lookup(None, &LockedStore).unwrap_err();

        assert_eq!(error.kind, GitHubErrorKind::KeychainFailed);
    }

    #[test]
    fn does_not_read_the_keychain_when_gh_has_a_token() {
        let dir = tempfile::tempdir().unwrap();
        let gh = logged_in_gh(dir.path());

        let found = lookup(Some(&gh), &LockedStore).unwrap();

        assert_eq!(found, token("gho_from_gh", TokenSource::Gh));
    }

    #[test]
    fn saves_a_trimmed_token_and_reads_it_back() {
        let store = MemoryStore::default();

        save(&store, "  ghp_pasted\n").unwrap();

        assert_eq!(
            lookup(None, &store).unwrap(),
            token("ghp_pasted", TokenSource::Keychain)
        );
    }

    #[test]
    fn refuses_an_empty_token() {
        let store = MemoryStore::default();

        for pasted in ["", "  \n\t"] {
            let error = save(&store, pasted).unwrap_err();
            assert_eq!(error.kind, GitHubErrorKind::InvalidToken, "{pasted:?}");
        }
        assert_eq!(store.read().unwrap(), None);
    }

    #[test]
    fn refuses_a_token_with_spaces_or_control_characters_without_quoting_it() {
        let store = MemoryStore::default();

        for pasted in [
            "ghp_one two",
            "ghp_one\ntwo",
            "ghp_one\u{7}two",
            "ghp_one\u{a0}two",
        ] {
            let error = save(&store, pasted).unwrap_err();
            assert_eq!(error.kind, GitHubErrorKind::InvalidToken, "{pasted:?}");
            assert!(!format!("{error:?}").contains("ghp_one"), "{pasted:?}");
        }
        assert_eq!(store.read().unwrap(), None);
    }

    #[test]
    fn forgets_the_stored_token() {
        let store = MemoryStore::holding("ghp_stored");

        forget(&store).unwrap();

        assert_eq!(lookup(None, &store).unwrap(), None);
    }

    #[test]
    fn forgets_successfully_when_nothing_is_stored() {
        let store = MemoryStore::default();

        forget(&store).unwrap();

        assert_eq!(store.read().unwrap(), None);
    }

    #[test]
    fn redacts_the_token_in_debug_output() {
        let found = GitHubToken {
            token: "ghp_secret".to_owned(),
            source: TokenSource::Keychain,
        };

        let debug = format!("{found:?} {found:#?}");

        assert!(!debug.contains("ghp_secret"));
        assert!(debug.contains("<redacted>"));
        assert!(debug.contains("Keychain"));
    }

    #[test]
    fn serializes_the_token_and_its_source_for_the_front_end() {
        let found = GitHubToken {
            token: "gho_x".to_owned(),
            source: TokenSource::Gh,
        };

        let json = serde_json::to_value(&found).unwrap();

        assert_eq!(
            json,
            serde_json::json!({ "token": "gho_x", "source": "gh" })
        );
        assert_eq!(
            serde_json::to_value(TokenSource::Keychain).unwrap(),
            serde_json::json!("keychain")
        );
    }
}
