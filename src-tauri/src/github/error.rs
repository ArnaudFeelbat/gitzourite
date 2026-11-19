use std::fmt;

use serde::Serialize;

/// Why reading or storing the GitHub token failed, in words the front end
/// maps to a translated message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum GitHubErrorKind {
    /// The token pasted is empty, or holds spaces or control characters: no
    /// GitHub token does, so it was mistyped or pasted with something else.
    InvalidToken,
    /// The Keychain refused to read, store or delete the token: it is locked,
    /// or the user denied the app access.
    KeychainFailed,
    /// Anything else.
    Failed,
}

/// Serialized to the front end as `{ kind, message, details }`, like a git
/// error. Neither `message` nor `details` ever holds the token.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GitHubError {
    pub kind: GitHubErrorKind,
    pub message: String,
    pub details: Option<String>,
}

impl GitHubError {
    pub fn new(kind: GitHubErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
            details: None,
        }
    }

    pub fn with_details(mut self, details: impl Into<String>) -> Self {
        let details = details.into();
        let trimmed = details.trim();
        self.details = (!trimmed.is_empty()).then(|| trimmed.to_owned());
        self
    }
}

impl fmt::Display for GitHubError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{:?}: {}", self.kind, self.message)
    }
}

impl std::error::Error for GitHubError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_as_kind_message_and_details() {
        let error = GitHubError::new(GitHubErrorKind::KeychainFailed, "the Keychain is locked")
            .with_details("errSecInteractionNotAllowed\n");

        let json = serde_json::to_value(&error).unwrap();

        assert_eq!(
            json,
            serde_json::json!({
                "kind": "keychain-failed",
                "message": "the Keychain is locked",
                "details": "errSecInteractionNotAllowed",
            })
        );
    }

    #[test]
    fn serializes_the_kinds_in_kebab_case() {
        let kinds = [
            GitHubErrorKind::InvalidToken,
            GitHubErrorKind::KeychainFailed,
            GitHubErrorKind::Failed,
        ];

        let json = serde_json::to_value(kinds).unwrap();

        assert_eq!(
            json,
            serde_json::json!(["invalid-token", "keychain-failed", "failed"])
        );
    }
}
