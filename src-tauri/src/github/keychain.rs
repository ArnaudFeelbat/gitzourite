//! The pasted token's home: one generic password in the user's login
//! Keychain, through `keyring`.

use keyring::{Entry, Error};

use super::error::{GitHubError, GitHubErrorKind};
use super::token::SecretStore;

/// The app's Tauri identifier, so the entry is recognisable in Keychain
/// Access.
const SERVICE: &str = "app.gitzourite.desktop";
/// The host the token is for: GitHub.com only in V1.
const ACCOUNT: &str = "github.com";

/// The macOS Keychain entry that holds a token the user pasted.
#[derive(Debug, Clone, Copy)]
pub struct Keychain;

impl Keychain {
    fn entry(attempted: &str) -> Result<Entry, GitHubError> {
        Entry::new(SERVICE, ACCOUNT).map_err(|error| failure(attempted, &error))
    }
}

impl SecretStore for Keychain {
    fn read(&self) -> Result<Option<String>, GitHubError> {
        const ATTEMPTED: &str = "the GitHub token could not be read from the Keychain";
        match Self::entry(ATTEMPTED)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(failure(ATTEMPTED, &error)),
        }
    }

    fn write(&self, secret: &str) -> Result<(), GitHubError> {
        const ATTEMPTED: &str = "the GitHub token could not be stored in the Keychain";
        Self::entry(ATTEMPTED)?
            .set_password(secret)
            .map_err(|error| failure(ATTEMPTED, &error))
    }

    fn delete(&self) -> Result<(), GitHubError> {
        const ATTEMPTED: &str = "the GitHub token could not be removed from the Keychain";
        match Self::entry(ATTEMPTED)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(error) => Err(failure(ATTEMPTED, &error)),
        }
    }
}

fn failure(attempted: &str, error: &Error) -> GitHubError {
    GitHubError::new(GitHubErrorKind::KeychainFailed, attempted).with_details(describe(error))
}

/// What went wrong, for the details area. Written here rather than taken
/// from `keyring`'s `Display` or `Debug`: some of its errors carry the bytes
/// read from the Keychain, which are the token, and those must never reach
/// the front end or a log. Only the platform's own error, a status code and
/// its description, is passed on.
fn describe(error: &Error) -> String {
    match error {
        Error::PlatformFailure(platform) => format!("Keychain failure: {platform}"),
        Error::NoStorageAccess(platform) => format!("Keychain not accessible: {platform}"),
        Error::NoEntry => "no token is stored".to_owned(),
        Error::BadEncoding(_) | Error::BadDataFormat(..) => {
            "the stored token is not readable text".to_owned()
        }
        Error::NoDefaultStore => "the Keychain could not be opened".to_owned(),
        _ => "the Keychain refused the operation".to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_describes_the_bytes_read_back() {
        let error = Error::BadEncoding(b"ghp_secret\xff".to_vec());

        let failure = failure("read", &error);

        assert!(!format!("{failure:?}").contains("ghp_secret"));
        assert!(!failure.to_string().contains("ghp_secret"));
    }
}
