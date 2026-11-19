//! Opening a page of the web (a pull request on GitHub, a CI run, a link of
//! a description) in the default browser. The URL comes from the webview,
//! and a description is written by anyone who can open a pull request: it
//! is checked here, so the webview is granted no opener permission.

use std::fmt;

use serde::Serialize;
use tauri::Url;

/// The only scheme opened: a page of the web, over TLS. `file:`, custom
/// schemes or `javascript:` would let a description run something on the
/// machine; plain `http` is left out with them.
const HTTPS_PREFIX: &str = "https://";

/// Why a page could not be opened, in words the front end maps to a
/// translated message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum WebPageErrorKind {
    /// The URL is not an absolute `https://` URL to a host, or carries a
    /// user name, whitespace or control characters.
    RefusedUrl,
    /// The system could not open the browser.
    Failed,
}

/// Serialized to the front end as `{ kind, message, details }`, like a git
/// error.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WebPageError {
    pub kind: WebPageErrorKind,
    pub message: String,
    pub details: Option<String>,
}

impl WebPageError {
    pub fn new(kind: WebPageErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
            details: None,
        }
    }

    fn refused(reason: &str) -> Self {
        Self::new(
            WebPageErrorKind::RefusedUrl,
            format!("only an https:// URL to a host is opened: {reason}"),
        )
    }
}

impl fmt::Display for WebPageError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{:?}: {}", self.kind, self.message)
    }
}

impl std::error::Error for WebPageError {}

/// `text` as the URL the browser is given, normalized (lowercase scheme
/// and host), or why it is refused.
pub fn https_url(text: &str) -> Result<String, WebPageError> {
    // The URL parser strips or skips whitespace and control characters, so
    // what it opened would not be what the link showed.
    if text
        .chars()
        .any(|character| character.is_whitespace() || character.is_control())
    {
        return Err(WebPageError::refused(
            "it holds whitespace or control characters",
        ));
    }
    // The parser also reads `https:host` as `https://host`; only the form a
    // reader recognizes is accepted.
    let prefixed = text
        .get(..HTTPS_PREFIX.len())
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case(HTTPS_PREFIX));
    if !prefixed {
        return Err(WebPageError::refused("it does not start with https://"));
    }
    // The parser skips extra slashes (`https:///host`, `https://\host`):
    // the host must come right after `https://`.
    let host_first = text
        .get(HTTPS_PREFIX.len()..)
        .and_then(|rest| rest.chars().next());
    if host_first.is_none_or(|character| character == '/' || character == '\\') {
        return Err(WebPageError::refused("it names no host"));
    }
    let url = Url::parse(text).map_err(|_| WebPageError::refused("it does not parse"))?;
    if url.scheme() != "https" {
        return Err(WebPageError::refused("its scheme is not https"));
    }
    // `https://github.com@evil.example` reads as GitHub but opens elsewhere.
    if !url.username().is_empty() || url.password().is_some() {
        return Err(WebPageError::refused("it carries a user name"));
    }
    if url.host_str().is_none_or(str::is_empty) {
        return Err(WebPageError::refused("it names no host"));
    }
    Ok(url.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn refused(text: &str) -> bool {
        https_url(text).is_err_and(|error| error.kind == WebPageErrorKind::RefusedUrl)
    }

    #[test]
    fn accepts_an_https_url_to_a_host() {
        assert_eq!(
            https_url("https://github.com/octo/gitzourite/pull/42?tab=checks#top").unwrap(),
            "https://github.com/octo/gitzourite/pull/42?tab=checks#top"
        );
        assert_eq!(
            https_url("https://ci.example.com:8443/runs/7").unwrap(),
            "https://ci.example.com:8443/runs/7"
        );
    }

    #[test]
    fn accepts_an_uppercase_scheme_and_opens_it_normalized() {
        assert_eq!(
            https_url("HTTPS://GitHub.com/octo").unwrap(),
            "https://github.com/octo"
        );
    }

    #[test]
    fn refuses_every_other_scheme() {
        for text in [
            "http://github.com/octo",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "vscode://file/etc/passwd",
            "mailto:octo@example.com",
            "ftp://example.com/archive",
            "data:text/html,hello",
        ] {
            assert!(refused(text), "{text} was accepted");
        }
    }

    #[test]
    fn refuses_a_url_that_is_not_absolute() {
        for text in [
            "",
            "github.com/octo",
            "/octo/gitzourite",
            "//github.com/octo",
        ] {
            assert!(refused(text), "{text} was accepted");
        }
    }

    #[test]
    fn refuses_the_https_forms_without_slashes_or_host() {
        for text in [
            "https:github.com",
            "https:/github.com",
            "https://",
            "https:///octo",
            "https://\\octo",
        ] {
            assert!(refused(text), "{text} was accepted");
        }
    }

    #[test]
    fn refuses_a_user_name_or_password() {
        for text in [
            "https://github.com@evil.example/",
            "https://octo:secret@github.com/",
            "https://:secret@github.com/",
        ] {
            assert!(refused(text), "{text} was accepted");
        }
    }

    #[test]
    fn refuses_whitespace_and_control_characters() {
        for text in [
            " https://github.com",
            "https://github.com ",
            "https://git hub.com",
            "https://github.com/\tocto",
            "https://github.com/\nocto",
            "https://github.com/\u{0}octo",
            "https://github.com/\u{7f}",
            "https://github.com/\u{a0}",
        ] {
            assert!(refused(text), "{text:?} was accepted");
        }
    }

    #[test]
    fn serializes_as_kind_message_and_details() {
        let error = https_url("http://github.com").unwrap_err();

        let json = serde_json::to_value(&error).unwrap();

        assert_eq!(json["kind"], "refused-url");
        assert!(json["message"].is_string());
        assert_eq!(json["details"], serde_json::Value::Null);
    }

    #[test]
    fn serializes_the_kinds_in_kebab_case() {
        let kinds = [WebPageErrorKind::RefusedUrl, WebPageErrorKind::Failed];

        let json = serde_json::to_value(kinds).unwrap();

        assert_eq!(json, serde_json::json!(["refused-url", "failed"]));
    }
}
